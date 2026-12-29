package az.daimi.api;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class CorsConfig implements WebMvcConfigurer {
    private final DaimiProperties properties;
    public CorsConfig(DaimiProperties properties) { this.properties = properties; }

    @Override public void addCorsMappings(CorsRegistry registry) {
        var origins = new java.util.ArrayList<String>();
        if (!properties.getFrontendUrl().isBlank()) origins.add(properties.getFrontendUrl());
        for (String origin : properties.getAllowedOrigins()) if (origin != null && !origin.isBlank()) origins.add(origin.trim());
        origins.addAll(java.util.List.of("http://localhost:[*]", "http://127.0.0.1:[*]", "https://localhost:[*]", "https://127.0.0.1:[*]"));
        registry.addMapping("/**")
            .allowedOriginPatterns(origins.toArray(String[]::new))
            .allowedMethods("GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS")
            .allowedHeaders("Authorization", "Content-Type")
            .allowCredentials(true)
            .maxAge(600);
    }
}
