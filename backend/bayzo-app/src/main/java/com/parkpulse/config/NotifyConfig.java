package com.parkpulse.config;

import com.bayzo.notify.GeminiClient;
import com.bayzo.notify.ResendEmailClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Duration;

/**
 * Wires the bayzo-notify (Java 11) clients from environment-backed
 * properties. Both are optional: without RESEND_API_KEY email is log-only,
 * without GEMINI_API_KEY the AI chat uses its rule-based fallback.
 */
@Configuration
public class NotifyConfig {

    private static final Logger log = LoggerFactory.getLogger(NotifyConfig.class);

    @Bean
    public ResendEmailClient resendEmailClient(
            @Value("${bayzo.resend-api-key:}") String apiKey,
            @Value("${bayzo.email-from:Bayzo <onboarding@resend.dev>}") String emailFrom) {
        ResendEmailClient client = new ResendEmailClient(apiKey, emailFrom);
        log.info("Resend email: {}", client.isConfigured() ? "enabled" : "log-only (no RESEND_API_KEY)");
        return client;
    }

    @Bean
    public GeminiClient geminiClient(
            @Value("${bayzo.gemini-api-key:}") String apiKey,
            @Value("${bayzo.gemini-model:gemini-3.5-flash-lite}") String model) {
        GeminiClient client = new GeminiClient(apiKey, model, Duration.ofSeconds(8));
        log.info("Gemini AI: {} (model {})",
                client.isConfigured() ? "enabled" : "fallback only (no GEMINI_API_KEY)",
                client.model());
        return client;
    }
}
