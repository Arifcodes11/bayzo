# ParkPulse 🅿️

**Park before you arrive.** A smart parking reservation platform for Bengaluru — search parking decks, see a live slot map, hold a bay for 5 minutes, book it, and roll in with a QR pass.

Built by [Mohammed Arif](https://github.com/Arifcodes11) — Java Backend Developer.

## Why this project

Parking in Bengaluru is a concurrency problem disguised as a map problem: two drivers, one bay, same second. ParkPulse solves it the way production systems do — transactional booking with overlap checks in PostgreSQL, short-lived Redis holds with TTL, JWT-secured role-based APIs, and Kafka events for every booking lifecycle change.

## Architecture

```
React + TypeScript (Vercel)
        │  REST + JWT
        ▼
Spring Boot 3 · Java 17 (Render, Docker)
   ├── Spring Security + JWT auth (USER / ADMIN roles)
   ├── Booking engine — overlap guard, holds, extend/cancel, overstay billing
   ├── PostgreSQL (Neon) — source of truth
   ├── Redis (Upstash) — 5-minute slot holds + cache
   └── Kafka (Aiven) — parkpulse.booking-events (created / cancelled / check-in / check-out)
```

The backend is a modular monolith: one deployable that fits free-tier hosting, with module boundaries (auth, lots, bookings, admin, events) that map cleanly to future microservices. Kafka and Redis are both optional at runtime — the app books correctly with either asleep, which matters on free tiers.

## Features

- **Live slot map** — parking-bay grid grouped by floor, colour-coded available / held / booked / occupied / maintenance, auto-refreshing
- **5-minute holds** — Redis TTL hold with countdown, so nobody can snatch your bay mid-booking
- **Double-booking guard** — overlapping confirmed bookings for a slot are rejected transactionally
- **QR parking pass** — booking code, vehicle, slot and time in a scannable pass
- **Admin console** — revenue/occupancy stats, check-in & check-out, overstay fees, add lots and slots
- **Auth** — signup/login with BCrypt passwords and stateless JWT, role-based access
- **Resilient frontend** — instant preview data + "waking up the Java server" state while the free-tier backend cold-starts

## Tech stack

| Layer | Tech |
|---|---|
| Backend | Java 17, Spring Boot 3, Spring Security, Spring Data JPA, Bean Validation |
| Database | PostgreSQL (Neon, free) · H2 for zero-config local dev |
| Cache / holds | Redis (Upstash, free) with in-memory fallback |
| Events | Apache Kafka (Aiven, free) — optional, off the critical path |
| Frontend | React, TypeScript, Vite, hand-written CSS design system |
| Hosting | Render (backend, Docker) · Vercel (frontend) — $0/month |
| Tests | JUnit 5, Mockito, MockMvc |

## Run locally

Backend (zero config — H2 + in-memory holds):

```bash
cd backend
mvn spring-boot:run        # http://localhost:8080 · Swagger at /swagger-ui.html
```

Frontend:

```bash
cd frontend
npm install
npm run dev                # http://localhost:5173
```

Or the full stack with Postgres/Redis/Kafka via Docker Compose: `docker compose up --build`.

## Demo accounts

| Role | Email | Password |
|---|---|---|
| Driver | `demo@parkpulse.app` | `Demo@123` |
| Admin | `admin@parkpulse.app` | `Admin@123` |

## API highlights

```
POST /api/auth/signup · /api/auth/login · GET /api/auth/me
GET  /api/lots · GET /api/lots/{id}            (live slot map)
POST /api/bookings/hold                        (5-min Redis hold)
POST /api/bookings · GET /api/bookings/my
POST /api/bookings/{id}/cancel · /extend
GET  /api/admin/stats · /api/admin/bookings
POST /api/admin/bookings/{id}/checkin · /checkout
```

Full interactive docs at `/swagger-ui.html` on the backend.

## Deployment (free tier)

- **Neon** PostgreSQL (Singapore) → `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`
- **Upstash** Redis (Mumbai) → `REDIS_URL`
- **Aiven** Kafka free tier → `KAFKA_BOOTSTRAP_SERVERS`, `KAFKA_USERNAME`, `KAFKA_PASSWORD`, `KAFKA_CA_CERT` (project CA PEM)
- **Render** free Docker web service (`render.yaml` blueprint included, JVM tuned to `-Xmx320m`)
- **Vercel** Hobby for the frontend (`VITE_API_URL` points at the Render backend)

## License

MIT — built as a portfolio project. Seed parking decks are illustrative.
