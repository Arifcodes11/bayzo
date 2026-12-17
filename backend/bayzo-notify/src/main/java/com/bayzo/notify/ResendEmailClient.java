package com.bayzo.notify;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.logging.Level;
import java.util.logging.Logger;

/**
 * Resend email client (Java 11, java.net.http.HttpClient, no dependencies).
 *
 * <p>Best-effort by design: when no API key is configured the email is only
 * logged ("log-only mode"); any failure is logged and reported as
 * {@code false}, never thrown to the caller.
 */
public final class ResendEmailClient {

    private static final Logger LOG = Logger.getLogger(ResendEmailClient.class.getName());
    private static final URI ENDPOINT = URI.create("https://api.resend.com/emails");

    private final String apiKey;
    private final String from;
    private final HttpClient httpClient;

    /**
     * @param apiKey Resend API key, or null/blank for log-only mode
     * @param from   sender, e.g. {@code Bayzo <onboarding@resend.dev>}
     */
    public ResendEmailClient(String apiKey, String from) {
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.from = (from == null || from.isBlank()) ? "Bayzo <onboarding@resend.dev>" : from.trim();
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .build();
    }

    public boolean isConfigured() {
        return !apiKey.isEmpty();
    }

    /**
     * Send a plain-text email. Returns true when Resend accepted it (or in
     * log-only mode, when it was logged); false on any failure. Never throws.
     */
    public boolean send(String to, String subject, String textBody) {
        if (to == null || to.isBlank()) {
            return false;
        }
        if (!isConfigured()) {
            LOG.info("[email log-only] to=" + to + " subject=\"" + subject + "\"\n" + textBody);
            return true;
        }
        try {
            String payload = "{"
                    + "\"from\":\"" + Json.escape(from) + "\","
                    + "\"to\":[\"" + Json.escape(to) + "\"],"
                    + "\"subject\":\"" + Json.escape(subject) + "\","
                    + "\"text\":\"" + Json.escape(textBody) + "\""
                    + "}";
            HttpRequest request = HttpRequest.newBuilder(ENDPOINT)
                    .timeout(Duration.ofSeconds(8))
                    .header("Authorization", "Bearer " + apiKey)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(payload))
                    .build();
            HttpResponse<String> response =
                    httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() >= 200 && response.statusCode() < 300) {
                LOG.info("Email sent via Resend to " + to + " subject=\"" + subject + "\"");
                return true;
            }
            LOG.warning("Resend email failed: HTTP " + response.statusCode()
                    + " to=" + to + " body=" + truncate(response.body()));
            return false;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            LOG.log(Level.WARNING, "Resend email interrupted to=" + to, e);
            return false;
        } catch (Exception e) {
            LOG.log(Level.WARNING, "Resend email error to=" + to + ": " + e.getMessage(), e);
            return false;
        }
    }

    private static String truncate(String s) {
        if (s == null) {
            return "";
        }
        return s.length() <= 300 ? s : s.substring(0, 300) + "...";
    }
}
