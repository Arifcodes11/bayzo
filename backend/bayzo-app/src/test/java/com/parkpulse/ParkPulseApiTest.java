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
class ParkPulseApiTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private ParkingSlotRepository slotRepository;

    private String uniqueEmail(String prefix) {
        return prefix + "-" + UUID.randomUUID() + "@test.parkpulse.app";
    }

    private String signupAndGetToken(String email) throws Exception {
        String body = """
                {"name":"Test Driver","email":"%s","password":"Test@123","phone":"+91 99999 99999"}
                """.formatted(email);
        MvcResult result = mockMvc.perform(post("/api/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andExpect(jsonPath("$.user.email").value(email))
                .andExpect(jsonPath("$.user.role").value("DRIVER"))
                .andReturn();
        JsonNode json = objectMapper.readTree(result.getResponse().getContentAsString());
        return json.get("token").asText();
    }

    private Long findAvailableSlotId(int skip) {
        List<ParkingSlot> available = slotRepository.findAll().stream()
                .filter(s -> s.getStatus() == SlotStatus.AVAILABLE)
                .toList();
        assertThat(available.size()).isGreaterThan(skip);
        return available.get(skip).getId();
    }

    @Test
    void healthAndSeededLotsArePublic() throws Exception {
        mockMvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.app").value("ParkPulse"))
                .andExpect(jsonPath("$.version").value("1.0.0"));

        MvcResult result = mockMvc.perform(get("/api/lots"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode lots = objectMapper.readTree(result.getResponse().getContentAsString());
        assertThat(lots.size()).isGreaterThanOrEqualTo(6);
        JsonNode first = lots.get(0);
        assertThat(first.has("pricePerHour")).isTrue();
        assertThat(first.has("totalSlots")).isTrue();
        assertThat(first.has("availableSlots")).isTrue();
        assertThat(first.get("amenities").isArray()).isTrue();

        long lotId = first.get("id").asLong();
        mockMvc.perform(get("/api/lots/" + lotId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.slots").isArray())
                .andExpect(jsonPath("$.slots[0].code").isNotEmpty())
                .andExpect(jsonPath("$.slots[0].status").isNotEmpty());

        // Search + area filters
        mockMvc.perform(get("/api/lots").param("area", "Koramangala"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].area").value("Koramangala"));
    }

    @Test
    void signupLoginMeAndDuplicateEmail() throws Exception {
        String email = uniqueEmail("auth");
        String token = signupAndGetToken(email);

        // Duplicate signup -> 409
        String body = """
                {"name":"Test Driver","email":"%s","password":"Test@123"}
                """.formatted(email);
        mockMvc.perform(post("/api/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409));

        // Login with correct password
        String loginBody = """
                {"email":"%s","password":"Test@123"}
                """.formatted(email);
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(loginBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andExpect(jsonPath("$.user.email").value(email));

        // Login with wrong password -> 401
        String badLogin = """
                {"email":"%s","password":"Wrong@123"}
                """.formatted(email);
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(badLogin))
                .andExpect(status().isUnauthorized());

        // /me with token, and without
        mockMvc.perform(get("/api/auth/me")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value(email));
        mockMvc.perform(get("/api/auth/me"))
                .andExpect(status().isUnauthorized());

        // Seeded demo + admin accounts can log in
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"demo@parkpulse.app\",\"password\":\"Demo@123\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.role").value("USER"));
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"admin@parkpulse.app\",\"password\":\"Admin@123\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.role").value("ADMIN"));
    }

    @Test
    void holdConflictBetweenTwoUsers() throws Exception {
        String tokenA = signupAndGetToken(uniqueEmail("holder-a"));
        String tokenB = signupAndGetToken(uniqueEmail("holder-b"));
        Long slotId = findAvailableSlotId(0);
        String holdBody = "{\"slotId\":" + slotId + "}";

        mockMvc.perform(post("/api/bookings/hold")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(holdBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.holdId").isNotEmpty())
                .andExpect(jsonPath("$.slotId").value(slotId))
                .andExpect(jsonPath("$.expiresAt").isNotEmpty());

        // Same user re-holding is fine (returns the existing hold)
        mockMvc.perform(post("/api/bookings/hold")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(holdBody))
                .andExpect(status().isOk());

        // Another user cannot hold the same slot -> 409
        mockMvc.perform(post("/api/bookings/hold")
                        .header("Authorization", "Bearer " + tokenB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(holdBody))
                .andExpect(status().isConflict());
    }

    @Test
    void bookingFlowOverlapRejectionAndCancel() throws Exception {
        String token = signupAndGetToken(uniqueEmail("booker"));
        String otherToken = signupAndGetToken(uniqueEmail("other"));
        Long slotId = findAvailableSlotId(5);

        Instant start = Instant.now().plus(2, ChronoUnit.HOURS);
        Instant end = start.plus(90, ChronoUnit.MINUTES); // 1.5h -> billed as 2h
        String bookingBody = """
                {"slotId":%d,"vehicleNumber":"ka05mn1234","startTime":"%s","endTime":"%s"}
                """.formatted(slotId, start, end);

        MvcResult result = mockMvc.perform(post("/api/bookings")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(bookingBody))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.bookingCode").value(
                        org.hamcrest.Matchers.matchesPattern("PP-[A-Z0-9]{6}")))
                .andExpect(jsonPath("$.status").value("PENDING_PAYMENT"))
                .andExpect(jsonPath("$.vehicleNumber").value("KA05MN1234"))
                .andExpect(jsonPath("$.qrPayload").isNotEmpty())
                .andExpect(jsonPath("$.payment.upiIntent").isNotEmpty())
                .andExpect(jsonPath("$.payment.demoMode").value(true))
                .andExpect(jsonPath("$.paymentExpiresAt").isNotEmpty())
                .andReturn();
        JsonNode booking = objectMapper.readTree(result.getResponse().getContentAsString());
        long bookingId = booking.get("id").asLong();
        assertThat(booking.get("amount").asDouble()).isGreaterThan(0);

        // Confirm UPI payment with a 12-digit UTR -> CONFIRMED
        mockMvc.perform(post("/api/payments/" + bookingId + "/confirm")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"utr\":\"123456789012\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CONFIRMED"))
                .andExpect(jsonPath("$.payment.status").value("PAID"))
                .andExpect(jsonPath("$.payment.utr").value("123456789012"));

        // Overlapping booking for the same slot -> 409
        String overlapBody = """
                {"slotId":%d,"vehicleNumber":"KA01AB9999","startTime":"%s","endTime":"%s"}
                """.formatted(slotId, start.plus(30, ChronoUnit.MINUTES),
                end.plus(30, ChronoUnit.MINUTES));
        mockMvc.perform(post("/api/bookings")
                        .header("Authorization", "Bearer " + otherToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(overlapBody))
                .andExpect(status().isConflict());

        // Invalid time range -> 400
        String badBody = """
                {"slotId":%d,"vehicleNumber":"KA01AB9999","startTime":"%s","endTime":"%s"}
                """.formatted(slotId, end, start);
        mockMvc.perform(post("/api/bookings")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(badBody))
                .andExpect(status().isBadRequest());

        // Extend by 1 hour
        mockMvc.perform(post("/api/bookings/" + bookingId + "/extend")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"extraHours\":1}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CONFIRMED"));

        // My bookings contains it
        mockMvc.perform(get("/api/bookings/my")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(bookingId));

        // Cancel (start is in the future) -> CANCELLED, second cancel -> 400
        mockMvc.perform(post("/api/bookings/" + bookingId + "/cancel")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED"));
        mockMvc.perform(post("/api/bookings/" + bookingId + "/cancel")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isBadRequest());
    }

    @Test
    void adminEndpointsRequireAdminRole() throws Exception {
        String userToken = signupAndGetToken(uniqueEmail("plain-user"));

        mockMvc.perform(get("/api/admin/stats")
                        .header("Authorization", "Bearer " + userToken))
                .andExpect(status().isForbidden());

        MvcResult login = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"admin@parkpulse.app\",\"password\":\"Admin@123\"}"))
                .andExpect(status().isOk())
                .andReturn();
        String adminToken = objectMapper
                .readTree(login.getResponse().getContentAsString())
                .get("token").asText();

        mockMvc.perform(get("/api/admin/stats")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalLots").isNumber())
                .andExpect(jsonPath("$.totalSlots").isNumber())
                .andExpect(jsonPath("$.availableSlots").isNumber())
                .andExpect(jsonPath("$.totalUsers").isNumber());

        mockMvc.perform(get("/api/admin/bookings")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isArray());
    }
}
