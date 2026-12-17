# ParkPulse Backend

Smart parking reservation backend for **ParkPulse** — live slot maps, 5-minute
slot holds, QR booking passes, and an admin dashboard for Bengaluru parking lots.

Built by Mohammed Arif as a Java backend portfolio project.

## Stack

- **Java 17** (strictly — no newer language features)
- Spring Boot 3.3, Spring Web, Spring Security + JWT (jjwt), Spring Data JPA
- PostgreSQL (Neon) in production, H2 in-memory for zero-config local runs
- Redis (Upstash) for slot holds, with an in-memory fallback
- Apache Kafka (Aiven) for booking events — fully optional, never blocks a booking
- Bean Validation, Actuator health, springdoc-openapi (Swagger UI)
- Docker, tuned for Render's free 512 MB instance (`-Xmx320m`, Serial GC)

## Run locally (zero config)

```bash
mvn spring-boot:run
# or
mvn package -DskipTests && java -jar target/parkpulse-backend.jar
```

The default profile uses an in-memory H2 database and seeds six Bengaluru
parking lots plus the demo accounts below. API at `http://localhost:8080`,
Swagger UI at `http://localhost:8080/swagger-ui.html`.

## Demo accounts (seeded automatically)

| Role  | Email                | Password  |
|-------|----------------------|-----------|
| User  | demo@parkpulse.app   | Demo@123  |
| Admin | admin@parkpulse.app  | Admin@123 |

## Tests

```bash
mvn test
```

Covers auth signup/login/duplicate-email, seeded lot listing, slot-hold
conflicts between users, booking creation with overlap rejection and cancel,
and admin role protection — all on H2 with MockMvc, no external services needed.

## API

Public:

- `GET /api/health` → `{status, app, version}`
- `POST /api/auth/signup` `{name, email, password, phone?}` → `{token, user}` (409 if email exists)
- `POST /api/auth/login` `{email, password}` → `{token, user}` (401 on bad credentials)
- `GET /api/lots?search=&area=` → lots with live `availableSlots`
- `GET /api/lots/{id}` → lot + slots with computed status
  (`AVAILABLE | HELD | BOOKED | OCCUPIED | MAINTENANCE`)

Authenticated (`Authorization: Bearer <jwt>`):

- `GET /api/auth/me`
- `POST /api/bookings/hold` `{slotId}` → 5-minute hold `{holdId, slotId, expiresAt}` (409 if held/booked)
- `POST /api/bookings` `{slotId, vehicleNumber, startTime, endTime}` → booking with
  `bookingCode` (`PP-XXXXXX`), `amount` (ceil hours × price/hour) and `qrPayload`
- `GET /api/bookings/my` → my bookings, newest first
- `POST /api/bookings/{id}/cancel` → only confirmed bookings starting in the future
- `POST /api/bookings/{id}/extend` `{extraHours}` → overlap-checked extension

Admin only (`/api/admin/**`):

- `GET /api/admin/stats` → totals, active bookings, today/total revenue (INR)
- `GET /api/admin/bookings` → all bookings with `userName`/`userEmail`
- `POST /api/admin/bookings/{id}/checkin` → booking `ACTIVE`, slot `OCCUPIED`
- `POST /api/admin/bookings/{id}/checkout` → booking `COMPLETED`, slot freed,
  overstay fee added to `amount` if past `endTime`
- `POST /api/admin/lots` `{name, area, address, pricePerHour, amenities}`
- `POST /api/admin/lots/{id}/slots` `{code, floor, type}` (`CAR | BIKE | EV`)

Errors are JSON: `{error, message, status, timestamp}` (validation errors also
include a `fields` map). Money is `BigDecimal` serialized as a JSON number;
times are ISO-8601 `Instant`s.

## Environment variables (production / Render)

| Variable | Required | Notes |
|----------|----------|-------|
| `SPRING_PROFILES_ACTIVE` | yes | `prod` (the Dockerfile already sets this) |
| `DB_URL` | yes | `jdbc:postgresql://<neon-host>/<db>?sslmode=require` |
| `DB_USERNAME` | yes | Neon username |
| `DB_PASSWORD` | yes | Neon password |
| `JWT_SECRET` | yes | Long random secret, at least 32 characters |
| `CORS_ORIGINS` | no | Comma-separated origin patterns, default `http://localhost:5173,https://*.vercel.app` |
| `REDIS_URL` | no | Upstash `rediss://default:<password>@<host>:6379`. Without it, holds use an in-memory store |
| `KAFKA_BOOTSTRAP_SERVERS` | no | Aiven `host:port`. Without it, booking events are only logged |
| `KAFKA_USERNAME` / `KAFKA_PASSWORD` | no | Enables SASL_SSL + SCRAM-SHA-256 (Aiven) |
| `KAFKA_CA_CERT` | no | Aiven project CA certificate (PEM). Required for TLS trust with Aiven; a truststore is built from it at startup |
| `PORT` | no | Provided by Render; defaults to 8080 |

See `.env.example`. Never commit real secrets.

## Design notes

- **No double-booking:** holds use Redis `SET NX` with a 5-minute TTL
  (key `hold:slot:{id}`); booking creation re-checks hold ownership and
  overlapping `CONFIRMED`/`ACTIVE` bookings in the database.
- **Computed slot status:** only `AVAILABLE`/`OCCUPIED`/`MAINTENANCE` are
  stored. `HELD` (active hold) and `BOOKED` (booking overlapping now) are
  derived at read time, so the live map is always consistent.
- **Kafka never breaks bookings:** events (`BOOKING_CREATED`, `..._CANCELLED`,
  `..._EXTENDED`, `..._CHECKED_IN`, `..._CHECKED_OUT`) are published to
  `parkpulse.booking-events` after the DB transaction commits, asynchronously,
  with all failures caught and logged. A consumer logs events when Kafka is on.
- **Modular monolith:** one deployable service (free hosting can't run several),
  structured by domain so it can split into microservices later.

## Docker

```bash
docker build -t parkpulse-backend .
docker run -p 8080:8080 \
  -e DB_URL='jdbc:postgresql://<host>/<db>?sslmode=require' \
  -e DB_USERNAME=... -e DB_PASSWORD=... -e JWT_SECRET=... \
  parkpulse-backend
```

Multi-stage build (Maven + Temurin 17 → Temurin 17 JRE Alpine), non-root user,
healthcheck against `/api/health`.
