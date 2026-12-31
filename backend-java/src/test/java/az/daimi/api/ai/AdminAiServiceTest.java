package az.daimi.api.ai;

import az.daimi.api.SupabaseClient;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.mockito.ArgumentCaptor;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class AdminAiServiceTest {
    @Test
    void missingGeminiKeyFallbackUsesOnlyAuthorizedVenueMetricsAndDoesNotWrite() {
        String restaurantId = UUID.randomUUID().toString();
        String customerId = UUID.randomUUID().toString();
        SupabaseClient db = mock(SupabaseClient.class);
        GeminiClientService gemini = mock(GeminiClientService.class);
        when(db.rows(startsWith("restaurants?"))).thenReturn(List.of(Map.of(
            "id", restaurantId,
            "name", "Mimoza",
            "stamp_goal", 8,
            "admin_code", "secret")));
        when(db.rows(startsWith("loyalty_cards?"))).thenReturn(List.of(Map.of(
            "visitor_token", customerId,
            "stamps_count", 3,
            "reward_unlocked", false,
            "total_spent", "24.50",
            "last_stamped_at", Instant.now().toString(),
            "bonus_balance", "2.00",
            "bonus_carryover", "0.50")));
        when(db.rows(startsWith("card_transactions?"))).thenReturn(List.of(
            Map.of("customer_id", customerId, "action", "stamp_added", "stamp_delta", 1,
                "bonus_delta", "0.50", "created_at", Instant.now().toString()),
            Map.of("customer_id", customerId, "action", "stamp_added", "stamp_delta", 1,
                "bonus_delta", "0.50", "created_at", Instant.now().toString())));
        when(db.rows(startsWith("campaign_logs?"))).thenReturn(List.of(Map.of(
            "status", "active",
            "created_at", Instant.now().toString())));
        when(gemini.generate(anyString(), anyString(), any(AiChatRequest.class), anyString()))
            .thenAnswer(invocation -> new GeminiClientService.Generation(invocation.getArgument(3), true));

        AdminAiService service = new AdminAiService(db, gemini, new ObjectMapper(), new AiRateLimiter());
        AiChatRequest request = new AiChatRequest("Bugünkü statistika", List.of(), null);
        AiChatResponse response = service.chat(
            "mimoza",
            "secret",
            request,
            "127.0.0.1");

        assertTrue(response.fallbackUsed());
        assertNotNull(response.timestamp());
        assertTrue(response.reply().contains("Mimoza"));
        assertTrue(response.reply().contains("1 müştəri kartı"));
        assertTrue(response.reply().contains("2.50 AZN bonus öhdəliyi"));
        assertTrue(response.reply().contains("təkrar ziyarət edən 1 müştəri"));
        ArgumentCaptor<String> prompt = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<String> contextJson = ArgumentCaptor.forClass(String.class);
        verify(gemini).generate(prompt.capture(), contextJson.capture(), eq(request), anyString());
        assertTrue(prompt.getValue().contains("söhbət tarixçəsindən istifadə et"));
        assertTrue(prompt.getValue().contains("heç bir kampaniya, push və ya məlumat dəyişikliyini icra etdiyini iddia etmə"));
        assertTrue(contextJson.getValue().contains("\"venueName\":\"Mimoza\""));
        assertTrue(contextJson.getValue().contains("\"totalCustomers\":1"));
        assertTrue(contextJson.getValue().contains("\"bonusLiabilityAzn\":2.50"));
        AiChatResponse bonusResponse = service.chat(
            "mimoza",
            "secret",
            new AiChatRequest("Son 90 gündə nə qədər bonus verilib?", List.of(), null),
            "127.0.0.1");
        assertTrue(bonusResponse.reply().contains("1.00 AZN bonus verilib"));
        verify(db, never()).request(anyString(), anyString(), any(), anyMap());
    }
}
