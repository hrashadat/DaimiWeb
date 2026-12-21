package az.daimi.api;

import org.springframework.stereotype.Service;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class RateLimitService {
    public record Rule(List<String> methods, int limit, int seconds, int maxBytes, String scopeField, boolean preserveServerError) {}
    private final SupabaseClient db;
    private final Map<String, Rule> rules = new HashMap<>();
    private final Map<String, Bucket> local = new ConcurrentHashMap<>();

    public RateLimitService(SupabaseClient db) {
        this.db = db;
        for (String name : FunctionService.NAMES) rules.put(name, new Rule(List.of("POST"),120,60,262144,"",false));
        put("add-stamp",10,60,"POST"); put("admin-campaigns",30,60,"POST"); put("admin-customers",30,60,"POST");
        rules.put("admin-login",new Rule(List.of("POST"),100,300,262144,"slug",true));
        rules.put("admin-report",new Rule(List.of("POST"),20,60,262144,"",true));
        rules.put("broadcast-push",new Rule(List.of("POST"),40,300,65536,"",true));
        put("cashier-customer",60,60,"POST"); put("cashier-login",5,300,"POST"); put("cashier-stamp",30,60,"POST");
        put("create-campaign",40,300,"POST"); put("customer-account-login",8,300,"POST");
        rules.put("customer-account-manage",new Rule(List.of("POST"),6,300,4096,"",true));
        put("customer-join-restaurant",20,60,"POST"); put("customer-login",8,300,"POST");
        rules.put("customer-register",new Rule(List.of("POST"),20,60,262144,"",true));
        put("customer-restaurants",60,60,"GET"); put("get-card",120,60,"GET"); put("mobile-login",8,300,"POST");
        put("public-restaurants",60,60,"GET"); rules.put("push-config",new Rule(List.of("GET"),60,60,1024,"",true));
        rules.put("push-subscription",new Rule(List.of("POST","DELETE"),30,60,16384,"",true));
        put("redeem-bonus",5,60,"POST"); rules.put("super-admin",new Rule(List.of("POST"),20,60,8192,"",true));
        put("undo-stamp",20,60,"POST"); put("update-restaurant",10,300,"POST"); put("verify-campaign-code",30,60,"POST");
        rules.put("cleanup-expired-campaigns",new Rule(List.of("GET","POST"),1,3600,262144,"",false));
    }
    private void put(String name,int limit,int seconds,String... methods) { rules.put(name,new Rule(List.of(methods),limit,seconds,262144,"",false)); }
    public Rule rule(String name) { return rules.get(name); }

    public boolean allow(String name, Rule rule, Map<String,String> headers, Map<String,Object> body, String ip) {
        String scope = rule.scopeField().isBlank() ? "" : String.valueOf(body.getOrDefault(rule.scopeField(), "")).trim().toLowerCase(Locale.ROOT);
        String source = name + ":" + (scope.isBlank() ? "" : scope + ":") + Objects.toString(ip,"unknown");
        String digest = sha256(source);
        try {
            Object result = db.rpc("consume_public_rate_limit", Map.of("p_rate_key",digest,"p_limit",rule.limit(),"p_window_seconds",rule.seconds()));
            if (result instanceof Boolean allowed) return allowed;
        } catch (Exception ignored) { /* Netlify uses a local fallback when the rate-limit RPC is unavailable. */ }
        long now = System.currentTimeMillis(), window = Math.max(1,rule.seconds()) * 1000L, slot = now / window;
        Bucket bucket = local.compute(name + ":" + digest + ":" + slot,(key,value) -> value == null ? new Bucket(slot,1) : new Bucket(slot,value.count()+1));
        if (local.size() > 10000) local.entrySet().removeIf(e -> e.getValue().slot() < (now / window) - 1);
        return bucket.count() <= rule.limit();
    }
    private String sha256(String value) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8))); }
        catch (Exception e) { throw new IllegalStateException(e); }
    }
    private record Bucket(long slot,long count) {}
}
