package com.bayzo.notify;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Optional;
import java.util.logging.Level;
import java.util.logging.Logger;

/**
 * Google Gemini generateContent client (Java 11, java.net.http.HttpClient,
 * no dependencies).
 *
 * <p>The API key is sent in the {@code x-goog-api-key} header, never in the
 * URL. {@link #generate} returns {@link Optional#empty()} when unconfigured
 * or on any error/timeout so callers can fall back gracefully; it never
 * throws.
 */
public final class GeminiClient {

    private static final Logger LOG = Logger.getLogger(GeminiClient.class.getName());
    private static final String BASE_URL =
            "https://generativelanguage.googleapis.com/v1beta/models/";
    public static final String DEFAULT_MODEL = "gemini-3.5-flash-lite";

    private final String apiKey;
    private final String model;
    private final Duration requestTimeout;
    private final HttpClient httpClient;

    /**
     * @param apiKey  Gemini API key, or null/blank when AI is unconfigured
     * @param model   model id, or null/blank for {@link #DEFAULT_MODEL}
     * @param timeout per-request timeout (8s recommended)
     */
    public GeminiClient(String apiKey, String model, Duration timeout) {
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.model = (model == null || model.isBlank()) ? DEFAULT_MODEL : model.trim();
        this.requestTimeout = timeout == null ? Duration.ofSeconds(8) : timeout;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .build();
    }

    public boolean isConfigured() {
        return !apiKey.isEmpty();
    }

    public String model() {
        return model;
    }

    /**
     * Generate a reply given a system prompt and a user message.
     * Empty when unconfigured, on HTTP error, timeout, or unparseable reply.
     */
    public Optional<String> generate(String systemPrompt, String userMessage) {
        if (!isConfigured()) {
            return Optional.empty();
        }
        try {
            String payload = "{"
                    + "\"system_instruction\":{\"parts\":[{\"text\":\""
                    + Json.escape(systemPrompt) + "\"}]},"
                    + "\"contents\":[{\"role\":\"user\",\"parts\":[{\"text\":\""
                    + Json.escape(userMessage) + "\"}]}],"
                    + "\"generationConfig\":{\"temperature\":0.4,\"maxOutputTokens\":512}"
                    + "}";
            HttpRequest request = HttpRequest.newBuilder(
                            URI.create(BASE_URL + model + ":generateContent"))
                    .timeout(requestTimeout)
                    .header("x-goog-api-key", apiKey)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(payload))
                    .build();
            HttpResponse<String> response =
                    httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                LOG.warning("Gemini request failed: HTTP " + response.statusCode()
                        + " model=" + model + " body=" + response.body().substring(0, Math.min(300, response.body().length())));
                return Optional.empty();
            }
            String text = Json.extractString(response.body(), "text");
            if (text == null || text.isBlank()) {
                LOG.warning("Gemini response had no text part, model=" + model);
                return Optional.empty();
            }
            return Optional.of(text.trim());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            LOG.log(Level.WARNING, "Gemini request interrupted", e);
            return Optional.empty();
        } catch (Exception e) {
            LOG.log(Level.WARNING, "Gemini request error: " + e.getMessage(), e);
            return Optional.empty();
        }
    }
}
