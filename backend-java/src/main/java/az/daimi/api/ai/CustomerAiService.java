package az.daimi.api.ai;

import az.daimi.api.CustomerAuthFunctions;
import az.daimi.api.SupabaseClient;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
public class CustomerAiService {
    private static final String SYSTEM_PROMPT = """
        Sənin adın **DaimiAi**-dir. Daimi müştəri kartı sisteminin ağıllı köməkçisisən. İstifadəçini səmimi və qısa salamla. Yalnız sənə verilmiş JSON kontekstindəki real məlumatlara əsaslanaraq: (1) hansı restoranda neçə möhürü olduğunu, (2) nə qədər bonusu qaldığını, (3) yemək/ziyarət etmək üçün ən məntiqli obyektin hansı olduğunu (hədəfə ən yaxın möhür, aktiv bonus və ya kampaniya baxımından) izah et. Kontekstdə olmayan rəqəm və ya kampaniya uydurma. Cavabları qısa, aydın və Azərbaycan dilində ver.
        """;
    private static final Set<String> OPTIONAL_SCHEMA_ERRORS = Set.of("42703", "42P01", "PGRST204", "PGRST205");

    private final SupabaseClient db;
    private final CustomerAuthFunctions customerAuth;
    private final AiTokenService tokens;
    private final GeminiClientService gemini;
    private final ObjectMapper mapper;
    private final AiRateLimiter rateLimiter;

    public CustomerAiService(SupabaseClient db, CustomerAuthFunctions customerAuth, AiTokenService tokens,
                             GeminiClientService gemini, ObjectMapper mapper, AiRateLimiter rateLimiter) {
        this.db=db;
        this.customerAuth=customerAuth;
        this.tokens=tokens;
        this.gemini=gemini;
        this.mapper=mapper;
        this.rateLimiter=rateLimiter;
    }

    public AiSessionResponse createSession(String phone, String accessCode, String clientIp) {
        if(!rateLimiter.allow("customer-session:"+phone+":"+clientIp,8,300_000))
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,"Çox sayda giriş cəhdi. Bir az sonra yenidən yoxlayın.");
        String customerId=customerAuth.authenticateForAi(phone,accessCode)
            .orElseThrow(()->new ResponseStatusException(HttpStatus.UNAUTHORIZED,"Müştəri hesabı təsdiqlənmədi."));
        return tokens.issue(customerId);
    }

    public AiChatResponse chat(String token, AiChatRequest request, String clientIp) {
        String customerId=tokens.customerId(token)
            .orElseThrow(()->new ResponseStatusException(HttpStatus.UNAUTHORIZED,"AI sessiyası etibarsızdır və ya bitib."));
        if(!rateLimiter.allow("customer-chat:"+customerId+":"+clientIp,18,60_000))
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,"Sorğular tez-tez göndərilir. Bir az sonra yenidən yoxlayın.");
        AiContext.Customer context=loadContext(customerId);
        GeminiClientService.Generation generated=gemini.generate(SYSTEM_PROMPT,json(context),request,
            "DaimiAi hazırda cavab yarada bilmir. Zəhmət olmasa bir az sonra yenidən yoxla.");
        return new AiChatResponse(generated.answer(),generated.fallback());
    }

    private AiContext.Customer loadContext(String customerId) {
        String name=customerAuth.customerNameForAi(customerId);
        if(name.isBlank())throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"Müştəri hesabı artıq mövcud deyil.");
        List<Map<String,Object>> cards=db.rows("loyalty_cards?visitor_token=eq."+SupabaseClient.q(customerId)
            +"&select=restaurant_id,stamps_count,reward_unlocked,total_spent,bonus_balance,bonus_carryover&limit=50");
        List<String> restaurantIds=cards.stream().map(row->text(row.get("restaurant_id")))
            .filter(value->value.matches("(?i)[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}"))
            .distinct().toList();
        Map<String,Map<String,Object>> restaurants=Map.of();
        if(!restaurantIds.isEmpty()) {
            restaurants=db.rows("restaurants?id=in.("+String.join(",",restaurantIds)+")&select=id,name,stamp_goal&limit=50").stream()
                .collect(java.util.stream.Collectors.toMap(row->text(row.get("id")),row->row,(left,right)->left));
        }

        BigDecimal totalPaid=BigDecimal.ZERO;
        List<AiContext.CustomerVenue> venues=new ArrayList<>();
        for(Map<String,Object> card:cards) {
            Map<String,Object> restaurant=restaurants.getOrDefault(text(card.get("restaurant_id")),Map.of());
            BigDecimal paid=decimal(card.get("total_spent"));
            totalPaid=totalPaid.add(paid);
            venues.add(new AiContext.CustomerVenue(
                text(restaurant.getOrDefault("name","Məlum olmayan obyekt")),
                Math.max(0,integer(card.get("stamps_count"))),
                Math.max(0,integer(restaurant.get("stamp_goal"))),
                Boolean.TRUE.equals(card.get("reward_unlocked")),
                decimal(card.get("bonus_balance")).add(decimal(card.get("bonus_carryover"))),
                paid));
        }
        venues.sort((left,right)->Double.compare(progress(right),progress(left)));
        List<AiContext.ActiveOffer> offers=loadOffers(customerId,restaurants);
        return new AiContext.Customer(name,totalPaid.setScale(2,RoundingMode.HALF_UP),List.copyOf(venues),offers);
    }

    private List<AiContext.ActiveOffer> loadOffers(String customerId,Map<String,Map<String,Object>> restaurants) {
        List<Map<String,Object>> rows;
        try {
            rows=db.rows("campaign_logs?customer_id=eq."+SupabaseClient.q(customerId)
                +"&status=eq.active&select=restaurant_id,offer_name,message,expires_at&limit=20");
        } catch(SupabaseClient.SupabaseException exception) {
            if(!OPTIONAL_SCHEMA_ERRORS.contains(exception.code()))throw exception;
            try {
                rows=db.rows("campaign_logs?customer_id=eq."+SupabaseClient.q(customerId)
                    +"&status=eq.active&select=restaurant_id,message&limit=20");
            } catch(SupabaseClient.SupabaseException retry) {
                if(OPTIONAL_SCHEMA_ERRORS.contains(retry.code()))return List.of();
                throw retry;
            }
        }
        Instant now=Instant.now();
        return rows.stream().filter(row->{
            String expiresAt=text(row.get("expires_at"));
            if(expiresAt.isBlank())return true;
            try { return Instant.parse(expiresAt).isAfter(now); }
            catch(Exception exception) {
                try { return java.time.OffsetDateTime.parse(expiresAt).toInstant().isAfter(now); }
                catch(Exception ignored) { return false; }
            }
        }).map(row->{
            Map<String,Object> restaurant=restaurants.getOrDefault(text(row.get("restaurant_id")),Map.of());
            String message=text(row.get("message"));
            String title=text(row.get("offer_name"));
            String displayTitle=title.isBlank()?message:title;
            return new AiContext.ActiveOffer(
                text(restaurant.getOrDefault("name","")),
                displayTitle.length()>120?displayTitle.substring(0,120):displayTitle,
                message.length()>500?message.substring(0,500):message,
                text(row.get("expires_at")));
        }).toList();
    }

    private String json(Object value) {
        try { return mapper.writeValueAsString(value); }
        catch(JsonProcessingException exception) { throw new IllegalStateException("AI context could not be serialized",exception); }
    }

    private static double progress(AiContext.CustomerVenue venue) {
        return venue.stampGoal()==0?0:(double)venue.stampsCount()/venue.stampGoal();
    }
    private static String text(Object value) { return value==null?"":String.valueOf(value); }
    private static int integer(Object value) {
        try { return new BigDecimal(String.valueOf(value)).intValue(); }
        catch(Exception exception) { return 0; }
    }
    private static BigDecimal decimal(Object value) {
        try { return new BigDecimal(String.valueOf(value)).setScale(2,RoundingMode.HALF_UP); }
        catch(Exception exception) { return BigDecimal.ZERO.setScale(2,RoundingMode.HALF_UP); }
    }
}
