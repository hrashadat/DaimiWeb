package az.daimi.api.ai;

import az.daimi.api.SupabaseClient;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
public class AdminAiService {
    private static final String SYSTEM_PROMPT = """
        Sənin adın **DaimiAi**-dir. Restoran/obyekt admini üçün analitik və kampaniya köməkçisisən. Verilən statistikaya əsasən qısa, icra edilə bilən cavablar ver, müştəri saxlama (retention) və push/kampaniya mətni təklif et. Kontekstdə olmayan rəqəm uydurma. Cavabları Azərbaycan dilində ver.
        """;
    private static final int METRIC_SAMPLE_LIMIT = 1000;
    private static final Set<String> OPTIONAL_SCHEMA_ERRORS = Set.of("42703", "42P01", "PGRST204", "PGRST205");

    private final SupabaseClient db;
    private final GeminiClientService gemini;
    private final ObjectMapper mapper;
    private final AiRateLimiter rateLimiter;

    public AdminAiService(SupabaseClient db, GeminiClientService gemini, ObjectMapper mapper, AiRateLimiter rateLimiter) {
        this.db=db;
        this.gemini=gemini;
        this.mapper=mapper;
        this.rateLimiter=rateLimiter;
    }

    public AiChatResponse chat(String slug, String adminCode, AiChatRequest request, String clientIp) {
        String scope=slug==null?"":slug.toLowerCase(java.util.Locale.ROOT);
        if(!rateLimiter.allow("admin-login:"+scope+":"+clientIp,8,300_000))
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,"Çox sayda giriş cəhdi. Bir az sonra yenidən yoxlayın.");
        Map<String,Object> restaurant=authorize(slug,adminCode);
        if(!rateLimiter.allow("admin-chat:"+text(restaurant.get("id"))+":"+clientIp,18,60_000))
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,"Sorğular tez-tez göndərilir. Bir az sonra yenidən yoxlayın.");
        AiContext.AdminVenue context=loadContext(restaurant);
        GeminiClientService.Generation generated=gemini.generate(SYSTEM_PROMPT,json(context),request,
            "DaimiAi hazırda cavab yarada bilmir. Bir az sonra yenidən yoxlayın.");
        return new AiChatResponse(generated.answer(),generated.fallback());
    }

    private Map<String,Object> authorize(String slug, String adminCode) {
        if(slug==null||slug.length()>80||!slug.matches("[a-z0-9]+(?:-[a-z0-9]+)*")
            ||adminCode==null||adminCode.isBlank()||adminCode.length()>256)
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"Admin sessiyası tələb olunur.");
        List<Map<String,Object>> rows=db.rows("restaurants?slug=eq."+SupabaseClient.q(slug)
            +"&is_active=eq.true&select=id,name,stamp_goal,admin_code&limit=1");
        if(rows.isEmpty())throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Admin girişi təsdiqlənmədi.");
        Map<String,Object> restaurant=rows.getFirst();
        byte[] expected=text(restaurant.get("admin_code")).getBytes(java.nio.charset.StandardCharsets.UTF_8);
        byte[] supplied=adminCode.getBytes(java.nio.charset.StandardCharsets.UTF_8);
        if(expected.length==0||!MessageDigest.isEqual(expected,supplied))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Admin girişi təsdiqlənmədi.");
        return restaurant;
    }

    private AiContext.AdminVenue loadContext(Map<String,Object> restaurant) {
        String restaurantId=text(restaurant.get("id"));
        int stampGoal=Math.max(1,integer(restaurant.get("stamp_goal")));
        List<Map<String,Object>> cards=db.rows("loyalty_cards?restaurant_id=eq."+SupabaseClient.q(restaurantId)
            +"&select=stamps_count,reward_unlocked,total_spent,last_stamped_at&limit="+METRIC_SAMPLE_LIMIT);
        Instant cutoff=Instant.now().minus(30,ChronoUnit.DAYS);
        long active30d=cards.stream().filter(card->isRecent(text(card.get("last_stamped_at")),cutoff)).count();
        long completed=cards.stream().filter(card->Boolean.TRUE.equals(card.get("reward_unlocked"))
            ||integer(card.get("stamps_count"))>=stampGoal).count();
        long stampTotal=cards.stream().mapToLong(card->Math.max(0,integer(card.get("stamps_count")))).sum();
        BigDecimal paid=cards.stream().map(card->decimal(card.get("total_spent"))).reduce(BigDecimal.ZERO,BigDecimal::add);
        BigDecimal activeRate=percentage(active30d,cards.size());
        BigDecimal completionRate=percentage(completed,cards.size());
        BigDecimal averageStamps=cards.isEmpty()?BigDecimal.ZERO.setScale(2,RoundingMode.HALF_UP):
            BigDecimal.valueOf(stampTotal).divide(BigDecimal.valueOf(cards.size()),2,RoundingMode.HALF_UP);
        Long activeCampaigns=loadActiveCampaignCount(restaurantId);
        return new AiContext.AdminVenue(text(restaurant.get("name")),cards.size(),active30d,activeRate,
            completed,completionRate,averageStamps,paid.setScale(2,RoundingMode.HALF_UP),activeCampaigns,
            cards.size()==METRIC_SAMPLE_LIMIT||(activeCampaigns!=null&&activeCampaigns==METRIC_SAMPLE_LIMIT));
    }

    private Long loadActiveCampaignCount(String restaurantId) {
        try {
            return (long)db.rows("campaign_logs?restaurant_id=eq."+SupabaseClient.q(restaurantId)
                +"&status=eq.active&select=id&limit="+METRIC_SAMPLE_LIMIT).size();
        } catch(SupabaseClient.SupabaseException exception) {
            if(OPTIONAL_SCHEMA_ERRORS.contains(exception.code()))return null;
            throw exception;
        }
    }

    private String json(Object value) {
        try { return mapper.writeValueAsString(value); }
        catch(JsonProcessingException exception) { throw new IllegalStateException("AI context could not be serialized",exception); }
    }
    private static boolean isRecent(String timestamp,Instant cutoff) {
        try { return Instant.parse(timestamp).isAfter(cutoff); }
        catch(Exception exception) {
            try { return java.time.OffsetDateTime.parse(timestamp).toInstant().isAfter(cutoff); }
            catch(Exception ignored) { return false; }
        }
    }
    private static BigDecimal percentage(long value,long total) {
        return total==0?BigDecimal.ZERO.setScale(1,RoundingMode.HALF_UP):
            BigDecimal.valueOf(value*100.0/total).setScale(1,RoundingMode.HALF_UP);
    }
    private static int integer(Object value) {
        try { return new BigDecimal(String.valueOf(value)).intValue(); }
        catch(Exception exception) { return 0; }
    }
    private static BigDecimal decimal(Object value) {
        try { return new BigDecimal(String.valueOf(value)); }
        catch(Exception exception) { return BigDecimal.ZERO; }
    }
    private static String text(Object value) { return value==null?"":String.valueOf(value); }
}
