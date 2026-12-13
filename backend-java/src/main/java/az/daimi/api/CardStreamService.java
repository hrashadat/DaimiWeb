package az.daimi.api;

import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

@Service
public class CardStreamService {
    private static final long EMITTER_TIMEOUT_MS = 30 * 60 * 1000L;
    private final ConcurrentHashMap<String, CopyOnWriteArrayList<SseEmitter>> emitters = new ConcurrentHashMap<>();

    public SseEmitter subscribe(String restaurantId, String visitorId, Map<String, Object> initialPayload) {
        String key = key(restaurantId, visitorId);
        SseEmitter emitter = new SseEmitter(EMITTER_TIMEOUT_MS);
        emitters.computeIfAbsent(key, ignored -> new CopyOnWriteArrayList<>()).add(emitter);

        Runnable cleanup = () -> remove(key, emitter);
        emitter.onCompletion(cleanup);
        emitter.onTimeout(() -> {
            cleanup.run();
            emitter.complete();
        });
        emitter.onError(ignored -> cleanup.run());

        try {
            emitter.send(SseEmitter.event().name("card").data(initialPayload));
        } catch (IOException | IllegalStateException e) {
            cleanup.run();
            emitter.completeWithError(e);
        }
        return emitter;
    }

    public void publish(String restaurantId, String visitorId, Map<String, Object> payload) {
        if (restaurantId == null || restaurantId.isBlank() || visitorId == null || visitorId.isBlank()) {
            return;
        }
        String key = key(restaurantId, visitorId);
        List<SseEmitter> list = emitters.get(key);
        if (list == null || list.isEmpty()) {
            return;
        }
        for (SseEmitter emitter : list) {
            try {
                emitter.send(SseEmitter.event().name("card").data(payload));
            } catch (IOException | IllegalStateException e) {
                remove(key, emitter);
                emitter.completeWithError(e);
            }
        }
    }

    private void remove(String key, SseEmitter emitter) {
        emitters.computeIfPresent(key, (k, list) -> {
            list.remove(emitter);
            return list.isEmpty() ? null : list;
        });
    }

    private static String key(String restaurantId, String visitorId) {
        return restaurantId + ":" + visitorId;
    }
}
