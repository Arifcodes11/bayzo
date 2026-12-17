package com.parkpulse.config;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Swagger/OpenAPI branding. */
@Configuration
public class OpenApiConfig {

    @Bean
    public OpenAPI bayzoOpenApi() {
        return new OpenAPI().info(new Info()
                .title("Bayzo API")
                .description("Bayzo — smart parking reservations for Bengaluru. "
                        + "Live bays, 5-minute holds, UPI QR payments, QR gate passes, "
                        + "owner onboarding and AI recommendations.")
                .version("1.0.0"));
    }
}
