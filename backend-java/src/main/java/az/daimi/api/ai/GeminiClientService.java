package az.daimi.api.ai;

import az.daimi.api.DaimiProperties;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import java.util.List;
import java.util.Map;

@Service
public class GeminiClientService {
    private static final System.Logger LOG = System.getLogger(GeminiClientService.class.getName());
    private final DaimiProperties.Gemini configuration;
    private final RestClient client;

    @Autowired
    public GeminiClientService(DaimiProperties properties, RestClient.Builder builder) {
        this.configuration = properties.getGemini();
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(configuration.getTimeoutMillis());
        requestFactory.setReadTimeout(configuration.getTimeoutMillis());
        this.client = builder
            .baseUrl("https://generativelanguage.googleapis.com")
            .requestFactory(requestFactory)
            .build();
    }

    GeminiClientService(DaimiProperties properties, RestClient client) {
        this.configuration = properties.getGemini();
        this.client = client;
    }

    public Generation generate(String systemPrompt, String contextJson, AiChatRequest request, String fallbackAnswer) {
        if (configuration.getApiKey().isBlank()) return new Generation(fallbackAnswer, true);
        String model = configuration.getModel();
        if (!model.matches("gemini-[A-Za-z0-9._-]{1,80}")) {
            LOG.log(System.Logger.Level.ERROR, "Gemini model configuration is invalid");
            return new Generation(fallbackAnswer, true);
        }
        try {
            String contextPrompt = systemPrompt + "\n\nYalnız bu JSON kontekstindən istifadə et:\n" + contextJson;
            List<Map<String,Object>> contents = request.recentMessages().stream()
                .map(message -> Map.<String,Object>of(
                    "role", message.role() == AiChatRequest.Role.ASSISTANT ? "model" : "user",
                    "parts", List.of(Map.of("text", message.text()))))
                .toList();
            Map<String,Object> body = Map.of(
                "systemInstruction", Map.of("parts", List.of(Map.of("text", contextPrompt))),
                "contents", contents,
                "generationConfig", Map.of("temperature", 0.4, "maxOutputTokens", 320));
            JsonNode response = client.post()
                .uri("/v1beta/models/{model}:generateContent", model)
                .header("x-goog-api-key", configuration.getApiKey())
                .header(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE)
                .body(body)
                .retrieve()
                .body(JsonNode.class);
            String answer = response == null ? "" : response.path("candidates").path(0)
                .path("content").path("parts").path(0).path("text").asText("").trim();
            return answer.isBlank() ? new Generation(fallbackAnswer, true) : new Generation(answer, false);
        } catch (RestClientResponseException exception) {
            LOG.log(System.Logger.Level.WARNING, "Gemini request unavailable (HTTP {0})", exception.getStatusCode().value());
            return new Generation(fallbackAnswer, true);
        } catch (RestClientException exception) {
            LOG.log(System.Logger.Level.WARNING, "Gemini request timed out or failed at the network layer");
            return new Generation(fallbackAnswer, true);
        }
    }

    public record Generation(String answer, boolean fallback) {}
}
