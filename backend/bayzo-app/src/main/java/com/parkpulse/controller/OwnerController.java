package com.parkpulse.controller;

import com.parkpulse.domain.User;
import com.parkpulse.dto.BookingDtos.BookingResponse;
import com.parkpulse.dto.OwnerDtos.CreateDeckRequest;
import com.parkpulse.dto.OwnerDtos.DeckApplicationResponse;
import com.parkpulse.dto.OwnerDtos.OwnerDeckResponse;
import com.parkpulse.service.AuthService;
import com.parkpulse.service.OwnerService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/owner")
public class OwnerController {

    private final OwnerService ownerService;
    private final AuthService authService;

    public OwnerController(OwnerService ownerService, AuthService authService) {
        this.ownerService = ownerService;
        this.authService = authService;
    }

    /** Apply to list a new deck (status PENDING until an admin approves). */
    @PostMapping("/decks")
    @ResponseStatus(HttpStatus.CREATED)
    public DeckApplicationResponse apply(@Valid @RequestBody CreateDeckRequest request,
                                         Authentication authentication) {
        User owner = authService.currentUser(authentication);
        return ownerService.apply(owner, request);
    }

    /** My live decks with occupancy / revenue / bookings summary. */
    @GetMapping("/decks")
    public List<OwnerDeckResponse> myDecks(Authentication authentication) {
        User owner = authService.currentUser(authentication);
        return ownerService.myDecks(owner);
    }

    /** My deck applications (pending / approved / rejected). */
    @GetMapping("/deck-applications")
    public List<DeckApplicationResponse> myApplications(Authentication authentication) {
        User owner = authService.currentUser(authentication);
        return ownerService.myApplications(owner);
    }

    /** Bookings across all my decks. */
    @GetMapping("/bookings")
    public List<BookingResponse> myBookings(Authentication authentication) {
        User owner = authService.currentUser(authentication);
        return ownerService.myBookings(owner);
    }
}
