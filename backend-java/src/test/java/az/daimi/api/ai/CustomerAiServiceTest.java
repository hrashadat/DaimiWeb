package az.daimi.api.ai;

import az.daimi.api.CustomerAuthFunctions;
import az.daimi.api.SupabaseClient;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import org.mockito.ArgumentCaptor;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class CustomerAiServiceTest {
    @Test
    void missingGeminiKeyFallbackUsesAuthenticatedCustomersDatabaseContextAndDoesNotWrite() {
        String customerId = UUID.randomUUID().toString();
        SupabaseClient db = mock(SupabaseClient.class);
        CustomerAuthFunctions auth = mock(CustomerAuthFunctions.class);
        AiTokenService tokens = mock(AiTokenService.class);
        GeminiClientService gemini = mock(GeminiClientService.class);
        when(tokens.customerId("signed-token")).thenReturn(Optional.of(customerId));
        when(auth.customerNameForAi(customerId)).thenReturn("Aysel");
        when(db.rows(startsWith("loyalty_cards?"))).thenReturn(List.of(Map.of(
            "restaurant_id", "f7ccfe66-9f4d-45a6-8bd5-65a320dff650",
            "stamps_count", 3,
            "reward_unlocked", false,
            "total_spent", "24.50",
            "bonus_balance", "2.00",
            "bonus_carryover", "0.50")));
        when(db.rows(startsWith("restaurants?"))).thenReturn(List.of(Map.of(
            "id", "f7ccfe66-9f4d-45a6-8bd5-65a320dff650",
            "name", "Mimoza",
            "stamp_goal", 8)));
        when(db.rows(startsWith("campaign_logs?"))).thenReturn(List.of());
        when(gemini.generate(anyString(), anyString(), any(AiChatRequest.class), anyString()))
            .thenAnswer(invocation -> new GeminiClientService.Generation(invocation.getArgument(3), true));

        CustomerAiService service = new CustomerAiService(
            db, auth, tokens, gemini, new ObjectMapper(), new AiRateLimiter());
        AiChatRequest request = new AiChatRequest("Məlumatlarımı xülasə et", List.of(), null);
        AiChatResponse response = service.chat(
            "signed-token",
            request,
            "127.0.0.1");

        assertTrue(response.fallbackUsed());
        assertNotNull(response.timestamp());
        assertTrue(response.reply().contains("Mimoza"));
        assertTrue(response.reply().contains("3 möhür/8"));
        assertTrue(response.reply().contains("2.50 AZN bonus"));
        AiChatResponse bonusResponse = service.chat(
            "signed-token",
            new AiChatRequest("Bonusum ən çox hansı kartımdadır?", List.of(), null),
            "127.0.0.1");
        assertTrue(bonusResponse.reply().contains("Ən çox bonus Mimoza kartındadır."));
        assertTrue(bonusResponse.reply().contains("2.50 AZN"));
        ArgumentCaptor<String> prompt = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<String> contextJson = ArgumentCaptor.forClass(String.class);
        verify(gemini, times(2)).generate(prompt.capture(), contextJson.capture(), any(AiChatRequest.class), anyString());
        assertTrue(prompt.getValue().contains("JSON kontekstindəki uyğun məlumatı tapıb birbaşa cavab ver"));
        assertTrue(contextJson.getValue().contains("\"customerName\":\"Aysel\""));
        assertTrue(contextJson.getValue().contains("\"stampsCount\":3"));
        assertTrue(contextJson.getValue().contains("\"bonusBalanceAzn\":2.50"));
        verify(db, never()).request(anyString(), anyString(), any(), anyMap());
    }
}
