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
import org.springframework.core.annotation.Order;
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
@Order(100) // after SchemaMigration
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
                           int slotCount, double latitude, double longitude) {
    }

    /** Real Bengaluru coordinates per seeded area (for the live map). */
    private static final java.util.Map<String, double[]> AREA_COORDS = java.util.Map.of(
            "MG Road", new double[]{12.9758, 77.6063},
            "Koramangala", new double[]{12.9352, 77.6245},
            "Indiranagar", new double[]{12.9784, 77.6408},
            "Whitefield", new double[]{12.9698, 77.7500},
            "HSR Layout", new double[]{12.9116, 77.6412},
            "Electronic City", new double[]{12.8452, 77.6602});

    @Override
    @Transactional
    public void run(String... args) {
        seedUsers();
        seedLots();
        backfillLotCoordinates();
        assignDemoOwnerDeck();
    }

    private void seedUsers() {
        if (!userRepository.existsByEmailIgnoreCase("demo@parkpulse.app")) {
            userRepository.save(new User("Demo Driver", "demo@parkpulse.app",
                    passwordEncoder.encode("Demo@123"), "+91 98765 43210", Role.USER));
            log.info("Seeded demo user demo@parkpulse.app");
        }
        if (!userRepository.existsByEmailIgnoreCase("admin@parkpulse.app")) {
            userRepository.save(new User("Bayzo Admin", "admin@parkpulse.app",
                    passwordEncoder.encode("Admin@123"), "+91 90000 00000", Role.ADMIN));
            log.info("Seeded admin user admin@parkpulse.app");
        }
        if (!userRepository.existsByEmailIgnoreCase("owner@bayzo.app")) {
            userRepository.save(new User("Demo Owner", "owner@bayzo.app",
                    passwordEncoder.encode("Owner@123"), "+91 98888 88888", Role.OWNER));
            log.info("Seeded demo owner owner@bayzo.app");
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
                        "24x7", 20, 12.9352, 77.6245),
                new LotSeed("Indiranagar 100ft Road Park", "Indiranagar",
                        "100 Feet Road, Indiranagar, Bengaluru 560038", "50", 4.5,
                        List.of("CCTV", "Covered", "EV Charging", "Washroom"),
                        "6 AM - 11 PM", 18, 12.9784, 77.6408),
                new LotSeed("MG Road Metro Park", "MG Road",
                        "MG Road, near Trinity Metro Station, Bengaluru 560001", "80", 4.8,
                        List.of("CCTV", "Valet", "Covered", "Security Guard", "EV Charging", "Car Wash"),
                        "24x7", 16, 12.9758, 77.6063),
                new LotSeed("Whitefield ITPL Gate Park", "Whitefield",
                        "ITPL Main Road, Whitefield, Bengaluru 560066", "40", 4.4,
                        List.of("CCTV", "Security Guard", "EV Charging"),
                        "5 AM - 12 AM", 20, 12.9698, 77.7500),
                new LotSeed("HSR Layout Sector 1 Park", "HSR Layout",
                        "27th Main, Sector 1, HSR Layout, Bengaluru 560102", "30", 4.3,
                        List.of("CCTV", "Covered", "Washroom"),
                        "6 AM - 10 PM", 14, 12.9116, 77.6412),
                new LotSeed("Electronic City Phase 1 Park", "Electronic City",
                        "Hosur Road, Electronic City Phase 1, Bengaluru 560100", "35", 4.6,
                        List.of("CCTV", "EV Charging", "Security Guard", "Covered"),
                        "24x7", 18, 12.8452, 77.6602));

        String[] floors = {"B1", "G", "1"};
        SlotType[] typePattern = {
                SlotType.CAR, SlotType.CAR, SlotType.BIKE, SlotType.CAR,
                SlotType.EV, SlotType.CAR, SlotType.BIKE, SlotType.CAR};

        for (LotSeed seed : seeds) {
            ParkingLot lot = new ParkingLot(seed.name(), seed.area(), seed.address(),
                    new BigDecimal(seed.pricePerHour()), seed.rating(),
                    seed.amenities(), seed.openHours());
            lot.setLatitude(seed.latitude());
            lot.setLongitude(seed.longitude());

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

    /** Existing lots (e.g. live Neon DB): fill coordinates only where missing. */
    private void backfillLotCoordinates() {
        for (ParkingLot lot : lotRepository.findAll()) {
            if (lot.getLatitude() == null || lot.getLongitude() == null) {
                double[] coords = AREA_COORDS.get(lot.getArea());
                if (coords != null) {
                    lot.setLatitude(coords[0]);
                    lot.setLongitude(coords[1]);
                    lotRepository.save(lot);
                    log.info("Backfilled coordinates for lot {} ({})",
                            lot.getName(), lot.getArea());
                }
            }
        }
    }

    /** Give the demo owner one seeded deck (Koramangala) if it has no owner yet. */
    private void assignDemoOwnerDeck() {
        userRepository.findByEmailIgnoreCase("owner@bayzo.app").ifPresent(owner -> {
            lotRepository.findAll().stream()
                    .filter(lot -> "Koramangala".equalsIgnoreCase(lot.getArea()))
                    .filter(lot -> lot.getOwnerId() == null)
                    .findFirst()
                    .ifPresent(lot -> {
                        lot.setOwnerId(owner.getId());
                        lotRepository.save(lot);
                        log.info("Assigned lot {} to demo owner", lot.getName());
                    });
        });
    }
}
