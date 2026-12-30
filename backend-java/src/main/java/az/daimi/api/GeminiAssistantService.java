package az.daimi.api;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Service
public class GeminiAssistantService {
    private final ObjectMapper json;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();

    public GeminiAssistantService(ObjectMapper json) { this.json = json; }

    public record Reply(int status, Map<String, String> data) {}

    public Reply reply(Map<String, Object> body) {
        String key = System.getenv("GEMINI_API_KEY");
        if (key == null || key.isBlank()) return error(503, "AI hələ aktiv deyil.");
        String message = body.get("message") instanceof String text ? text.trim() : "";
        if (message.isEmpty() || message.length() > 500) return error(400, "Mesaj 1-500 simvol olmalıdır.");
        try {
            List<Map<String, Object>> contents = new ArrayList<>();
            if (body.get("history") instanceof List<?> history) {
                for (Object item : history.subList(Math.max(0, history.size() - 6), history.size())) {
                    if (!(item instanceof Map<?, ?> entry) || !(entry.get("text") instanceof String text)
                        || text.isBlank() || text.length() > 3000) continue;
                    String role = "model".equals(entry.get("role")) ? "model" : "user";
                    contents.add(Map.of("role", role, "parts", List.of(Map.of("text", text))));
                }
            }
            contents.add(Map.of("role", "user", "parts", List.of(Map.of("text", message))));
            var requestBody = Map.of(
                "systemInstruction", Map.of("parts", List.of(Map.of("text",
                    "You are Daimi's helpful loyalty-program assistant. Reply briefly in the user's language, preferably Azerbaijani. Explain stamps, bonuses and navigation. Do not invent balances, restaurant details or account actions. You cannot access personal accounts. Never ask for passwords or codes."))),
                "contents", contents,
                "generationConfig", Map.of("maxOutputTokens", 1024, "thinkingConfig", Map.of("thinkingBudget", 0))
            );
            var request = HttpRequest.newBuilder(URI.create("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent"))
                .timeout(Duration.ofSeconds(40)).header("Content-Type", "application/json")
                .header("x-goog-api-key", key.trim())
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(requestBody))).build();
            var response = http.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) return error(502, "AI hazırda cavab verə bilmir. Sonra yenidən yoxlayın.");
            JsonNode parts = json.readTree(response.body()).path("candidates").path(0).path("content").path("parts");
            StringBuilder answer = new StringBuilder();
            for (JsonNode part : parts) {
                if (!part.path("thought").asBoolean(false)) answer.append(part.path("text").asText(""));
            }
            if (answer.isEmpty()) return error(502, "AI cavab hazırlaya bilmədi.");
            return new Reply(200, Map.of("answer", answer.toString()));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return error(503, "AI sorğusu dayandırıldı.");
        } catch (Exception e) {
            return error(502, "AI ilə əlaqə qurulmadı. Yenidən yoxlayın.");
        }
    }

    private Reply error(int status, String message) { return new Reply(status, Map.of("error", message)); }
}
