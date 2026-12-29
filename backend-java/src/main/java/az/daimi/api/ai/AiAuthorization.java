package az.daimi.api.ai;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Optional;

final class AiAuthorization {
    private AiAuthorization() {}

    static Optional<String[]> basicCredentials(String header) {
        if (header == null || !header.regionMatches(true, 0, "Basic ", 0, 6)) return Optional.empty();
        try {
            String decoded = new String(Base64.getDecoder().decode(header.substring(6).trim()), StandardCharsets.UTF_8);
            int separator = decoded.indexOf(':');
            if (separator <= 0 || separator == decoded.length() - 1) return Optional.empty();
            return Optional.of(new String[] { decoded.substring(0, separator), decoded.substring(separator + 1) });
        } catch (IllegalArgumentException exception) {
            return Optional.empty();
        }
    }
}
