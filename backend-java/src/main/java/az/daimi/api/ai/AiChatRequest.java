package az.daimi.api.ai;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import java.util.List;

public record AiChatRequest(
    @NotEmpty @Size(max = 8) List<@Valid Message> messages
) {
    public record Message(
        @jakarta.validation.constraints.NotNull Role role,
        @NotBlank @Size(max = 1600) String text
    ) {}

    public enum Role { USER, ASSISTANT }
}
