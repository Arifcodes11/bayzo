package com.parkpulse.controller;

import com.parkpulse.domain.User;
import com.parkpulse.dto.BookingDtos.BookingResponse;
import com.parkpulse.dto.PaymentDtos.ConfirmPaymentRequest;
import com.parkpulse.service.AuthService;
import com.parkpulse.service.PaymentService;
import jakarta.validation.Valid;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/payments")
public class PaymentController {

    private final PaymentService paymentService;
    private final AuthService authService;

    public PaymentController(PaymentService paymentService, AuthService authService) {
        this.paymentService = paymentService;
        this.authService = authService;
    }

    /** Confirm a UPI payment with its 12-digit UTR; confirms the booking. */
    @PostMapping("/{bookingId}/confirm")
    public BookingResponse confirm(@PathVariable Long bookingId,
                                   @Valid @RequestBody ConfirmPaymentRequest request,
                                   Authentication authentication) {
        User user = authService.currentUser(authentication);
        return paymentService.confirm(user, bookingId, request.utr());
    }
}
