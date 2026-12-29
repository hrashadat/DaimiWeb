package az.daimi.api.ai;

import az.daimi.api.DaimiProperties;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.*;

class GeminiClientServiceTest {
    @Test
    void missingApiKeyReturnsContextFallbackWithoutCallingGemini() {
        DaimiProperties properties = new DaimiProperties();
        GeminiClientService service = new GeminiClientService(properties, RestClient.builder().build());

        GeminiClientService.Generation result = service.generate(
            "system", "{}", new AiChatRequest("test", List.of(), null), "DB xülasəsi");

        assertEquals("DB xülasəsi", result.answer());
        assertTrue(result.fallback());
    }

    @Test
    void rateLimitedGeminiRequestReturnsContextFallback() {
        DaimiProperties properties = new DaimiProperties();
        properties.getGemini().setApiKey("test-key");
        RestClient.Builder builder = RestClient.builder()
            .baseUrl("https://generativelanguage.googleapis.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        GeminiClientService service = new GeminiClientService(properties, builder.build());
        server.expect(requestTo("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent"))
            .andExpect(header("x-goog-api-key", "test-key"))
            .andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS));

        GeminiClientService.Generation result = service.generate(
            "system", "{}", new AiChatRequest("test", List.of(), null), "DB xülasəsi");

        assertEquals("DB xülasəsi", result.answer());
        assertTrue(result.fallback());
        server.verify();
    }
}
