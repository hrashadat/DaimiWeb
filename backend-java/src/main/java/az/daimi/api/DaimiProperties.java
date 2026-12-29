package az.daimi.api;

import org.springframework.boot.context.properties.ConfigurationProperties;
import java.util.ArrayList;
import java.util.List;

@ConfigurationProperties(prefix = "daimi")
public class DaimiProperties {
    private String frontendUrl = "";
    private List<String> allowedOrigins = new ArrayList<>();
    private String superAdminCode = "";
    private final Supabase supabase = new Supabase();
    private final Push push = new Push();
    private final Gemini gemini = new Gemini();

    public String getFrontendUrl() { return frontendUrl; }
    public void setFrontendUrl(String value) { frontendUrl = value == null ? "" : value.trim(); }
    public List<String> getAllowedOrigins() { return allowedOrigins; }
    public void setAllowedOrigins(List<String> value) { allowedOrigins = value == null ? new ArrayList<>() : value; }
    public String getSuperAdminCode() { return superAdminCode; }
    public void setSuperAdminCode(String value) { superAdminCode = value == null ? "" : value.trim(); }
    public Supabase getSupabase() { return supabase; }
    public Push getPush() { return push; }
    public Gemini getGemini() { return gemini; }

    public static class Supabase {
        private String url = "";
        private String serviceRoleKey = "";
        public String getUrl() { return url; }
        public void setUrl(String value) { url = value == null ? "" : value.trim().replaceAll("/+$", ""); }
        public String getServiceRoleKey() { return serviceRoleKey; }
        public void setServiceRoleKey(String value) { serviceRoleKey = value == null ? "" : value.trim(); }
    }
    public static class Push {
        private String publicKey = "";
        private String privateKey = "";
        private String subject = "";
        public String getPublicKey() { return publicKey; }
        public void setPublicKey(String value) { publicKey = value == null ? "" : value.trim(); }
        public String getPrivateKey() { return privateKey; }
        public void setPrivateKey(String value) { privateKey = value == null ? "" : value.trim(); }
        public String getSubject() { return subject; }
        public void setSubject(String value) { subject = value == null ? "" : value.trim(); }
    }
    public static class Gemini {
        private String apiKey = "";
        private String model = "gemini-2.5-flash";
        private int timeoutMillis = 12000;
        public String getApiKey() { return apiKey; }
        public void setApiKey(String value) { apiKey = value == null ? "" : value.trim(); }
        public String getModel() { return model; }
        public void setModel(String value) { model = value == null ? "" : value.trim(); }
        public int getTimeoutMillis() { return timeoutMillis; }
        public void setTimeoutMillis(int value) { timeoutMillis = Math.max(1000, Math.min(value, 60000)); }
    }
}
