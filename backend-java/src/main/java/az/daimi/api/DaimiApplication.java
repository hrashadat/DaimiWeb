package az.daimi.api;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class DaimiApplication {
    public static void main(String[] args) {
        SpringApplication.run(DaimiApplication.class, args);
    }
}
