package az.daimi.api.ai;

import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

class AiChatRequestTest {
    @Test
    void recentMessagesKeepsTheLatestThirtyMessagesInOrder() {
        List<AiChatRequest.Message> history = new ArrayList<>();
        for (int i = 0; i < 30; i++) {
            history.add(new AiChatRequest.Message(
                i % 2 == 0 ? AiChatRequest.Role.USER : AiChatRequest.Role.ASSISTANT,
                "message-" + i));
        }

        AiChatRequest request = new AiChatRequest("latest question", history, null);
        List<AiChatRequest.Message> recent = request.recentMessages();

        assertEquals(29, recent.size());
        assertEquals(AiChatRequest.Role.USER, recent.getFirst().role());
        assertEquals("message-2", recent.getFirst().text());
        assertEquals("message-29", recent.get(27).text());
        assertEquals("latest question", recent.getLast().text());
    }
}
