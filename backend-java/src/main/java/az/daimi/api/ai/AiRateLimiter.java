package az.daimi.api.ai;

import org.springframework.stereotype.Service;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class AiRateLimiter {
    private final ConcurrentHashMap<String,Bucket> buckets=new ConcurrentHashMap<>();

    public boolean allow(String scope,int limit,long windowMillis) {
        long slot=System.currentTimeMillis()/Math.max(1,windowMillis);
        String key=digest(scope);
        Bucket bucket=buckets.compute(key,(ignored,current)->
            current==null||current.slot()!=slot?new Bucket(slot,1):new Bucket(slot,current.count()+1));
        if(buckets.size()>10000)buckets.entrySet().removeIf(entry->entry.getValue().slot()<slot-1);
        return bucket.count()<=limit;
    }

    private String digest(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                .digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch(Exception exception) {
            throw new IllegalStateException("AI rate-limit key could not be calculated",exception);
        }
    }

    private record Bucket(long slot,int count) {}
}
