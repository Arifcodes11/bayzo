package com.parkpulse.service;

import com.parkpulse.domain.Booking;
import com.parkpulse.domain.BookingStatus;
import com.parkpulse.domain.DeckApplication;
import com.parkpulse.domain.ParkingLot;
import com.parkpulse.domain.ParkingSlot;
import com.parkpulse.domain.SlotStatus;
import com.parkpulse.domain.SlotType;
import com.parkpulse.domain.User;
import com.parkpulse.dto.BookingDtos.BookingResponse;
import com.parkpulse.dto.OwnerDtos.CreateDeckRequest;
import com.parkpulse.dto.OwnerDtos.DeckApplicationResponse;
import com.parkpulse.dto.OwnerDtos.OwnerDeckResponse;
import com.parkpulse.exception.ApiException;
import com.parkpulse.repository.BookingRepository;
import com.parkpulse.repository.DeckApplicationRepository;
import com.parkpulse.repository.ParkingLotRepository;
import com.parkpulse.repository.ParkingSlotRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

/**
 * Owner onboarding: an OWNER applies to list a deck; an admin approves,
 * which creates the live ParkingLot with generated bays (G-01, G-02, ...,
 * EV bays first) owned by that owner.
 */
@Service
public class OwnerService {

    private static final Set<BookingStatus> REVENUE_STATUSES = Set.of(
            BookingStatus.CONFIRMED, BookingStatus.ACTIVE,
            BookingStatus.CHECKED_IN, BookingStatus.COMPLETED);
    private static final Set<BookingStatus> ACTIVE_STATUSES = Set.of(
            BookingStatus.ACTIVE, BookingStatus.CHECKED_IN);

    private final DeckApplicationRepository applicationRepository;
    private final ParkingLotRepository lotRepository;
    private final ParkingSlotRepository slotRepository;
    private final BookingRepository bookingRepository;
    private final LotService lotService;
    private final PaymentService paymentService;
    private final NotificationService notificationService;

    public OwnerService(DeckApplicationRepository applicationRepository,
                        ParkingLotRepository lotRepository,
                        ParkingSlotRepository slotRepository,
                        BookingRepository bookingRepository,
                        LotService lotService,
                        PaymentService paymentService,
                        NotificationService notificationService) {
        this.applicationRepository = applicationRepository;
        this.lotRepository = lotRepository;
        this.slotRepository = slotRepository;
        this.bookingRepository = bookingRepository;
        this.lotService = lotService;
        this.paymentService = paymentService;
        this.notificationService = notificationService;
    }

    // ---------------------------------------------------------------- owner

    @Transactional
    public DeckApplicationResponse apply(User owner, CreateDeckRequest request) {
        int evBays = request.evBays() == null ? 0 : request.evBays();
        if (evBays > request.totalBays()) {
            throw ApiException.badRequest("evBays cannot exceed totalBays");
        }
        DeckApplication application = new DeckApplication();
        application.setOwner(owner);
        application.setName(request.name().trim());
        application.setArea(request.area().trim());
        application.setAddress(request.address().trim());
        application.setLatitude(request.latitude());
        application.setLongitude(request.longitude());
        application.setPricePerHour(request.pricePerHour());
        application.setAmenities(request.amenities() != null ? request.amenities() : List.of());
        application.setTotalBays(request.totalBays());
        application.setEvBays(evBays);
        application.setPhotoUrl(request.photoUrl());
        application.setStatus(DeckApplication.Status.PENDING);
        applicationRepository.save(application);
        return DeckApplicationResponse.from(application);
    }

    @Transactional(readOnly = true)
    public List<DeckApplicationResponse> myApplications(User owner) {
        return applicationRepository.findByOwnerIdOrderByCreatedAtDesc(owner.getId()).stream()
                .map(DeckApplicationResponse::from)
                .toList();
    }

    /** The owner's live decks with occupancy / revenue / bookings summary. */
    @Transactional(readOnly = true)
    public List<OwnerDeckResponse> myDecks(User owner) {
        List<Booking> ownerBookings = bookingRepository.findByLotOwnerId(owner.getId());
        return lotRepository.findByOwnerIdOrderByIdAsc(owner.getId()).stream()
                .map(lot -> toOwnerDeck(lot, ownerBookings))
                .toList();
    }

    private OwnerDeckResponse toOwnerDeck(ParkingLot lot, List<Booking> ownerBookings) {
        List<ParkingSlot> slots = slotRepository.findByLotIdOrderByFloorAscCodeAsc(lot.getId());
        long available = lotService.availableCount(slots);
        long occupied = slots.stream()
                .filter(s -> s.getStatus() == SlotStatus.OCCUPIED)
                .count();
        List<Booking> lotBookings = ownerBookings.stream()
                .filter(b -> b.getSlot().getLot().getId().equals(lot.getId()))
                .toList();
        long active = lotBookings.stream()
                .filter(b -> ACTIVE_STATUSES.contains(b.getStatus()))
                .count();
        BigDecimal revenue = lotBookings.stream()
                .filter(b -> REVENUE_STATUSES.contains(b.getStatus()))
                .map(Booking::getAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        double occupancyPercent = slots.isEmpty() ? 0.0
                : BigDecimal.valueOf((slots.size() - available) * 100.0 / slots.size())
                        .setScale(1, RoundingMode.HALF_UP).doubleValue();
        return new OwnerDeckResponse(
                lot.getId(), lot.getName(), lot.getArea(), lot.getAddress(),
                lot.getPricePerHour(), lot.getRating(), lot.amenityList(),
                lot.getOpenHours(), lot.getLatitude(), lot.getLongitude(),
                lot.getPhotoUrl(), lot.getOwnerId(),
                slots.size(), available, occupied, occupancyPercent,
                lotBookings.size(), active, revenue);
    }

    @Transactional(readOnly = true)
    public List<BookingResponse> myBookings(User owner) {
        return bookingRepository.findByLotOwnerId(owner.getId()).stream()
                .map(b -> BookingResponse.from(b, paymentService.infoFor(b)))
                .toList();
    }

    // ---------------------------------------------------------------- admin

    @Transactional(readOnly = true)
    public List<DeckApplicationResponse> allApplications() {
        return applicationRepository.findAllByOrderByCreatedAtDesc().stream()
                .map(DeckApplicationResponse::from)
                .toList();
    }

    /** Approve: create the live lot + generated bays, notify the owner. */
    @Transactional
    public DeckApplicationResponse approve(Long applicationId) {
        DeckApplication application = getPending(applicationId);

        ParkingLot lot = new ParkingLot(
                application.getName(),
                application.getArea(),
                application.getAddress(),
                application.getPricePerHour(),
                4.5,
                application.amenityList(),
                "24x7");
        lot.setOwnerId(application.getOwner().getId());
        lot.setLatitude(application.getLatitude());
        lot.setLongitude(application.getLongitude());
        lot.setPhotoUrl(application.getPhotoUrl());

        List<ParkingSlot> slots = new ArrayList<>();
        for (int i = 1; i <= application.getTotalBays(); i++) {
            SlotType type = i <= application.getEvBays() ? SlotType.EV : SlotType.CAR;
            slots.add(new ParkingSlot(
                    lot, String.format("G-%02d", i), "G", type, SlotStatus.AVAILABLE));
        }
        lot.setSlots(slots);
        lotRepository.save(lot); // cascades to slots

        application.setStatus(DeckApplication.Status.APPROVED);
        application.setCreatedLotId(lot.getId());
        application.setReviewedAt(Instant.now());
        applicationRepository.save(application);

        notificationService.notify(application.getOwner(), "DECK_APPROVED",
                "Your deck is live on Bayzo",
                "Congratulations! \"" + lot.getName() + "\" in " + lot.getArea()
                        + " is now live with " + application.getTotalBays()
                        + " bays. Drivers can book it right away.",
                null);
        return DeckApplicationResponse.from(application);
    }

    @Transactional
    public DeckApplicationResponse reject(Long applicationId) {
        DeckApplication application = getPending(applicationId);
        application.setStatus(DeckApplication.Status.REJECTED);
        application.setReviewedAt(Instant.now());
        applicationRepository.save(application);
        notificationService.notify(application.getOwner(), "DECK_REJECTED",
                "Deck application update",
                "Your application for \"" + application.getName()
                        + "\" was not approved this time. Please review the details "
                        + "and apply again.",
                null);
        return DeckApplicationResponse.from(application);
    }

    private DeckApplication getPending(Long applicationId) {
        DeckApplication application = applicationRepository.findById(applicationId)
                .orElseThrow(() -> ApiException.notFound("Deck application not found"));
        if (application.getStatus() != DeckApplication.Status.PENDING) {
            throw ApiException.badRequest(
                    "This application has already been " + application.getStatus().name().toLowerCase());
        }
        return application;
    }
}
