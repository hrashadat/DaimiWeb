package az.daimi.api.ai;

import az.daimi.api.DaimiProperties;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import java.util.Optional;

@Service
public class AiTokenService {
    private static final long TOKEN_LIFETIME_SECONDS = 12 * 60 * 60;
    private static final String ISSUER = "daimi-ai";
    private final DaimiProperties properties;
    private final ObjectMapper mapper;

    public AiTokenService(DaimiProperties properties, ObjectMapper mapper) {
        this.properties = properties;
        this.mapper = mapper;
    }

    public AiSessionResponse issue(String customerId) {
        long expiresAt = Instant.now().getEpochSecond() + TOKEN_LIFETIME_SECONDS;
        try {
            String header = encode(mapper.writeValueAsBytes(Map.of("alg", "HS256", "typ", "JWT")));
            String payload = encode(mapper.writeValueAsBytes(Map.of("iss", ISSUER, "sub", customerId, "exp", expiresAt)));
            String unsigned = header + "." + payload;
            return new AiSessionResponse(unsigned + "." + encode(sign(unsigned)), TOKEN_LIFETIME_SECONDS);
        } catch (Exception exception) {
            throw new IllegalStateException("AI customer session could not be created", exception);
        }
    }

    public Optional<String> customerId(String token) {
        if (token == null || token.length() > 4096) return Optional.empty();
        String[] parts = token.split("\\.", -1);
        if (parts.length != 3) return Optional.empty();
        try {
            String unsigned = parts[0] + "." + parts[1];
            byte[] suppliedSignature = Base64.getUrlDecoder().decode(parts[2]);
            if (!MessageDigest.isEqual(sign(unsigned), suppliedSignature)) return Optional.empty();
            var header = mapper.readTree(Base64.getUrlDecoder().decode(parts[0]));
            var claims = mapper.readTree(Base64.getUrlDecoder().decode(parts[1]));
            if (!"HS256".equals(header.path("alg").asText())
                || !ISSUER.equals(claims.path("iss").asText())
                || claims.path("exp").asLong(0) <= Instant.now().getEpochSecond()) return Optional.empty();
            String subject = claims.path("sub").asText("");
            return subject.matches("(?i)[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}")
                ? Optional.of(subject) : Optional.empty();
        } catch (Exception exception) {
            return Optional.empty();
        }
    }

    private byte[] sign(String value) throws Exception {
        String serviceKey = properties.getSupabase().getServiceRoleKey();
        if (serviceKey.isBlank()) throw new IllegalStateException("Supabase service key is not configured");
        byte[] key = MessageDigest.getInstance("SHA-256")
            .digest(("DaimiAi customer token v1:" + serviceKey).getBytes(StandardCharsets.UTF_8));
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(key, "HmacSHA256"));
        return mac.doFinal(value.getBytes(StandardCharsets.US_ASCII));
    }

    private String encode(byte[] value) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(value);
    }
}
