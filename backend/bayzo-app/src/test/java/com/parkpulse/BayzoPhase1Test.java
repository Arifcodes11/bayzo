package com.parkpulse;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.parkpulse.domain.ParkingSlot;
import com.parkpulse.domain.SlotStatus;
import com.parkpulse.repository.ParkingSlotRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class BayzoPhase1Test {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private ParkingSlotRepository slotRepository;

    private String uniqueEmail(String prefix) {
        return prefix + "-" + UUID.randomUUID() + "@test.bayzo.app";
    }

    private String signup(String email, String role) throws Exception {
        String roleField = role == null ? "" : ",\"role\":\"" + role + "\"";
        String body = "{\"name\":\"Test User\",\"email\":\"" + email
                + "\",\"password\":\"Test@123\"" + roleField + "}";
        MvcResult result = mockMvc.perform(post("/api/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString())
                .get("token").asText();
    }

    private String login(String email, String password) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}"))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString())
                .get("token").asText();
    }

    private Long availableSlotId(int skip) {
        List<ParkingSlot> available = slotRepository.findAll().stream()
                .filter(s -> s.getStatus() == SlotStatus.AVAILABLE)
                .toList();
        return available.get(skip).getId();
    }

    private JsonNode createBooking(String token, Long slotId, Instant start, Instant end)
            throws Exception {
        String body = "{\"slotId\":" + slotId
                + ",\"vehicleNumber\":\"KA05MN4321\",\"startTime\":\"" + start
                + "\",\"endTime\":\"" + end + "\"}";
        MvcResult result = mockMvc.perform(post("/api/bookings")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("PENDING_PAYMENT"))
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }

    @Test
    void paymentValidationUnpaidCancelAndFullRefund() throws Exception {
        String token = signup(uniqueEmail("payer"), null);
        Instant start = Instant.now().plus(5, ChronoUnit.HOURS);
        JsonNode booking = createBooking(token, availableSlotId(20),
                start, start.plus(2, ChronoUnit.HOURS));
        long bookingId = booking.get("id").asLong();
        assertThat(booking.get("payment").get("upiIntent").asText())
                .startsWith("upi://pay?pa=bayzo.demo@okhdfcbank")
                .contains("cu=INR");

        // Invalid UTR -> 400
        mockMvc.perform(post("/api/payments/" + bookingId + "/confirm")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"utr\":\"12345\"}"))
                .andExpect(status().isBadRequest());

        // Another user cannot confirm -> 403
        String other = signup(uniqueEmail("intruder"), null);
        mockMvc.perform(post("/api/payments/" + bookingId + "/confirm")
                        .header("Authorization", "Bearer " + other)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"utr\":\"999988887777\"}"))
                .andExpect(status().isForbidden());

        // Pay, then cancel 5h before start -> full refund, REFUNDED (demo)
        mockMvc.perform(post("/api/payments/" + bookingId + "/confirm")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"utr\":\"999988887777\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CONFIRMED"));
        MvcResult cancelled = mockMvc.perform(post("/api/bookings/" + bookingId + "/cancel")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED"))
                .andExpect(jsonPath("$.payment.status").value("REFUNDED"))
                .andReturn();
        JsonNode cancelledJson = objectMapper.readTree(
                cancelled.getResponse().getContentAsString());
        assertThat(cancelledJson.get("payment").get("refundAmount").asDouble())
                .isEqualTo(cancelledJson.get("amount").asDouble());

        // Unpaid booking cancels free
        JsonNode unpaid = createBooking(token, availableSlotId(21),
                start.plus(1, ChronoUnit.DAYS),
                start.plus(1, ChronoUnit.DAYS).plus(1, ChronoUnit.HOURS));
        mockMvc.perform(post("/api/bookings/" + unpaid.get("id").asLong() + "/cancel")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED"))
                .andExpect(jsonPath("$.payment.status").value("FAILED"));

        // Notifications were created (payment + refund + cancels)
        MvcResult notifications = mockMvc.perform(get("/api/notifications/my")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode list = objectMapper.readTree(notifications.getResponse().getContentAsString());
        assertThat(list.size()).isGreaterThanOrEqualTo(3);
        long notificationId = list.get(0).get("id").asLong();
        mockMvc.perform(post("/api/notifications/" + notificationId + "/read")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.read").value(true));
        mockMvc.perform(post("/api/notifications/read-all")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/notifications/unread-count")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unread").value(0));
    }

    @Test
    void ownerOnboardingApprovalAndGateScan() throws Exception {
        // ADMIN can never self-register
        mockMvc.perform(post("/api/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Sneaky\",\"email\":\"" + uniqueEmail("sneaky")
                                + "\",\"password\":\"Test@123\",\"role\":\"ADMIN\"}"))
                .andExpect(status().isBadRequest());

        String ownerToken = signup(uniqueEmail("owner"), "OWNER");
        String deckBody = """
                {"name":"Test Owner Deck %s","area":"Koramangala",
                 "address":"1 Test Road, Koramangala, Bengaluru",
                 "latitude":12.9352,"longitude":77.6245,"pricePerHour":45,
                 "amenities":["CCTV","EV Charging"],"totalBays":6,"evBays":2}
                """.formatted(UUID.randomUUID().toString().substring(0, 6));
        MvcResult applied = mockMvc.perform(post("/api/owner/decks")
                        .header("Authorization", "Bearer " + ownerToken)
                        .contentType(MediaType.APPLICATION_JSON).content(deckBody))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("PENDING"))
                .andReturn();
        long applicationId = objectMapper
                .readTree(applied.getResponse().getContentAsString()).get("id").asLong();

        // Driver cannot use owner endpoints
        String driverToken = signup(uniqueEmail("driver"), null);
        mockMvc.perform(get("/api/owner/decks")
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isForbidden());

        // Admin approves -> live lot with G-01.. bays
        String adminToken = login("admin@parkpulse.app", "Admin@123");
        MvcResult approved = mockMvc.perform(
                        post("/api/admin/deck-applications/" + applicationId + "/approve")
                                .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("APPROVED"))
                .andReturn();
        long lotId = objectMapper.readTree(approved.getResponse().getContentAsString())
                .get("createdLotId").asLong();

        mockMvc.perform(get("/api/lots/" + lotId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.slots.length()").value(6))
                .andExpect(jsonPath("$.slots[0].code").value("G-01"))
                .andExpect(jsonPath("$.latitude").value(12.9352));

        mockMvc.perform(get("/api/owner/decks")
                        .header("Authorization", "Bearer " + ownerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].totalSlots").value(6))
                .andExpect(jsonPath("$[0].revenue").isNumber());

        // Driver books + pays at the owner's deck; owner scans QR in and out
        MvcResult lotDetail = mockMvc.perform(get("/api/lots/" + lotId))
                .andReturn();
        long slotId = objectMapper.readTree(lotDetail.getResponse().getContentAsString())
                .get("slots").get(2).get("id").asLong();
        Instant start = Instant.now().plus(10, ChronoUnit.MINUTES);
        JsonNode booking = createBooking(driverToken, slotId,
                start, start.plus(2, ChronoUnit.HOURS));
        long bookingId = booking.get("id").asLong();
        String qrPayload = booking.get("qrPayload").asText();
        mockMvc.perform(post("/api/payments/" + bookingId + "/confirm")
                        .header("Authorization", "Bearer " + driverToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"utr\":\"555544443333\"}"))
                .andExpect(status().isOk());

        // Driver cannot scan; owner can check in and out
        mockMvc.perform(post("/api/gate/scan")
                        .header("Authorization", "Bearer " + driverToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"qrPayload\":\"" + qrPayload + "\"}"))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/gate/scan")
                        .header("Authorization", "Bearer " + ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"qrPayload\":\"" + qrPayload + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.action").value("CHECK_IN"))
                .andExpect(jsonPath("$.status").value("CHECKED_IN"))
                .andExpect(jsonPath("$.vehicleNumber").value("KA05MN4321"));
        mockMvc.perform(post("/api/gate/scan")
                        .header("Authorization", "Bearer " + ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"qrPayload\":\"" + qrPayload + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.action").value("CHECK_OUT"))
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.overstayFee").value(0));

        // Invalid QR -> 404 with clear message; owner bookings + admin payments work
        mockMvc.perform(post("/api/gate/scan")
                        .header("Authorization", "Bearer " + ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"qrPayload\":\"PP-NOPE99|KA05MN4321|G-03\"}"))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/owner/bookings")
                        .header("Authorization", "Bearer " + ownerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(bookingId));
        mockMvc.perform(get("/api/admin/payments")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isArray());

        // Seeded demo owner can log in and owns a deck
        String demoOwner = login("owner@bayzo.app", "Owner@123");
        mockMvc.perform(get("/api/owner/decks")
                        .header("Authorization", "Bearer " + demoOwner))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(
                        org.hamcrest.Matchers.greaterThanOrEqualTo(1)));
    }

    @Test
    void aiFallbackRecommendationsAndDemand() throws Exception {
        // No GEMINI_API_KEY in tests -> rule-based fallback, no auth needed
        mockMvc.perform(post("/api/ai/chat")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"Cheap parking in Koramangala under 70 with EV charging\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.source").value("fallback"))
                .andExpect(jsonPath("$.reply").isNotEmpty())
                .andExpect(jsonPath("$.suggestedLotId").isNumber());

        MvcResult recommendations = mockMvc.perform(get("/api/ai/recommendations")
                        .param("lat", "12.9758").param("lng", "77.6063"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode recs = objectMapper.readTree(
                recommendations.getResponse().getContentAsString());
        assertThat(recs.size()).isGreaterThanOrEqualTo(6);
        assertThat(recs.get(0).get("score").asInt())
                .isGreaterThanOrEqualTo(recs.get(recs.size() - 1).get("score").asInt());
        assertThat(recs.get(0).get("reasons").isArray()).isTrue();
        assertThat(recs.get(0).has("distanceKm")).isTrue();

        long lotId = recs.get(0).get("id").asLong();
        MvcResult demand = mockMvc.perform(get("/api/ai/demand/" + lotId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.forecast.length()").value(12))
                .andExpect(jsonPath("$.suggestedPriceMultiplier").isNumber())
                .andReturn();
        JsonNode demandJson = objectMapper.readTree(demand.getResponse().getContentAsString());
        JsonNode bucket = demandJson.get("forecast").get(0);
        assertThat(bucket.get("demandScore").asInt()).isBetween(0, 100);
        assertThat(bucket.get("label").asText())
                .isIn("Quiet", "Moderate", "Busy", "Peak");
        assertThat(demandJson.get("bestHour").asInt()).isBetween(0, 23);
        assertThat(demandJson.get("peakHour").asInt()).isBetween(0, 23);

        // Seeded lots carry coordinates
        MvcResult lots = mockMvc.perform(get("/api/lots")).andExpect(status().isOk()).andReturn();
        JsonNode lotList = objectMapper.readTree(lots.getResponse().getContentAsString());
        assertThat(lotList.get(0).get("latitude").isNumber()).isTrue();
        assertThat(lotList.get(0).get("longitude").isNumber()).isTrue();
    }
}
