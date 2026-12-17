package com.parkpulse.service;

import com.bayzo.notify.GeminiClient;
import com.bayzo.rules.DemandScore;
import com.parkpulse.domain.Booking;
import com.parkpulse.domain.ParkingLot;
import com.parkpulse.domain.ParkingSlot;
import com.parkpulse.dto.AiDtos.ChatResponse;
import com.parkpulse.dto.AiDtos.DemandBucket;
import com.parkpulse.dto.AiDtos.DemandResponse;
import com.parkpulse.dto.AiDtos.RecommendationResponse;
import com.parkpulse.exception.ApiException;
import com.parkpulse.repository.BookingRepository;
import com.parkpulse.repository.ParkingLotRepository;
import com.parkpulse.repository.ParkingSlotRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Bayzo AI: chat assistant (Gemini when GEMINI_API_KEY is set, grounded in
 * live lot data; rule-based fallback otherwise), scored recommendations and
 * a 12-hour demand forecast. Scoring/forecast maths lives in the Java 8
 * bayzo-rules module.
 */
@Service
public class AiService {

    private static final ZoneId INDIA = ZoneId.of("Asia/Kolkata");
    private static final int RATE_LIMIT_PER_MINUTE = 20;
    private static final Pattern PRICE_PATTERN = Pattern.compile(
            "(?:under|below|less than|max|within|upto|up to|rs\\.?|₹|inr)\\s*(\\d{2,4})",
            Pattern.CASE_INSENSITIVE);

    private final ParkingLotRepository lotRepository;
    private final ParkingSlotRepository slotRepository;
    private final BookingRepository bookingRepository;
    private final LotService lotService;
    private final GeminiClient geminiClient;

    /** Simple in-memory fixed-window rate limit, keyed by user id or IP. */
    private final Map<String, long[]> rateWindows = new ConcurrentHashMap<>();

    public AiService(ParkingLotRepository lotRepository,
                     ParkingSlotRepository slotRepository,
                     BookingRepository bookingRepository,
                     LotService lotService,
                     GeminiClient geminiClient) {
        this.lotRepository = lotRepository;
        this.slotRepository = slotRepository;
        this.bookingRepository = bookingRepository;
        this.lotService = lotService;
        this.geminiClient = geminiClient;
    }

    public void checkRateLimit(String key) {
        long nowMinute = System.currentTimeMillis() / 60_000L;
        long[] window = rateWindows.compute(key, (k, existing) -> {
            if (existing == null || existing[0] != nowMinute) {
                return new long[]{nowMinute, 1};
            }
            existing[1]++;
            return existing;
        });
        if (window[1] > RATE_LIMIT_PER_MINUTE) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS,
                    "Too many AI requests. Please wait a minute and try again.");
        }
        if (rateWindows.size() > 10_000) {
            rateWindows.entrySet().removeIf(e -> e.getValue()[0] != nowMinute);
        }
    }

    // ------------------------------------------------------------------ chat

    @Transactional(readOnly = true)
    public ChatResponse chat(String message) {
        List<LotSnapshot> lots = snapshots();
        if (geminiClient.isConfigured()) {
            String systemPrompt = buildSystemPrompt(lots);
            var reply = geminiClient.generate(systemPrompt, message);
            if (reply.isPresent()) {
                return new ChatResponse(reply.get(),
                        findMentionedLot(reply.get(), lots), "gemini");
            }
            // fall through to the rule-based parser on any Gemini failure
        }
        return fallbackChat(message, lots);
    }

    private String buildSystemPrompt(List<LotSnapshot> lots) {
        StringBuilder sb = new StringBuilder();
        sb.append("You are Bayzo Assistant, a friendly parking helper for Bengaluru, India. ")
                .append("Answer briefly (2-4 sentences) and only recommend from the live decks ")
                .append("listed below. Prices are INR per hour. Mention the deck name exactly ")
                .append("as written when recommending one. If nothing matches, say so and suggest ")
                .append("the closest alternative. Never invent decks, prices or availability.\n\n")
                .append("Live decks:\n");
        for (LotSnapshot s : lots) {
            ParkingLot lot = s.lot();
            sb.append("- ").append(lot.getName())
                    .append(" (").append(lot.getArea()).append("): Rs ")
                    .append(lot.getPricePerHour().toPlainString()).append("/hr, ")
                    .append(s.available()).append(" of ").append(s.total())
                    .append(" bays free, rating ").append(lot.getRating())
                    .append(", amenities: ")
                    .append(lot.amenityList().isEmpty() ? "none" : String.join(", ", lot.amenityList()))
                    .append(", open ").append(lot.getOpenHours())
                    .append("\n");
        }
        return sb.toString();
    }

    private Long findMentionedLot(String reply, List<LotSnapshot> lots) {
        String lower = reply.toLowerCase();
        return lots.stream()
                .filter(s -> lower.contains(s.lot().getName().toLowerCase()))
                .map(s -> s.lot().getId())
                .findFirst()
                .orElse(null);
    }

    /** Rule-based parser: area / budget / EV / cheapest keywords. */
    private ChatResponse fallbackChat(String message, List<LotSnapshot> lots) {
        String lower = message.toLowerCase();
        Double maxPrice = null;
        Matcher priceMatcher = PRICE_PATTERN.matcher(lower);
        if (priceMatcher.find()) {
            maxPrice = Double.valueOf(priceMatcher.group(1));
        }
        boolean wantsEv = lower.contains("ev") || lower.contains("charging")
                || lower.contains("electric");
        boolean wantsCheap = lower.contains("cheap") || lower.contains("lowest")
                || lower.contains("budget");

        List<LotSnapshot> candidates = new ArrayList<>(lots);
        String matchedArea = null;
        for (LotSnapshot s : lots) {
            if (lower.contains(s.lot().getArea().toLowerCase())) {
                matchedArea = s.lot().getArea();
                break;
            }
        }
        if (matchedArea != null) {
            String area = matchedArea;
            candidates.removeIf(s -> !s.lot().getArea().equalsIgnoreCase(area));
        }
        if (maxPrice != null) {
            double cap = maxPrice;
            List<LotSnapshot> within = candidates.stream()
                    .filter(s -> s.lot().getPricePerHour().doubleValue() <= cap)
                    .toList();
            if (!within.isEmpty()) {
                candidates = new ArrayList<>(within);
            }
        }
        if (wantsEv) {
            List<LotSnapshot> ev = candidates.stream()
                    .filter(s -> s.lot().amenityList().stream()
                            .anyMatch(a -> a.toLowerCase().contains("ev")))
                    .toList();
            if (!ev.isEmpty()) {
                candidates = new ArrayList<>(ev);
            }
        }
        candidates.removeIf(s -> s.available() <= 0);
        if (candidates.isEmpty()) {
            return new ChatResponse(
                    "I couldn't find a deck with free bays matching that right now. "
                            + "Try another area like Koramangala, Indiranagar or MG Road, "
                            + "or check the live map for current availability.",
                    null, "fallback");
        }

        Double budget = maxPrice;
        Comparator<LotSnapshot> byScore = Comparator.comparingInt(s ->
                DemandScore.recommendationScore(s.available(), s.total(),
                        s.lot().getPricePerHour().doubleValue(), s.lot().getRating(),
                        null, budget));
        LotSnapshot best = wantsCheap
                ? candidates.stream()
                        .min(Comparator.comparing(s -> s.lot().getPricePerHour()))
                        .orElse(candidates.get(0))
                : candidates.stream().max(byScore).orElse(candidates.get(0));

        ParkingLot lot = best.lot();
        StringBuilder reply = new StringBuilder();
        reply.append("I'd recommend ").append(lot.getName())
                .append(" in ").append(lot.getArea())
                .append(" - Rs ").append(lot.getPricePerHour().toPlainString())
                .append("/hr with ").append(best.available()).append(" of ")
                .append(best.total()).append(" bays free right now, rated ")
                .append(lot.getRating()).append("/5");
        if (!lot.amenityList().isEmpty()) {
            reply.append(", with ").append(String.join(", ", lot.amenityList()));
        }
        reply.append(". Open ").append(lot.getOpenHours())
                .append(". Tap the deck to pick a bay and book.");
        return new ChatResponse(reply.toString(), lot.getId(), "fallback");
    }

    // ------------------------------------------------------- recommendations

    @Transactional(readOnly = true)
    public List<RecommendationResponse> recommendations(String area, Double maxPrice,
                                                        Double lat, Double lng) {
        return snapshots().stream()
                .filter(s -> area == null || area.isBlank()
                        || s.lot().getArea().equalsIgnoreCase(area.trim()))
                .filter(s -> maxPrice == null
                        || s.lot().getPricePerHour().doubleValue() <= maxPrice)
                .map(s -> toRecommendation(s, maxPrice, lat, lng))
                .sorted(Comparator.comparingInt(RecommendationResponse::score).reversed())
                .toList();
    }

    private RecommendationResponse toRecommendation(LotSnapshot s, Double maxPrice,
                                                    Double lat, Double lng) {
        ParkingLot lot = s.lot();
        Double distanceKm = null;
        if (lat != null && lng != null && lot.getLatitude() != null && lot.getLongitude() != null) {
            distanceKm = Math.round(DemandScore.haversineKm(
                    lat, lng, lot.getLatitude(), lot.getLongitude()) * 10.0) / 10.0;
        }
        int score = DemandScore.recommendationScore(
                s.available(), s.total(),
                lot.getPricePerHour().doubleValue(), lot.getRating(),
                distanceKm, maxPrice);

        List<String> reasons = new ArrayList<>();
        if (s.available() > 0) {
            reasons.add(s.available() + " bays free now");
        } else {
            reasons.add("Currently full");
        }
        if (maxPrice != null && lot.getPricePerHour().doubleValue() <= maxPrice) {
            reasons.add("Within your budget");
        } else if (lot.getPricePerHour().doubleValue() <= 40) {
            reasons.add("Budget friendly at Rs " + lot.getPricePerHour().toPlainString() + "/hr");
        }
        if (lot.getRating() >= 4.5) {
            reasons.add("Highly rated (" + lot.getRating() + "/5)");
        }
        if (distanceKm != null) {
            reasons.add(distanceKm + " km away");
        }
        if (lot.amenityList().stream().anyMatch(a -> a.toLowerCase().contains("ev"))) {
            reasons.add("EV charging available");
        }

        return new RecommendationResponse(
                lot.getId(), lot.getName(), lot.getArea(), lot.getAddress(),
                lot.getPricePerHour(), s.total(), s.available(), lot.getRating(),
                lot.amenityList(), lot.getOpenHours(),
                lot.getLatitude(), lot.getLongitude(), lot.getPhotoUrl(), lot.getOwnerId(),
                distanceKm, score, reasons);
    }

    // ---------------------------------------------------------------- demand

    @Transactional(readOnly = true)
    public DemandResponse demand(Long lotId) {
        ParkingLot lot = lotRepository.findById(lotId)
                .orElseThrow(() -> ApiException.notFound("Parking lot not found"));
        long totalBays = slotRepository.countByLotId(lotId);

        long[] historyByHour = new long[24];
        for (Booking booking : bookingRepository.findActiveHistoryByLotId(lotId)) {
            int hour = booking.getStartTime().atZone(INDIA).getHour();
            historyByHour[hour]++;
        }
        long maxHistorical = 0;
        for (long count : historyByHour) {
            maxHistorical = Math.max(maxHistorical, count);
        }

        ZonedDateTime nowHour = ZonedDateTime.now(INDIA)
                .withMinute(0).withSecond(0).withNano(0);
        List<DemandBucket> forecast = new ArrayList<>();
        int bestHour = -1;
        int peakHour = -1;
        int bestScore = Integer.MAX_VALUE;
        int peakScore = Integer.MIN_VALUE;
        for (int i = 0; i < 12; i++) {
            ZonedDateTime bucketStart = nowHour.plusHours(i);
            int hour = bucketStart.getHour();
            int score = DemandScore.forecastDemand(
                    hour, historyByHour[hour], maxHistorical, totalBays);
            forecast.add(new DemandBucket(
                    hour,
                    bucketStart.toInstant(),
                    score,
                    DemandScore.demandLabel(score),
                    DemandScore.expectedFreeBays(score, totalBays)));
            if (score < bestScore) {
                bestScore = score;
                bestHour = hour;
            }
            if (score > peakScore) {
                peakScore = score;
                peakHour = hour;
            }
        }
        return new DemandResponse(
                lot.getId(), lot.getName(), forecast, bestHour, peakHour,
                DemandScore.suggestedPriceMultiplier(peakScore));
    }

    // ---------------------------------------------------------------- helpers

    private record LotSnapshot(ParkingLot lot, long total, long available) {
    }

    private List<LotSnapshot> snapshots() {
        return lotRepository.findAll().stream()
                .map(lot -> {
                    List<ParkingSlot> slots =
                            slotRepository.findByLotIdOrderByFloorAscCodeAsc(lot.getId());
                    return new LotSnapshot(lot, slots.size(), lotService.availableCount(slots));
                })
                .toList();
    }
}
