package com.parkpulse.controller;

import com.parkpulse.dto.AdminDtos.AdminStatsResponse;
import com.parkpulse.dto.BookingDtos.BookingResponse;
import com.parkpulse.dto.LotDtos.CreateLotRequest;
import com.parkpulse.dto.LotDtos.CreateSlotRequest;
import com.parkpulse.dto.LotDtos.LotResponse;
import com.parkpulse.dto.LotDtos.SlotResponse;
import com.parkpulse.dto.OwnerDtos.DeckApplicationResponse;
import com.parkpulse.dto.PaymentDtos.PaymentResponse;
import com.parkpulse.service.AdminService;
import com.parkpulse.service.BookingService;
import com.parkpulse.service.OwnerService;
import com.parkpulse.service.PaymentService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/admin")
public class AdminController {

    private final AdminService adminService;
    private final BookingService bookingService;
    private final PaymentService paymentService;
    private final OwnerService ownerService;

    public AdminController(AdminService adminService, BookingService bookingService,
                           PaymentService paymentService, OwnerService ownerService) {
        this.adminService = adminService;
        this.bookingService = bookingService;
        this.paymentService = paymentService;
        this.ownerService = ownerService;
    }

    @GetMapping("/stats")
    public AdminStatsResponse stats() {
        return adminService.stats();
    }

    @GetMapping("/bookings")
    public List<BookingResponse> bookings() {
        return bookingService.allBookings();
    }

    @PostMapping("/bookings/{id}/checkin")
    public BookingResponse checkIn(@PathVariable Long id) {
        return bookingService.checkIn(id);
    }

    @PostMapping("/bookings/{id}/checkout")
    public BookingResponse checkOut(@PathVariable Long id) {
        return bookingService.checkOut(id);
    }

    @GetMapping("/payments")
    public List<PaymentResponse> payments() {
        return paymentService.allPayments();
    }

    @GetMapping("/deck-applications")
    public List<DeckApplicationResponse> deckApplications() {
        return ownerService.allApplications();
    }

    @PostMapping("/deck-applications/{id}/approve")
    public DeckApplicationResponse approveDeck(@PathVariable Long id) {
        return ownerService.approve(id);
    }

    @PostMapping("/deck-applications/{id}/reject")
    public DeckApplicationResponse rejectDeck(@PathVariable Long id) {
        return ownerService.reject(id);
    }

    @PostMapping("/lots")
    @ResponseStatus(HttpStatus.CREATED)
    public LotResponse createLot(@Valid @RequestBody CreateLotRequest request) {
        return adminService.createLot(request);
    }

    @PostMapping("/lots/{id}/slots")
    @ResponseStatus(HttpStatus.CREATED)
    public SlotResponse createSlot(@PathVariable Long id,
                                   @Valid @RequestBody CreateSlotRequest request) {
        return adminService.createSlot(id, request);
    }
}
