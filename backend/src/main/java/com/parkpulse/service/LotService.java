package com.parkpulse.service;

import com.parkpulse.domain.BookingStatus;
import com.parkpulse.domain.ParkingLot;
import com.parkpulse.domain.ParkingSlot;
import com.parkpulse.domain.SlotStatus;
import com.parkpulse.dto.LotDtos.LotDetailResponse;
import com.parkpulse.dto.LotDtos.LotResponse;
import com.parkpulse.dto.LotDtos.SlotResponse;
import com.parkpulse.exception.ApiException;
import com.parkpulse.repository.BookingRepository;
import com.parkpulse.repository.ParkingLotRepository;
import com.parkpulse.repository.ParkingSlotRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;

@Service
public class LotService {

    private static final List<BookingStatus> BLOCKING_STATUSES =
            List.of(BookingStatus.CONFIRMED, BookingStatus.ACTIVE);

    private final ParkingLotRepository lotRepository;
    private final ParkingSlotRepository slotRepository;
    private final BookingRepository bookingRepository;
    private final HoldService holdService;

    public LotService(ParkingLotRepository lotRepository,
                      ParkingSlotRepository slotRepository,
                      BookingRepository bookingRepository,
                      HoldService holdService) {
        this.lotRepository = lotRepository;
        this.slotRepository = slotRepository;
        this.bookingRepository = bookingRepository;
        this.holdService = holdService;
    }

    /**
     * Computed slot status: MAINTENANCE/OCCUPIED come from the stored state,
     * HELD from an active hold, BOOKED from a confirmed/active booking that
     * overlaps now, otherwise AVAILABLE.
     */
    @Transactional(readOnly = true)
    public SlotStatus computeStatus(ParkingSlot slot) {
        return computeStatus(slot, Instant.now());
    }

    @Transactional(readOnly = true)
    public SlotStatus computeStatus(ParkingSlot slot, Instant now) {
        if (slot.getStatus() == SlotStatus.MAINTENANCE) {
            return SlotStatus.MAINTENANCE;
        }
        if (slot.getStatus() == SlotStatus.OCCUPIED) {
            return SlotStatus.OCCUPIED;
        }
        if (holdService.isHeld(slot.getId())) {
            return SlotStatus.HELD;
        }
        boolean bookedNow = bookingRepository.existsOverlapping(
                slot.getId(), BLOCKING_STATUSES, now, now.plusMillis(1), null);
        return bookedNow ? SlotStatus.BOOKED : SlotStatus.AVAILABLE;
    }

    @Transactional(readOnly = true)
    public long availableCount(List<ParkingSlot> slots) {
        Instant now = Instant.now();
        return slots.stream()
                .filter(slot -> computeStatus(slot, now) == SlotStatus.AVAILABLE)
                .count();
    }

    @Transactional(readOnly = true)
    public List<LotResponse> listLots(String search, String area) {
        String searchParam = (search == null || search.isBlank()) ? null : search.trim();
        String areaParam = (area == null || area.isBlank()) ? null : area.trim();
        return lotRepository.search(searchParam, areaParam).stream()
                .map(lot -> {
                    List<ParkingSlot> slots =
                            slotRepository.findByLotIdOrderByFloorAscCodeAsc(lot.getId());
                    return LotResponse.from(lot, slots.size(), availableCount(slots));
                })
                .toList();
    }

    @Transactional(readOnly = true)
    public LotDetailResponse getLot(Long id) {
        ParkingLot lot = lotRepository.findById(id)
                .orElseThrow(() -> ApiException.notFound("Parking lot not found"));
        List<ParkingSlot> slots = slotRepository.findByLotIdOrderByFloorAscCodeAsc(id);
        Instant now = Instant.now();
        List<SlotResponse> slotResponses = slots.stream()
                .map(slot -> SlotResponse.from(slot, computeStatus(slot, now)))
                .toList();
        long available = slotResponses.stream()
                .filter(s -> s.status() == SlotStatus.AVAILABLE)
                .count();
        return LotDetailResponse.from(lot, available, slotResponses);
    }

    @Transactional(readOnly = true)
    public LotResponse toResponse(ParkingLot lot) {
        List<ParkingSlot> slots = slotRepository.findByLotIdOrderByFloorAscCodeAsc(lot.getId());
        return LotResponse.from(lot, slots.size(), availableCount(slots));
    }
}
