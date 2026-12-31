package az.daimi.api.ai;

import az.daimi.api.SupabaseClient;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@Service
public class AdminAiService {
    private static final String SYSTEM_PROMPT = """
        Sənin adın DaimiAi-dir. Restoran/obyekt admini üçün analitik köməkçisən. Yalnız bu sorğu üçün yüklənmiş, avtorizə olunmuş obyektin JSON statistikasından və söhbət tarixçəsindən istifadə et.
        Davam suallarında tarixçədən mövzunu anla. Konkret rəqəm soruşulanda JSON-dakı uyğun göstəricini, dövrü və mümkün olduqda izahını birbaşa de; ümumi vəziyyət soruşulanda vacib göstəriciləri xülasə et. Retention üçün statistikanı əsaslandırılmış, icra edilə bilən təklifə çevir və admin istəyəndə kampaniya/push mətni yaz.
        Kontekstdə olmayan müştəri adı, fərdi məlumat, rəqəm və ya kampaniya nəticəsi uydurma; göstərici mövcud deyilsə, bunu açıq bildir. Yalnız oxu və məsləhət ver: heç bir kampaniya, push və ya məlumat dəyişikliyini icra etdiyini iddia etmə. Cavabları qısa, aydın və Azərbaycan dilində ver.
        """;
    private static final int PAGE_SIZE = 500;
    private static final int MAX_METRIC_ROWS = 10_000;
    private static final int RETURN_WINDOW_DAYS = 90;
    private static final String TOP_CUSTOMER_DEFINITION =
        "Ümumi xərcləməsinə görə ən yüksək 10%-lik həddə düşən kartlar.";
    private static final Set<String> OPTIONAL_SCHEMA_ERRORS = Set.of("42703", "42P01", "PGRST204", "PGRST205");

    private final SupabaseClient db;
    private final GeminiClientService gemini;
    private final ObjectMapper mapper;
    private final AiRateLimiter rateLimiter;

    public AdminAiService(SupabaseClient db, GeminiClientService gemini, ObjectMapper mapper, AiRateLimiter rateLimiter) {
        this.db = db;
        this.gemini = gemini;
        this.mapper = mapper;
        this.rateLimiter = rateLimiter;
    }

    public AiChatResponse chat(String slug, String adminCode, AiChatRequest request, String clientIp) {
        String scope = slug == null ? "" : slug.toLowerCase(Locale.ROOT);
        if (!rateLimiter.allow("admin-login:" + scope + ":" + clientIp, 8, 300_000))
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Çox sayda giriş cəhdi. Bir az sonra yenidən yoxlayın.");
        Map<String, Object> restaurant = authorize(slug, adminCode);
        if (!rateLimiter.allow("admin-chat:" + text(restaurant.get("id")) + ":" + clientIp, 18, 60_000))
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Sorğular tez-tez göndərilir. Bir az sonra yenidən yoxlayın.");

        AdminAiContextDto context = loadContext(restaurant);
        GeminiClientService.Generation generated = gemini.generate(
            SYSTEM_PROMPT,
            json(context),
            request,
            fallbackAnswer(context, request));
        return new AiChatResponse(generated.answer(), generated.fallback(), Instant.now());
    }

    private Map<String, Object> authorize(String slug, String adminCode) {
        if (slug == null || slug.length() > 80 || !slug.matches("[a-z0-9]+(?:-[a-z0-9]+)*")
            || adminCode == null || adminCode.isBlank() || adminCode.length() > 256)
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Admin sessiyası tələb olunur.");
        List<Map<String, Object>> rows = db.rows("restaurants?slug=eq." + SupabaseClient.q(slug)
            + "&is_active=eq.true&select=id,name,stamp_goal,admin_code&limit=1");
        if (rows.isEmpty())
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Admin girişi təsdiqlənmədi.");
        Map<String, Object> restaurant = rows.getFirst();
        byte[] expected = text(restaurant.get("admin_code")).getBytes(StandardCharsets.UTF_8);
        byte[] supplied = adminCode.getBytes(StandardCharsets.UTF_8);
        if (expected.length == 0 || !MessageDigest.isEqual(expected, supplied))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Admin girişi təsdiqlənmədi.");
        return restaurant;
    }

    private AdminAiContextDto loadContext(Map<String, Object> restaurant) {
        String restaurantId = text(restaurant.get("id"));
        int stampGoal = Math.max(1, integer(restaurant.get("stamp_goal")));
        LoadResult cardResult = loadPages("loyalty_cards?restaurant_id=eq." + SupabaseClient.q(restaurantId)
            + "&select=visitor_token,stamps_count,reward_unlocked,total_spent,last_stamped_at,bonus_balance,bonus_carryover");
        List<Map<String, Object>> cards = cardResult.rows();

        Instant now = Instant.now();
        Instant activeCutoff = now.minus(30, ChronoUnit.DAYS);
        long active30d = cards.stream()
            .filter(card -> isRecent(text(card.get("last_stamped_at")), activeCutoff))
            .count();
        long activeCards = cards.stream().filter(card -> {
            int stamps = Math.max(0, integer(card.get("stamps_count")));
            return stamps > 0 && stamps < stampGoal && !Boolean.TRUE.equals(card.get("reward_unlocked"));
        }).count();
        long completed = cards.stream().filter(card -> Boolean.TRUE.equals(card.get("reward_unlocked"))
            || integer(card.get("stamps_count")) >= stampGoal).count();
        BigDecimal paid = cards.stream().map(card -> decimal(card.get("total_spent")))
            .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal liability = cards.stream()
            .map(card -> decimal(card.get("bonus_balance")).add(decimal(card.get("bonus_carryover"))))
            .reduce(BigDecimal.ZERO, BigDecimal::add);

        List<BigDecimal> spend = cards.stream().map(card -> decimal(card.get("total_spent")))
            .filter(value -> value.signum() > 0)
            .sorted(Comparator.reverseOrder())
            .toList();
        int topCount = 0;
        if (!spend.isEmpty()) {
            int topDecileIndex = Math.max(0, (int) Math.ceil(spend.size() * 0.1) - 1);
            BigDecimal threshold = spend.get(topDecileIndex);
            topCount = (int) spend.stream().filter(value -> value.compareTo(threshold) >= 0).count();
        }
        long customerCount = cards.stream()
            .map(card -> text(card.get("visitor_token")))
            .filter(value -> !value.isBlank())
            .distinct()
            .count();
        if (customerCount == 0 && !cards.isEmpty()) customerCount = cards.size();

        TransactionMetrics transactions = loadRecentTransactions(restaurantId, now.minus(RETURN_WINDOW_DAYS, ChronoUnit.DAYS));
        CampaignMetrics campaigns = loadCampaignMetrics(restaurantId, activeCutoff);
        return new AdminAiContextDto(
            text(restaurant.get("name")),
            customerCount,
            activeCards,
            completed,
            active30d,
            transactions.returningCustomers(),
            topCount,
            TOP_CUSTOMER_DEFINITION,
            money(liability),
            money(paid),
            campaigns.activeLogs(),
            campaigns.recentLogs(),
            transactions.bonusAwarded(),
            transactions.bonusRedeemed(),
            cardResult.sampled() || transactions.sampled() || campaigns.sampled());
    }

    private TransactionMetrics loadRecentTransactions(String restaurantId, Instant cutoff) {
        String filter = "restaurant_id=eq." + SupabaseClient.q(restaurantId)
            + "&created_at=gte." + SupabaseClient.q(cutoff.toString());
        LoadResult result;
        boolean hasBonusColumns = true;
        try {
            result = loadPages("card_transactions?" + filter
                + "&select=customer_id,visitor_token,action,tx_type,stamp_delta,bonus_delta,created_at&order=created_at.asc");
        } catch (SupabaseClient.SupabaseException exception) {
            if (!OPTIONAL_SCHEMA_ERRORS.contains(exception.code())) throw exception;
            hasBonusColumns = false;
            try {
                result = loadPages("card_transactions?" + filter
                    + "&select=customer_id,visitor_token,action,tx_type,stamp_delta,created_at&order=created_at.asc");
            } catch (SupabaseClient.SupabaseException retry) {
                if (OPTIONAL_SCHEMA_ERRORS.contains(retry.code())) return new TransactionMetrics(null, null, null, false);
                throw retry;
            }
        }

        Map<String, Long> visitsByCustomer = new HashMap<>();
        BigDecimal awarded = BigDecimal.ZERO;
        BigDecimal redeemed = BigDecimal.ZERO;
        for (Map<String, Object> transaction : result.rows()) {
            String customerId = text(transaction.get("customer_id"));
            if (customerId.isBlank()) customerId = text(transaction.get("visitor_token"));
            if (!customerId.isBlank() && isPositiveVisit(transaction))
                visitsByCustomer.merge(customerId, 1L, Long::sum);

            if (!hasBonusColumns) continue;
            BigDecimal delta = decimal(transaction.get("bonus_delta"));
            boolean redemption = "redeem".equalsIgnoreCase(text(transaction.get("tx_type"))
                .isBlank() ? text(transaction.get("action")) : text(transaction.get("tx_type")));
            if (redemption && delta.signum() < 0) redeemed = redeemed.add(delta.abs());
            else if (!redemption && delta.signum() > 0) awarded = awarded.add(delta);
        }

        long returning = visitsByCustomer.values().stream().filter(count -> count >= 2).count();
        return new TransactionMetrics(
            returning,
            hasBonusColumns ? money(awarded) : null,
            hasBonusColumns ? money(redeemed) : null,
            result.sampled());
    }

    private CampaignMetrics loadCampaignMetrics(String restaurantId, Instant cutoff) {
        String base = "campaign_logs?restaurant_id=eq." + SupabaseClient.q(restaurantId);
        LoadResult result;
        try {
            result = loadPages(base + "&select=status,created_at");
        } catch (SupabaseClient.SupabaseException exception) {
            if (!OPTIONAL_SCHEMA_ERRORS.contains(exception.code())) throw exception;
            return new CampaignMetrics(null, null, false);
        }

        long active = result.rows().stream()
            .filter(row -> "active".equalsIgnoreCase(text(row.get("status"))))
            .count();
        long recent = result.rows().stream()
            .filter(row -> isRecent(text(row.get("created_at")), cutoff))
            .count();
        return new CampaignMetrics(active, recent, result.sampled());
    }

    private LoadResult loadPages(String query) {
        List<Map<String, Object>> rows = new ArrayList<>();
        for (int offset = 0; offset < MAX_METRIC_ROWS; offset += PAGE_SIZE) {
            List<Map<String, Object>> page = db.rows(query + "&limit=" + PAGE_SIZE + "&offset=" + offset);
            rows.addAll(page);
            if (page.size() < PAGE_SIZE) return new LoadResult(List.copyOf(rows), false);
        }
        return new LoadResult(List.copyOf(rows), true);
    }

    private static String fallbackAnswer(AdminAiContextDto context, AiChatRequest request) {
        String question = request.recentMessages().isEmpty()
            ? ""
            : request.recentMessages().getLast().text().toLowerCase(Locale.ROOT);
        if (containsAny(question, "təkrar", "tekrar", "qayıd", "qayid")) {
            return context.returningCustomers90d() == null
                ? "Təkrar ziyarət göstəricisi hazırda mövcud deyil."
                : "Son 90 gündə " + context.returningCustomers90d() + " müştəri təkrar ziyarət edib.";
        }
        if (containsAny(question, "aktiv müştəri", "aktiv muster", "son 30")) {
            return "Son 30 gündə " + context.activeCustomers30d() + " müştəri aktiv olub; ümumi kart sayı "
                + context.totalCustomers() + ".";
        }
        if (containsAny(question, "bonus")) {
            if (context.recentBonusAwardedAzn() == null || context.recentBonusRedeemedAzn() == null) {
                return "Bonus balansı üzrə ümumi öhdəlik " + context.bonusLiabilityAzn().toPlainString()
                    + " AZN-dir. Son 90 günlük verilən və istifadə olunan bonus göstəriciləri mövcud deyil.";
            }
            return "Bonus öhdəliyi " + context.bonusLiabilityAzn().toPlainString() + " AZN-dir. Son 90 gündə "
                + context.recentBonusAwardedAzn().toPlainString() + " AZN bonus verilib, "
                + context.recentBonusRedeemedAzn().toPlainString() + " AZN istifadə olunub.";
        }
        if (containsAny(question, "kampaniya", "kampani", "təklif", "teklif")) {
            if (context.activeCampaignLogs() == null || context.recentCampaignLogs30d() == null) {
                return "Kampaniya statistikası hazırda mövcud deyil.";
            }
            return "Aktiv kampaniya qeydləri: " + context.activeCampaignLogs()
                + "; son 30 gündə yaradılan qeydlər: " + context.recentCampaignLogs30d() + ".";
        }
        if (containsAny(question, "ödəniş", "odenis", "dövriyyə", "dovriyye", "satış", "satis", "xərcləmə", "xercləmə")) {
            return "Məlumat olan kartlar üzrə ümumi ödəniş " + context.totalPaidAzn().toPlainString() + " AZN-dir.";
        }
        StringBuilder answer = new StringBuilder("Salam! ")
            .append(context.venueName()).append(" üzrə xülasə: ")
            .append(context.totalCustomers()).append(" müştəri kartı, ")
            .append(context.activeStampCards()).append(" aktiv möhür kartı, ")
            .append(context.completedRewards()).append(" tamamlanmış mükafat, ")
            .append(context.activeCustomers30d()).append(" müştəri son 30 gündə aktiv olub, ")
            .append(context.bonusLiabilityAzn().toPlainString()).append(" AZN bonus öhdəliyi və ")
            .append(context.totalPaidAzn().toPlainString()).append(" AZN ümumi ödəniş var. ")
            .append(context.topCustomersCount()).append(" kart ümumi xərcləməyə görə ən yüksək 10%-lik qrupdadır.");
        if (context.returningCustomers90d() != null)
            answer.append(" Son 90 gündə təkrar ziyarət edən ").append(context.returningCustomers90d()).append(" müştəri var.");
        else
            answer.append(" Təkrar ziyarət statistikası mövcud deyil.");
        if (context.activeCampaignLogs() != null)
            answer.append(" Aktiv kampaniya qeydləri: ").append(context.activeCampaignLogs()).append(".");
        if (context.recentCampaignLogs30d() != null)
            answer.append(" Son 30 gündə kampaniya qeydləri: ").append(context.recentCampaignLogs30d()).append(".");
        if (context.recentBonusAwardedAzn() != null && context.recentBonusRedeemedAzn() != null)
            answer.append(" Son 90 gündə ").append(context.recentBonusAwardedAzn().toPlainString())
                .append(" AZN bonus verilib, ").append(context.recentBonusRedeemedAzn().toPlainString())
                .append(" AZN istifadə olunub.");
        if (context.totalCustomers() > context.activeCustomers30d())
            answer.append(" Retention üçün son 30 gündə aktiv olmayan müştərilərə qısa, konkret bonus təklifi göndərin.");
        if (context.metricsSampled())
            answer.append(" Bəzi göstəricilər böyük həcmə görə qismən hesablanıb.");
        return answer.toString();
    }

    private static boolean containsAny(String value, String... terms) {
        for (String term : terms) if (value.contains(term)) return true;
        return false;
    }

    private String json(Object value) {
        try {
            return mapper.writeValueAsString(value);
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("AI context could not be serialized", exception);
        }
    }

    private static boolean isPositiveVisit(Map<String, Object> transaction) {
        String action = text(transaction.get("action")).toLowerCase(Locale.ROOT);
        String type = text(transaction.get("tx_type")).toLowerCase(Locale.ROOT);
        return action.equals("stamp_added") || type.equals("stamp_added") || integer(transaction.get("stamp_delta")) > 0;
    }

    private static boolean isRecent(String timestamp, Instant cutoff) {
        if (timestamp.isBlank()) return false;
        try {
            return Instant.parse(timestamp).isAfter(cutoff);
        } catch (Exception exception) {
            try {
                return java.time.OffsetDateTime.parse(timestamp).toInstant().isAfter(cutoff);
            } catch (Exception ignored) {
                return false;
            }
        }
    }

    private static int integer(Object value) {
        try {
            return new BigDecimal(String.valueOf(value)).intValue();
        } catch (Exception exception) {
            return 0;
        }
    }

    private static BigDecimal decimal(Object value) {
        try {
            return new BigDecimal(String.valueOf(value));
        } catch (Exception exception) {
            return BigDecimal.ZERO;
        }
    }

    private static BigDecimal money(BigDecimal value) {
        return value.setScale(2, RoundingMode.HALF_UP);
    }

    private static String text(Object value) {
        return value == null ? "" : String.valueOf(value);
    }

    private record LoadResult(List<Map<String, Object>> rows, boolean sampled) {}
    private record TransactionMetrics(Long returningCustomers, BigDecimal bonusAwarded, BigDecimal bonusRedeemed, boolean sampled) {}
    private record CampaignMetrics(Long activeLogs, Long recentLogs, boolean sampled) {}
}
