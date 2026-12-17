# Bayzo Backend

Smart parking reservation backend for **Bayzo** (formerly ParkPulse) — live
slot maps, 5-minute slot holds, UPI QR payments, owner deck onboarding, gate
QR scanning, notifications, and an AI assistant for Bengaluru parking lots.

Built by Mohammed Arif as a Java backend portfolio project.

## Modules (multi-module Maven)

| Module | Java | Contents |
|--------|------|----------|
| `bayzo-rules` | **8** (`release=8`, bytecode 52) | Pure business logic, no Spring/deps: pricing, overstay, cancellation/refund policy, demand scoring + unit tests |
| `bayzo-notify` | **11** (`release=11`, bytecode 55) | Outbound clients on `java.net.http.HttpClient`, no deps: Resend email (log-only without key), Gemini API client |
| `bayzo-app` | **17** (bytecode 61) | Spring Boot 3.3 app: Web, Security + JWT, Data JPA, Redis holds (in-memory fallback), Kafka events (optional), springdoc Swagger UI |

PostgreSQL (Neon) in production, H2 in-memory for zero-config local runs.
Docker is tuned for Render's free 512 MB instance (`-Xmx320m`, Serial GC);
the Dockerfile builds all modules with JDK 17 and runs the `bayzo-app` jar.

## Run locally (zero config)

```bash
mvn -pl bayzo-app -am spring-boot:run
# or
mvn package -DskipTests && java -jar bayzo-app/target/bayzo-app.jar
```

The default profile uses an in-memory H2 database and seeds six Bengaluru
parking lots (with real coordinates) plus the demo accounts below. API at
`http://localhost:8080`, Swagger UI at `http://localhost:8080/swagger-ui.html`.

## Demo accounts (seeded automatically)

| Role   | Email                | Password  |
|--------|----------------------|-----------|
| Driver | demo@parkpulse.app   | Demo@123  |
| Owner  | owner@bayzo.app      | Owner@123 |
| Admin  | admin@parkpulse.app  | Admin@123 |

The demo owner owns the seeded Koramangala deck. New signups get role
`DRIVER` by default, or `OWNER` with `"role":"OWNER"`; `ADMIN` can never
self-register. (Legacy accounts keep role `USER`, equivalent to `DRIVER`.)

## Tests

```bash
mvn test
```

`bayzo-rules` unit tests cover pricing/overstay, refund policy and demand
scoring. `bayzo-app` MockMvc tests cover auth, holds, the payment booking
flow with overlap rejection, refunds, owner onboarding + approval, gate
scan check-in/out, notifications, AI fallback/recommendations/demand, and
admin role protection — all on H2, no external services needed.

## API

Public:

- `GET /api/health` → `{status, app, version}`
- `POST /api/auth/signup` `{name, email, password, phone?, role?}` → `{token, user}`
  (`role`: `DRIVER` default or `OWNER`; 409 if email exists)
- `POST /api/auth/login` `{email, password}` → `{token, user}` (401 on bad credentials)
- `GET /api/lots?search=&area=` → lots with live `availableSlots`,
  `latitude`/`longitude`/`photoUrl`/`ownerId`
- `GET /api/lots/{id}` → lot + slots with computed status
  (`AVAILABLE | HELD | BOOKED | OCCUPIED | MAINTENANCE`)
- `POST /api/ai/chat` `{message}` → `{reply, suggestedLotId, source}`
  (`source`: `gemini` or `fallback`; auth optional, rate-limited)
- `GET /api/ai/recommendations?area=&maxPrice=&lat=&lng=` → scored lots
  with `score`, `reasons[]`, `distanceKm`
- `GET /api/ai/demand/{lotId}` → next 12 hourly buckets
  `{hour, startsAt, demandScore, label, expectedFreeBays}`, `bestHour`,
  `peakHour`, `suggestedPriceMultiplier` (hours are Asia/Kolkata)

Authenticated (`Authorization: Bearer <jwt>`):

- `GET /api/auth/me`
- `POST /api/bookings/hold` `{slotId}` → 5-minute hold `{holdId, slotId, expiresAt}` (409 if held/booked)
- `POST /api/bookings` `{slotId, vehicleNumber, startTime, endTime}` → booking in
  `PENDING_PAYMENT` with `bookingCode` (`PP-XXXXXX`), `amount`, `qrPayload`,
  `paymentExpiresAt` (10-minute window) and `payment`
  `{paymentId, method, status, amount, vpa, upiIntent, demoMode, utr, refundAmount, paymentExpiresAt}`
- `POST /api/payments/{bookingId}/confirm` `{utr}` → validates the 12-digit UTR,
  marks payment `PAID`, booking `CONFIRMED` (owner of the booking only)
- `GET /api/bookings/my` → my bookings, newest first (with payment block)
- `POST /api/bookings/{id}/cancel` → unpaid cancels free; paid refunds per policy
  (full 2h+ before start, 50% within 2h, none after start) as `REFUNDED`
  (demo, instant) or `REFUND_PENDING` (real VPA)
- `POST /api/bookings/{id}/extend` `{extraHours}` → overlap-checked extension
- `GET /api/notifications/my`, `GET /api/notifications/unread-count`,
  `POST /api/notifications/{id}/read`, `POST /api/notifications/read-all`

Owner (`OWNER` role):

- `POST /api/owner/decks` `{name, area, address, latitude, longitude,
  pricePerHour, amenities, totalBays, evBays, photoUrl}` → application `PENDING`
- `GET /api/owner/decks` → my live decks with occupancy/revenue/bookings summary
- `GET /api/owner/deck-applications` → my applications
- `GET /api/owner/bookings` → bookings across my decks

Gate (`ADMIN` or `OWNER`; owners only their own decks):

- `POST /api/gate/scan` `{qrPayload}` (`bookingCode|vehicleNumber|slotCode`) →
  toggles check-in (`CONFIRMED → CHECKED_IN`) / check-out (`→ COMPLETED` with
  overstay fee: 15-minute grace, then per started hour). Response:
  `{bookingCode, driverName, vehicleNumber, lotName, slotCode, status,
  action, overstayFee, message}`; invalid QR → 400/404 with a clear message

Admin only (`/api/admin/**`):

- `GET /api/admin/stats` → totals, active bookings, today/total revenue (INR)
- `GET /api/admin/bookings` → all bookings with `userName`/`userEmail`
- `GET /api/admin/payments` → all payments
- `GET /api/admin/deck-applications`,
  `POST /api/admin/deck-applications/{id}/approve` (creates live lot + bays
  `G-01…`, EV bays first), `POST /api/admin/deck-applications/{id}/reject`
- `POST /api/admin/bookings/{id}/checkin` → booking `ACTIVE`, slot `OCCUPIED`
- `POST /api/admin/bookings/{id}/checkout` → booking `COMPLETED`, slot freed,
  overstay fee added if past `endTime`
- `POST /api/admin/lots` `{name, area, address, pricePerHour, amenities}`
- `POST /api/admin/lots/{id}/slots` `{code, floor, type}` (`CAR | BIKE | EV`)

Booking statuses: `PENDING_PAYMENT → CONFIRMED → CHECKED_IN` (gate) or
`ACTIVE` (admin check-in) `→ COMPLETED`; `CANCELLED`; `EXPIRED` (payment
window elapsed unpaid — the bay is freed). Errors are JSON:
`{error, message, status, timestamp}` (validation errors also include a
`fields` map). Money is `BigDecimal` serialized as a JSON number; times are
ISO-8601 `Instant`s.

## Environment variables (production / Render)

| Variable | Required | Notes |
|----------|----------|-------|
| `SPRING_PROFILES_ACTIVE` | yes | `prod` (the Dockerfile already sets this) |
| `DB_URL` | yes | `jdbc:postgresql://<neon-host>/<db>?sslmode=require` |
| `DB_USERNAME` | yes | Neon username |
| `DB_PASSWORD` | yes | Neon password |
| `JWT_SECRET` | yes | Long random secret, at least 32 characters |
| `CORS_ORIGINS` | no | Comma-separated origin patterns, default `http://localhost:5173,https://*.vercel.app` |
| `UPI_VPA` | no | Real merchant VPA for UPI QR payments. Unset = demo mode (`bayzo.demo@okhdfcbank`, instant refunds, `demoMode:true`) |
| `GEMINI_API_KEY` | no | Enables the Gemini AI assistant; without it chat uses the rule-based fallback |
| `GEMINI_MODEL` | no | Default `gemini-2.0-flash` |
| `RESEND_API_KEY` | no | Enables Resend notification emails; without it emails are log-only |
| `EMAIL_FROM` | no | Default `Bayzo <onboarding@resend.dev>` |
| `REDIS_URL` | no | Upstash `rediss://default:<password>@<host>:6379`. Without it, holds use an in-memory store |
| `KAFKA_BOOTSTRAP_SERVERS` | no | Aiven `host:port`. Without it, booking events are only logged |
| `KAFKA_USERNAME` / `KAFKA_PASSWORD` | no | Enables SASL_SSL + SCRAM-SHA-256 (Aiven) |
| `KAFKA_CA_CERT` | no | Aiven project CA certificate (PEM). Required for TLS trust with Aiven; a truststore is built from it at startup |
| `PORT` | no | Provided by Render; defaults to 8080 |

See `.env.example`. Never commit real secrets.

## Design notes

- **No double-booking:** holds use Redis `SET NX` with a 5-minute TTL
  (key `hold:slot:{id}`); booking creation re-checks hold ownership and
  overlapping blocking bookings (`PENDING_PAYMENT` inside its window,
  `CONFIRMED`, `ACTIVE`, `CHECKED_IN`) in the database. Expired-unpaid
  bookings never block, even before the expiry sweep runs.
- **Computed slot status:** only `AVAILABLE`/`OCCUPIED`/`MAINTENANCE` are
  stored. `HELD` (active hold) and `BOOKED` (booking overlapping now) are
  derived at read time, so the live map is always consistent.
- **Payments:** UPI intent `upi://pay?pa=<vpa>&pn=Bayzo&am=<amount>&cu=INR&tn=<bookingCode>`;
  the driver confirms with the 12-digit UTR. Refund/overstay/pricing rules
  live in the Java 8 `bayzo-rules` module and are unit-tested there.
- **Notifications:** in-app rows plus best-effort async email (Resend or
  log-only) on booking confirmed/cancelled, payment, refund, check-in/out,
  deck approval and a 1-hour-before-start reminder. Never fails a request.
- **Kafka never breaks bookings:** events (`BOOKING_CREATED`, `BOOKING_CONFIRMED`,
  `..._CANCELLED`, `..._EXTENDED`, `..._CHECKED_IN`, `..._CHECKED_OUT`,
  `BOOKING_EXPIRED`, `payment.completed`, `payment.refunded`) are published to
  `parkpulse.booking-events` after the DB transaction commits, asynchronously,
  with all failures caught and logged.
- **Modular monolith:** one deployable service (free hosting can't run several),
  split into Java 8/11/17 modules by concern so it can split into
  microservices later. Schema changes are additive only (`ddl-auto: update`):
  new tables `payments`, `notifications`, `deck_applications`; new nullable
  columns on `bookings` and `parking_lots`.

## Docker

```bash
docker build -t bayzo-backend .
docker run -p 8080:8080 \
  -e DB_URL='jdbc:postgresql://<host>/<db>?sslmode=require' \
  -e DB_USERNAME=... -e DB_PASSWORD=... -e JWT_SECRET=... \
  bayzo-backend
```

Build context is `backend/` (Render `rootDir: backend`, `dockerfilePath:
./Dockerfile`). Multi-stage build (Maven + Temurin 17 → Temurin 17 JRE
Alpine), non-root user, healthcheck against `/api/health`.
