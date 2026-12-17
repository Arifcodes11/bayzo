package com.parkpulse.controller;

import com.parkpulse.domain.User;
import com.parkpulse.dto.BookingDtos.BookingResponse;
import com.parkpulse.dto.BookingDtos.CreateBookingRequest;
import com.parkpulse.dto.BookingDtos.ExtendBookingRequest;
import com.parkpulse.dto.BookingDtos.HoldRequest;
import com.parkpulse.dto.BookingDtos.HoldResponse;
import com.parkpulse.service.AuthService;
import com.parkpulse.service.BookingService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/bookings")
public class BookingController {

    private final BookingService bookingService;
    private final AuthService authService;

    public BookingController(BookingService bookingService, AuthService authService) {
        this.bookingService = bookingService;
        this.authService = authService;
    }

    @PostMapping("/hold")
    public HoldResponse hold(@Valid @RequestBody HoldRequest request,
                             Authentication authentication) {
        User user = authService.currentUser(authentication);
        return bookingService.hold(user, request.slotId());
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public BookingResponse create(@Valid @RequestBody CreateBookingRequest request,
                                  Authentication authentication) {
        User user = authService.currentUser(authentication);
        return bookingService.create(user, request);
    }

    @GetMapping("/my")
    public List<BookingResponse> myBookings(Authentication authentication) {
        User user = authService.currentUser(authentication);
        return bookingService.myBookings(user);
    }

    @PostMapping("/{id}/cancel")
    public BookingResponse cancel(@PathVariable Long id, Authentication authentication) {
        User user = authService.currentUser(authentication);
        return bookingService.cancel(user, id);
    }

    @PostMapping("/{id}/extend")
    public BookingResponse extend(@PathVariable Long id,
                                  @Valid @RequestBody ExtendBookingRequest request,
                                  Authentication authentication) {
        User user = authService.currentUser(authentication);
        return bookingService.extend(user, id, request);
    }
}
