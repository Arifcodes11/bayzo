package com.parkpulse.service;

import com.parkpulse.domain.BookingStatus;
import com.parkpulse.domain.ParkingLot;
import com.parkpulse.domain.ParkingSlot;
import com.parkpulse.domain.SlotStatus;
import com.parkpulse.dto.AdminDtos.AdminStatsResponse;
import com.parkpulse.dto.LotDtos.CreateLotRequest;
import com.parkpulse.dto.LotDtos.CreateSlotRequest;
import com.parkpulse.dto.LotDtos.LotResponse;
import com.parkpulse.dto.LotDtos.SlotResponse;
import com.parkpulse.exception.ApiException;
import com.parkpulse.repository.BookingRepository;
import com.parkpulse.repository.ParkingLotRepository;
import com.parkpulse.repository.ParkingSlotRepository;
import com.parkpulse.repository.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

@Service
public class AdminService {

    private static final ZoneId INDIA = ZoneId.of("Asia/Kolkata");

    private final ParkingLotRepository lotRepository;
    private final ParkingSlotRepository slotRepository;
    private final BookingRepository bookingRepository;
    private final UserRepository userRepository;
    private final LotService lotService;

    public AdminService(ParkingLotRepository lotRepository,
                        ParkingSlotRepository slotRepository,
                        BookingRepository bookingRepository,
                        UserRepository userRepository,
                        LotService lotService) {
        this.lotRepository = lotRepository;
        this.slotRepository = slotRepository;
        this.bookingRepository = bookingRepository;
        this.userRepository = userRepository;
        this.lotService = lotService;
    }

    @Transactional(readOnly = true)
    public AdminStatsResponse stats() {
        List<ParkingSlot> allSlots = slotRepository.findAll();
        long available = lotService.availableCount(allSlots);

        Instant startOfToday = LocalDate.now(INDIA).atStartOfDay(INDIA).toInstant();
        Instant startOfTomorrow = LocalDate.now(INDIA).plusDays(1).atStartOfDay(INDIA).toInstant();
        BigDecimal todayRevenue = bookingRepository.revenueBetween(startOfToday, startOfTomorrow);
        BigDecimal totalRevenue = bookingRepository.totalRevenue();

        return new AdminStatsResponse(
                lotRepository.count(),
                allSlots.size(),
                available,
                bookingRepository.count(),
                bookingRepository.countByStatus(BookingStatus.ACTIVE)
                        + bookingRepository.countByStatus(BookingStatus.CHECKED_IN),
                todayRevenue == null ? BigDecimal.ZERO : todayRevenue,
                totalRevenue == null ? BigDecimal.ZERO : totalRevenue,
                userRepository.count());
    }

    @Transactional
    public LotResponse createLot(CreateLotRequest request) {
        ParkingLot lot = new ParkingLot(
                request.name().trim(),
                request.area().trim(),
                request.address().trim(),
                request.pricePerHour(),
                request.rating() != null ? request.rating() : 4.5,
                request.amenities() != null ? request.amenities() : List.of(),
                request.openHours() != null && !request.openHours().isBlank()
                        ? request.openHours() : "24x7");
        lotRepository.save(lot);
        return lotService.toResponse(lot);
    }

    @Transactional
    public SlotResponse createSlot(Long lotId, CreateSlotRequest request) {
        ParkingLot lot = lotRepository.findById(lotId)
                .orElseThrow(() -> ApiException.notFound("Parking lot not found"));
        SlotStatus stored = request.status() != null ? request.status() : SlotStatus.AVAILABLE;
        if (stored == SlotStatus.HELD || stored == SlotStatus.BOOKED) {
            // HELD/BOOKED are computed states, never stored.
            stored = SlotStatus.AVAILABLE;
        }
        ParkingSlot slot = new ParkingSlot(lot, request.code().trim(),
                request.floor().trim(), request.type(), stored);
        slotRepository.save(slot);
        return SlotResponse.from(slot, lotService.computeStatus(slot));
    }
}
