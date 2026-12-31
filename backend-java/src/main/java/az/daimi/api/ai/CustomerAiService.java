package az.daimi.api.ai;

import az.daimi.api.CustomerAuthFunctions;
import az.daimi.api.SupabaseClient;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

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
        Sənin adın DaimiAi-dir. Sən autentifikasiya olunmuş müştərinin şəxsi sadiqlik məlumatlarını oxuya bilən köməkçisən. JSON konteksti həmin müştərinin yoxlanmış məlumatlarıdır: adı, ümumi xərci, restoran kartları, möhürləri, bonus balansı və aktiv təklifləri.
        JSON kontekstindəki uyğun məlumatı və söhbət tarixçəsini birlikdə nəzərə al. İstifadəçi "bəs orada", "bunu", "əvvəlki" kimi davam sualı verəndə tarixçədən nəyə aid olduğunu anla, eyni şəxsi məlumatlar barədə danışığı davam etdir.
        İstifadəçi öz kartı, möhürü, bonusu, xərci və ya təklifi barədə soruşanda JSON kontekstindəki uyğun məlumatı tapıb birbaşa cavab ver. Məlumat kontekstdə olduğu halda ona tətbiqin başqa bölməsinə baxmağı demə və şəxsi məlumatlara çıxışın olmadığını iddia etmə.
        İstifadəçi ümumi vəziyyətini soruşanda bütün kartları, ümumi xərci və aktiv təklifləri qısa xülasə et. Bonus sualında hər kartın bonus balansını müqayisə et; möhür sualında möhür sayını və hədəfi göstər. Ən sərfəli restoranı yalnız kartların real irəliləyişi, bonusu və aktiv təkliflərinə əsasən seç. Faydalı növbəti addım təklif et, amma heç bir əməliyyat etdiyini iddia etmə.
        Kontekstdə uyğun məlumat yoxdursa, bunu açıq de və məlumat və ya kampaniya uydurma. Kart siyahısı boşdursa, hesaba bağlı sadiqlik kartı tapılmadığını bildir; hesabın giriş vəziyyəti barədə əsassız nəticə çıxarma.
        Cavabları qısa, aydın və Azərbaycan dilində ver.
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
        this.db = db;
        this.customerAuth = customerAuth;
        this.tokens = tokens;
        this.gemini = gemini;
        this.mapper = mapper;
        this.rateLimiter = rateLimiter;
    }

    public AiSessionResponse createSession(String phone, String accessCode, String clientIp) {
        if (!rateLimiter.allow("customer-session:" + phone + ":" + clientIp, 8, 300_000))
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Çox sayda giriş cəhdi. Bir az sonra yenidən yoxlayın.");
        String customerId = customerAuth.authenticateForAi(phone, accessCode)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Müştəri hesabı təsdiqlənmədi."));
        return tokens.issue(customerId);
    }

    public AiChatResponse chat(String token, AiChatRequest request, String clientIp) {
        String customerId = tokens.customerId(token)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "AI sessiyası etibarsızdır və ya bitib."));
        if (!rateLimiter.allow("customer-chat:" + customerId + ":" + clientIp, 18, 60_000))
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Sorğular tez-tez göndərilir. Bir az sonra yenidən yoxlayın.");

        CustomerAiContextDto context = loadContext(customerId);
        GeminiClientService.Generation generated = gemini.generate(
            SYSTEM_PROMPT,
            json(context),
            request,
            fallbackAnswer(context, request));
        return new AiChatResponse(generated.answer(), generated.fallback(), Instant.now());
    }

    private CustomerAiContextDto loadContext(String customerId) {
        String name = customerAuth.customerNameForAi(customerId);
        if (name.isBlank())
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Müştəri hesabı artıq mövcud deyil.");

        List<Map<String, Object>> cards = db.rows("loyalty_cards?visitor_token=eq." + SupabaseClient.q(customerId)
            + "&select=restaurant_id,stamps_count,reward_unlocked,total_spent,bonus_balance,bonus_carryover&limit=50");
        List<String> restaurantIds = cards.stream()
            .map(row -> text(row.get("restaurant_id")))
            .filter(CustomerAiService::isUuid)
            .distinct()
            .toList();
        Map<String, Map<String, Object>> restaurants = Map.of();
        if (!restaurantIds.isEmpty()) {
            restaurants = db.rows("restaurants?id=in.(" + String.join(",", restaurantIds)
                    + ")&select=id,name,stamp_goal&limit=50").stream()
                .collect(java.util.stream.Collectors.toMap(
                    row -> text(row.get("id")), row -> row, (left, right) -> left));
        }

        BigDecimal totalPaid = BigDecimal.ZERO;
        List<CustomerAiContextDto.Venue> venues = new ArrayList<>();
        for (Map<String, Object> card : cards) {
            Map<String, Object> restaurant = restaurants.getOrDefault(text(card.get("restaurant_id")), Map.of());
            BigDecimal paid = decimal(card.get("total_spent"));
            totalPaid = totalPaid.add(paid);
            venues.add(new CustomerAiContextDto.Venue(
                text(restaurant.getOrDefault("name", "Məlum olmayan obyekt")),
                Math.max(0, integer(card.get("stamps_count"))),
                Math.max(0, integer(restaurant.get("stamp_goal"))),
                Boolean.TRUE.equals(card.get("reward_unlocked")),
                decimal(card.get("bonus_balance")).add(decimal(card.get("bonus_carryover"))),
                paid));
        }
        venues.sort((left, right) -> Double.compare(progress(right), progress(left)));
        List<CustomerAiContextDto.ActiveOffer> offers = loadOffers(customerId, restaurants);
        return new CustomerAiContextDto(
            name,
            totalPaid.setScale(2, RoundingMode.HALF_UP),
            List.copyOf(venues),
            offers);
    }

    private List<CustomerAiContextDto.ActiveOffer> loadOffers(
        String customerId,
        Map<String, Map<String, Object>> restaurants
    ) {
        List<Map<String, Object>> rows;
        try {
            rows = db.rows("campaign_logs?customer_id=eq." + SupabaseClient.q(customerId)
                + "&status=eq.active&select=restaurant_id,offer_name,message,expires_at&limit=20");
        } catch (SupabaseClient.SupabaseException exception) {
            if (!OPTIONAL_SCHEMA_ERRORS.contains(exception.code())) throw exception;
            try {
                rows = db.rows("campaign_logs?customer_id=eq." + SupabaseClient.q(customerId)
                    + "&status=eq.active&select=restaurant_id,message&limit=20");
            } catch (SupabaseClient.SupabaseException retry) {
                if (OPTIONAL_SCHEMA_ERRORS.contains(retry.code())) return List.of();
                throw retry;
            }
        }

        Instant now = Instant.now();
        return rows.stream()
            .filter(row -> isActive(text(row.get("expires_at")), now))
            .map(row -> {
                Map<String, Object> restaurant = restaurants.getOrDefault(text(row.get("restaurant_id")), Map.of());
                String message = text(row.get("message"));
                String title = text(row.get("offer_name"));
                String displayTitle = title.isBlank() ? message : title;
                return new CustomerAiContextDto.ActiveOffer(
                    text(restaurant.getOrDefault("name", "")),
                    truncate(displayTitle, 120),
                    truncate(message, 500),
                    text(row.get("expires_at")));
            })
            .toList();
    }

    private static String fallbackAnswer(CustomerAiContextDto context, AiChatRequest request) {
        if (context.venues().isEmpty())
            return "Salam! Hesabınıza bağlı sadiqlik kartı məlumatı tapılmadı. Kartınız başqa hesabla yaradılıbsa, həmin hesabla daxil olun.";

        String question = latestQuestion(request).toLowerCase(java.util.Locale.ROOT);
        if (containsAny(question, "bonus", "balans", "qalıq", "qaliq")) {
            BigDecimal totalBonus = context.venues().stream()
                .map(CustomerAiContextDto.Venue::bonusBalanceAzn)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
            CustomerAiContextDto.Venue highestBonus = context.venues().stream()
                .max(java.util.Comparator.comparing(CustomerAiContextDto.Venue::bonusBalanceAzn))
                .orElseThrow();
            return "Kartlarınız üzrə bonus balansı: " + venueBonuses(context.venues())
                + ". Cəmi " + money(totalBonus) + " AZN bonusunuz var. Ən çox bonus "
                + highestBonus.restaurantName() + " kartındadır.";
        }
        if (containsAny(question, "möhür", "muhur", "stamp")) {
            return "Möhür məlumatlarınız: " + venueStamps(context.venues()) + ".";
        }
        if (containsAny(question, "xərc", "xerc", "ödəniş", "odenis", "xərclə", "xercle", "ödəmiş", "odemiş")) {
            return "Ümumi xərcləməniz " + money(context.totalPaidAzn()) + " AZN-dir. Kartlar üzrə: "
                + venueSpending(context.venues()) + ".";
        }
        if (containsAny(question, "təklif", "teklif", "kampaniya", "aksiya")) {
            if (context.activeOffers().isEmpty()) return "Hazırda hesabınızda aktiv təklif görünmür.";
            return "Aktiv təklifləriniz: " + context.activeOffers().stream()
                .map(offer -> (offer.restaurantName().isBlank() ? "" : offer.restaurantName() + " — ")
                    + (offer.title().isBlank() ? offer.message() : offer.title()))
                .collect(java.util.stream.Collectors.joining("; ")) + ".";
        }

        StringBuilder answer = new StringBuilder("Salam! Kartlarınızın xülasəsi: ");
        for (int i = 0; i < context.venues().size(); i++) {
            CustomerAiContextDto.Venue venue = context.venues().get(i);
            if (i > 0) answer.append("; ");
            answer.append(venue.restaurantName()).append(" — ")
                .append(venue.stampsCount()).append(" möhür");
            if (venue.stampGoal() > 0) answer.append("/").append(venue.stampGoal());
            answer.append(", ").append(money(venue.bonusBalanceAzn())).append(" AZN bonus");
            if (venue.rewardUnlocked()) answer.append(", mükafat açıqdır");
        }
        answer.append(". Ümumi xərcləməniz ").append(money(context.totalPaidAzn())).append(" AZN");

        CustomerAiContextDto.Venue best = context.venues().getFirst();
        answer.append(". Hədəfə ən yaxın kartınız: ").append(best.restaurantName()).append(".");
        if (!context.activeOffers().isEmpty()) {
            CustomerAiContextDto.ActiveOffer offer = context.activeOffers().getFirst();
            answer.append(" Aktiv təklif: ");
            if (!offer.restaurantName().isBlank()) answer.append(offer.restaurantName()).append(" — ");
            answer.append(offer.title().isBlank() ? offer.message() : offer.title()).append(".");
        }
        return answer.toString();
    }

    private static String latestQuestion(AiChatRequest request) {
        List<AiChatRequest.Message> messages = request.recentMessages();
        return messages.isEmpty() ? "" : messages.getLast().text();
    }

    private static String venueBonuses(List<CustomerAiContextDto.Venue> venues) {
        return venues.stream()
            .map(venue -> venue.restaurantName() + " — " + money(venue.bonusBalanceAzn()) + " AZN")
            .collect(java.util.stream.Collectors.joining("; "));
    }

    private static String venueStamps(List<CustomerAiContextDto.Venue> venues) {
        return venues.stream()
            .map(venue -> venue.restaurantName() + " — " + venue.stampsCount()
                + (venue.stampGoal() > 0 ? "/" + venue.stampGoal() : "") + " möhür"
                + (venue.rewardUnlocked() ? ", mükafat açıqdır" : ""))
            .collect(java.util.stream.Collectors.joining("; "));
    }

    private static String venueSpending(List<CustomerAiContextDto.Venue> venues) {
        return venues.stream()
            .map(venue -> venue.restaurantName() + " — " + money(venue.totalPaidAzn()) + " AZN")
            .collect(java.util.stream.Collectors.joining("; "));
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

    private static boolean isActive(String expiresAt, Instant now) {
        if (expiresAt.isBlank()) return true;
        try {
            return Instant.parse(expiresAt).isAfter(now);
        } catch (Exception exception) {
            try {
                return java.time.OffsetDateTime.parse(expiresAt).toInstant().isAfter(now);
            } catch (Exception ignored) {
                return false;
            }
        }
    }

    private static double progress(CustomerAiContextDto.Venue venue) {
        if (venue.rewardUnlocked()) return 2;
        return venue.stampGoal() == 0 ? 0 : (double) venue.stampsCount() / venue.stampGoal();
    }

    private static String money(BigDecimal amount) {
        return amount.setScale(2, RoundingMode.HALF_UP).toPlainString();
    }

    private static String truncate(String value, int maxLength) {
        return value.length() > maxLength ? value.substring(0, maxLength) : value;
    }

    private static boolean isUuid(String value) {
        return value.matches("(?i)[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}");
    }

    private static String text(Object value) {
        return value == null ? "" : String.valueOf(value);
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
            return new BigDecimal(String.valueOf(value)).setScale(2, RoundingMode.HALF_UP);
        } catch (Exception exception) {
            return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        }
    }
}
