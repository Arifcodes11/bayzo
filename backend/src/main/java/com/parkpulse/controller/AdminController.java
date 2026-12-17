package com.parkpulse.controller;

import com.parkpulse.dto.AdminDtos.AdminStatsResponse;
import com.parkpulse.dto.BookingDtos.BookingResponse;
import com.parkpulse.dto.LotDtos.CreateLotRequest;
import com.parkpulse.dto.LotDtos.CreateSlotRequest;
import com.parkpulse.dto.LotDtos.LotResponse;
import com.parkpulse.dto.LotDtos.SlotResponse;
import com.parkpulse.service.AdminService;
import com.parkpulse.service.BookingService;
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

    public AdminController(AdminService adminService, BookingService bookingService) {
        this.adminService = adminService;
        this.bookingService = bookingService;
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
