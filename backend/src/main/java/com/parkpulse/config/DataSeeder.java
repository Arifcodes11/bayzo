package com.parkpulse.config;

import com.parkpulse.domain.ParkingLot;
import com.parkpulse.domain.ParkingSlot;
import com.parkpulse.domain.Role;
import com.parkpulse.domain.SlotStatus;
import com.parkpulse.domain.SlotType;
import com.parkpulse.domain.User;
import com.parkpulse.repository.ParkingLotRepository;
import com.parkpulse.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

/**
 * Idempotent seed data: demo/admin users (created if absent) and six
 * Bengaluru parking lots with a lively mix of slots (only when no lots exist).
 */
@Component
public class DataSeeder implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(DataSeeder.class);

    private final UserRepository userRepository;
    private final ParkingLotRepository lotRepository;
    private final PasswordEncoder passwordEncoder;

    public DataSeeder(UserRepository userRepository,
                      ParkingLotRepository lotRepository,
                      PasswordEncoder passwordEncoder) {
        this.userRepository = userRepository;
        this.lotRepository = lotRepository;
        this.passwordEncoder = passwordEncoder;
    }

    private record LotSeed(String name, String area, String address, String pricePerHour,
                           double rating, List<String> amenities, String openHours,
                           int slotCount) {
    }

    @Override
    @Transactional
    public void run(String... args) {
        seedUsers();
        seedLots();
    }

    private void seedUsers() {
        if (!userRepository.existsByEmailIgnoreCase("demo@parkpulse.app")) {
            userRepository.save(new User("Demo Driver", "demo@parkpulse.app",
                    passwordEncoder.encode("Demo@123"), "+91 98765 43210", Role.USER));
            log.info("Seeded demo user demo@parkpulse.app");
        }
        if (!userRepository.existsByEmailIgnoreCase("admin@parkpulse.app")) {
            userRepository.save(new User("ParkPulse Admin", "admin@parkpulse.app",
                    passwordEncoder.encode("Admin@123"), "+91 90000 00000", Role.ADMIN));
            log.info("Seeded admin user admin@parkpulse.app");
        }
    }

    private void seedLots() {
        if (lotRepository.count() > 0) {
            return;
        }
        List<LotSeed> seeds = List.of(
                new LotSeed("Koramangala Forum Hub", "Koramangala",
                        "21, Hosur Road, Koramangala, Bengaluru 560095", "60", 4.7,
                        List.of("CCTV", "EV Charging", "Covered", "Security Guard", "Valet"),
                        "24x7", 20),
                new LotSeed("Indiranagar 100ft Road Park", "Indiranagar",
                        "100 Feet Road, Indiranagar, Bengaluru 560038", "50", 4.5,
                        List.of("CCTV", "Covered", "EV Charging", "Washroom"),
                        "6 AM - 11 PM", 18),
                new LotSeed("MG Road Metro Park", "MG Road",
                        "MG Road, near Trinity Metro Station, Bengaluru 560001", "80", 4.8,
                        List.of("CCTV", "Valet", "Covered", "Security Guard", "EV Charging", "Car Wash"),
                        "24x7", 16),
                new LotSeed("Whitefield ITPL Gate Park", "Whitefield",
                        "ITPL Main Road, Whitefield, Bengaluru 560066", "40", 4.4,
                        List.of("CCTV", "Security Guard", "EV Charging"),
                        "5 AM - 12 AM", 20),
                new LotSeed("HSR Layout Sector 1 Park", "HSR Layout",
                        "27th Main, Sector 1, HSR Layout, Bengaluru 560102", "30", 4.3,
                        List.of("CCTV", "Covered", "Washroom"),
                        "6 AM - 10 PM", 14),
                new LotSeed("Electronic City Phase 1 Park", "Electronic City",
                        "Hosur Road, Electronic City Phase 1, Bengaluru 560100", "35", 4.6,
                        List.of("CCTV", "EV Charging", "Security Guard", "Covered"),
                        "24x7", 18));

        String[] floors = {"B1", "G", "1"};
        SlotType[] typePattern = {
                SlotType.CAR, SlotType.CAR, SlotType.BIKE, SlotType.CAR,
                SlotType.EV, SlotType.CAR, SlotType.BIKE, SlotType.CAR};

        for (LotSeed seed : seeds) {
            ParkingLot lot = new ParkingLot(seed.name(), seed.area(), seed.address(),
                    new BigDecimal(seed.pricePerHour()), seed.rating(),
                    seed.amenities(), seed.openHours());

            List<ParkingSlot> slots = new ArrayList<>();
            int[] perFloorCounter = new int[floors.length];
            for (int i = 0; i < seed.slotCount(); i++) {
                int floorIndex = i % floors.length;
                String floor = floors[floorIndex];
                int numberOnFloor = ++perFloorCounter[floorIndex];
                String code = floor + "-" + String.format("%02d", numberOnFloor);
                SlotType type = typePattern[i % typePattern.length];

                SlotStatus status = SlotStatus.AVAILABLE;
                if (i % 5 == 3) {
                    status = SlotStatus.OCCUPIED;      // a few cars already parked
                } else if (i == 7 || (seed.slotCount() > 16 && i == 13)) {
                    status = SlotStatus.MAINTENANCE;   // 1-2 slots under maintenance
                }
                slots.add(new ParkingSlot(lot, code, floor, type, status));
            }
            lot.setSlots(slots);
            lotRepository.save(lot); // cascades to slots
        }
        log.info("Seeded {} Bengaluru parking lots", seeds.size());
    }
}
