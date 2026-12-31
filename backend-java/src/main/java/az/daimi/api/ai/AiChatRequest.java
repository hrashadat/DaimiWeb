package az.daimi.api.ai;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Size;
import java.util.List;

public record AiChatRequest(
    @Size(max = 1200) String message,
    @Size(max = 30) List<@Valid Message> history,
    @Size(max = 30) List<@Valid Message> messages
) {
    public record Message(
        @jakarta.validation.constraints.NotNull Role role,
        @jakarta.validation.constraints.NotBlank @Size(max = 1200) String text
    ) {}

    public enum Role { USER, ASSISTANT }

    @AssertTrue(message = "Mesaj və ya son mesajları göndərin.")
    @JsonIgnore
    public boolean isConversationValid() {
        return message != null && !message.isBlank()
            || messages != null && !messages.isEmpty()
                && messages.getLast().role() == Role.USER;
    }

    public List<Message> recentMessages() {
        if (message == null || message.isBlank()) return messages == null ? List.of() : messages;
        var combined = new java.util.ArrayList<Message>();
        if (history != null) combined.addAll(history);
        combined.add(new Message(Role.USER, message));
        var recent = combined.size() <= 30
            ? combined
            : new java.util.ArrayList<>(combined.subList(combined.size() - 30, combined.size()));
        while (!recent.isEmpty() && recent.getFirst().role() != Role.USER) recent.removeFirst();
        return List.copyOf(recent);
    }
}
