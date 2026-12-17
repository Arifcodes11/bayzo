package com.parkpulse.controller;

import com.parkpulse.domain.User;
import com.parkpulse.dto.GateDtos.ScanRequest;
import com.parkpulse.dto.GateDtos.ScanResponse;
import com.parkpulse.service.AuthService;
import com.parkpulse.service.GateService;
import jakarta.validation.Valid;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/gate")
public class GateController {

    private final GateService gateService;
    private final AuthService authService;

    public GateController(GateService gateService, AuthService authService) {
        this.gateService = gateService;
        this.authService = authService;
    }

    /** Scan a booking QR at the gate: toggles check-in / check-out. */
    @PostMapping("/scan")
    public ScanResponse scan(@Valid @RequestBody ScanRequest request,
                             Authentication authentication) {
        User scanner = authService.currentUser(authentication);
        return gateService.scan(scanner, request.qrPayload());
    }
}
