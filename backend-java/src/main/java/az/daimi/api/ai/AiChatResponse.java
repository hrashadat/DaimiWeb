package az.daimi.api.ai;

import java.time.Instant;

public record AiChatResponse(String reply, boolean fallbackUsed, Instant timestamp) {}
