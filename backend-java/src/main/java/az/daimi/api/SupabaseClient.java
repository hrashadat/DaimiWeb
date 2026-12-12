package az.daimi.api;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.*;

@Component
public class SupabaseClient {
    private static final TypeReference<List<Map<String,Object>>> ROWS = new TypeReference<>() {};
    private final DaimiProperties properties;
    private final ObjectMapper mapper;
    private final RestClient client;

    public SupabaseClient(DaimiProperties properties, ObjectMapper mapper, RestClient.Builder builder) {
        this.properties = properties;
        this.mapper = mapper;
        this.client = builder.build();
    }

    public Object request(String path, String method, Object body, Map<String,String> extraHeaders) {
        String base = baseUrl();
        String key = serviceKey();
        HttpHeaders headers = new HttpHeaders();
        headers.set("apikey", key);
        headers.setBearerAuth(key);
        headers.setContentType(org.springframework.http.MediaType.APPLICATION_JSON);
        if (extraHeaders != null) extraHeaders.forEach(headers::set);
        try {
            var spec = client.method(org.springframework.http.HttpMethod.valueOf(method.toUpperCase(Locale.ROOT)))
                .uri(URI.create(base + "/rest/v1/" + path))
                .headers(h -> h.addAll(headers));
            if (body != null) spec.body(body);
            byte[] bytes = spec.retrieve().body(byte[].class);
            if (bytes == null || bytes.length == 0) return null;
            return mapper.readValue(bytes, Object.class);
        } catch (org.springframework.web.client.RestClientResponseException e) {
            String text = e.getResponseBodyAsString();
            try {
                Map<String,Object> error = mapper.readValue(text, new TypeReference<>() {});
                throw new SupabaseException(e.getStatusCode().value(), str(error.get("code")), str(error.getOrDefault("message", text)),
                    str(error.get("details")), str(error.get("hint")));
            } catch (SupabaseException parsed) { throw parsed; }
            catch (Exception ignored) { throw new SupabaseException(e.getStatusCode().value(), "", text, "", ""); }
        } catch (Exception e) {
            if (e instanceof SupabaseException se) throw se;
            throw new IllegalStateException("Supabase request failed", e);
        }
    }

    public List<Map<String,Object>> rows(String path) {
        Object value = request(path, "GET", null, null);
        if (value == null) return List.of();
        if (value instanceof List<?> list) return list.stream().filter(Map.class::isInstance).map(x -> (Map<String,Object>)x).toList();
        return List.of();
    }
    public Object rpc(String name, Map<String,Object> args) { return request("rpc/" + name, "POST", args, null); }
    public Object schema() {
        String key = serviceKey();
        try {
            byte[] bytes = client.get().uri(URI.create(baseUrl() + "/rest/v1/"))
                .header("apikey", key).headers(h -> h.setBearerAuth(key)).header("Accept", "application/openapi+json")
                .retrieve().body(byte[].class);
            return bytes == null ? Map.of() : mapper.readValue(bytes, Object.class);
        } catch (Exception e) { throw new IllegalStateException("Supabase schema lookup failed", e); }
    }
    public String baseUrl() {
        String value = properties.getSupabase().getUrl();
        if (value.isBlank()) throw new IllegalStateException("SUPABASE_URL is not configured");
        if (!value.matches("https?://[^\\s]+")) throw new IllegalStateException("SUPABASE_URL is invalid");
        return value.replaceAll("/+$", "");
    }
    private String serviceKey() {
        String key = properties.getSupabase().getServiceRoleKey();
        if (key.isBlank()) throw new IllegalStateException("SUPABASE_SERVICE_ROLE_KEY is not configured");
        return key;
    }
    public static String q(Object value) { return URLEncoder.encode(String.valueOf(value), StandardCharsets.UTF_8).replace("+", "%20"); }
    private static String str(Object value) { return value == null ? "" : String.valueOf(value); }

    public static final class SupabaseException extends RuntimeException {
        private final int status; private final String code, details, hint;
        public SupabaseException(int status, String code, String message, String details, String hint) {
            super(message); this.status=status; this.code=code; this.details=details; this.hint=hint;
        }
        public int status() { return status; }
        public String code() { return code; }
        public String details() { return details; }
        public String hint() { return hint; }
    }
}
