package com.parkpulse.controller;

import com.parkpulse.dto.AiDtos.ChatRequest;
import com.parkpulse.dto.AiDtos.ChatResponse;
import com.parkpulse.dto.AiDtos.DemandResponse;
import com.parkpulse.dto.AiDtos.RecommendationResponse;
import com.parkpulse.service.AiService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/ai")
public class AiController {

    private final AiService aiService;

    public AiController(AiService aiService) {
        this.aiService = aiService;
    }

    /** AI chat assistant. Auth optional; rate-limited per user/IP. */
    @PostMapping("/chat")
    public ChatResponse chat(@Valid @RequestBody ChatRequest request,
                             Authentication authentication,
                             HttpServletRequest httpRequest) {
        String key = (authentication != null && authentication.isAuthenticated()
                && !"anonymousUser".equals(authentication.getName()))
                ? "user:" + authentication.getName()
                : "ip:" + httpRequest.getRemoteAddr();
        aiService.checkRateLimit(key);
        return aiService.chat(request.message());
    }

    @GetMapping("/recommendations")
    public List<RecommendationResponse> recommendations(
            @RequestParam(required = false) String area,
            @RequestParam(required = false) Double maxPrice,
            @RequestParam(required = false) Double lat,
            @RequestParam(required = false) Double lng) {
        return aiService.recommendations(area, maxPrice, lat, lng);
    }

    @GetMapping("/demand/{lotId}")
    public DemandResponse demand(@PathVariable Long lotId) {
        return aiService.demand(lotId);
    }
}
