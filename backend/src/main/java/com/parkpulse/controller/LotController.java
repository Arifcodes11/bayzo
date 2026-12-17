package com.parkpulse.controller;

import com.parkpulse.dto.LotDtos.LotDetailResponse;
import com.parkpulse.dto.LotDtos.LotResponse;
import com.parkpulse.service.LotService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/lots")
public class LotController {

    private final LotService lotService;

    public LotController(LotService lotService) {
        this.lotService = lotService;
    }

    @GetMapping
    public List<LotResponse> listLots(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String area) {
        return lotService.listLots(search, area);
    }

    @GetMapping("/{id}")
    public LotDetailResponse getLot(@PathVariable Long id) {
        return lotService.getLot(id);
    }
}
