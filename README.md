# Bayzo 🟡

**Park before you arrive.** Bayzo is a smart parking reservation platform for Bengaluru — find a deck on a real map or 3D city view, see live bays in 2D/3D, hold yours for 5 minutes, pay by UPI QR, and roll in with a QR gate pass.

Built by [Mohammed Arif](https://github.com/Arifcodes11) — Java Backend Developer.

[![Java](https://img.shields.io/badge/Java-8%20%7C%2011%20%7C%2017-orange)](https://github.com/Arifcodes11/bayzo)
[![Spring Boot](https://img.shields.io/badge/Spring%20Boot-3.3-green)](https://spring.io/projects/spring-boot)
[![React](https://img.shields.io/badge/React-TypeScript-blue)](https://react.dev)
[![Live](https://img.shields.io/badge/Live-bayzo-yellow)](https://parkpulse-seven.vercel.app)

- 🌐 **Live app:** https://parkpulse-seven.vercel.app
- ⚙️ **API health:** https://parkpulse-api-p78b.onrender.com/api/health
- 📖 **API docs (Swagger):** https://parkpulse-api-p78b.onrender.com/swagger-ui.html
- 💻 **Source:** https://github.com/Arifcodes11/bayzo

> Free-tier note: the backend sleeps after ~15 idle minutes; the first request can take ~1 minute to wake it. The frontend shows a waking banner with preview data meanwhile.

## Demo accounts

| Role | Email | Password |
|---|---|---|
| Driver | `demo@parkpulse.app` | `Demo@123` |
| Owner | `owner@bayzo.app` | `Owner@123` |
| Admin | `admin@parkpulse.app` | `Admin@123` |

## Why this project

Parking in Bengaluru is a concurrency problem disguised as a map problem: two drivers, one bay, same second. Bayzo solves it the way production systems do — transactional booking with overlap checks in PostgreSQL, short-lived Redis holds with TTL, UPI payment windows that free unpaid bays, JWT-secured role-based APIs, and Kafka events for every booking/payment lifecycle change.

## Architecture

```
React + TypeScript PWA (Vercel)
  ├── 3D city map + 3D parking deck (three.js, lazy-loaded)
  ├── Real map (Leaflet + OpenStreetMap, live availability pins)
  └── AI assistant chat · notifications · installable PWA
        │  REST + JWT
        ▼
Spring Boot 3 · Java 17 (Render, Docker) — Maven multi-module
  ├── bayzo-rules   (Java 8)  pricing, refund policy, demand scoring — pure logic
  ├── bayzo-notify  (Java 11) HttpClient: Resend email + Gemini AI client
  └── bayzo-app     (Java 17) REST API, security, booking/payment engine
        ├── PostgreSQL (Neon) — source of truth
        ├── Redis (Upstash) — 5-minute slot holds (in-memory fallback)
        └── Kafka (Aiven) — booking/payment events (optional at runtime)
```

One deployable that fits free-tier hosting, with module boundaries that map cleanly to future microservices. Redis and Kafka are both optional at runtime — Bayzo books correctly with either asleep.

## Features

- **Live bay maps, three ways** — 3D city diorama with clickable deck pins, 3D parking deck (orbit, click a bay to hold it), 2D bay grid, plus a real OpenStreetMap with directions
- **5-minute holds** — Redis TTL hold with countdown; nobody can snatch your bay mid-booking
- **UPI QR payments** — pay to the Bayzo UPI ID, confirm with UTR; 10-minute payment window frees unpaid bays; refund policy 100% (≥2h before) / 50% (<2h) / 0% (after start)
- **Double-booking guard** — overlapping bookings for a bay are rejected transactionally
- **QR gate pass + scanner** — ticket-style pass; gate staff scan to check in/out with overstay fees (15-min grace)
- **Owner onboarding** — list your deck, admin approval, owner dashboard (revenue, occupancy, bookings)
- **AI** — Gemini assistant grounded in live availability, scored deck recommendations, 12-hour demand forecast with best-time/price hints (rule-based fallback without a key)
- **Notifications** — in-app bell + best-effort email on booking/payment/refund/check-in/reminders
- **Auth & roles** — BCrypt + stateless JWT; DRIVER / OWNER / ADMIN
- **PWA** — installable, offline app shell, Bayzo black/yellow design with light/dark themes

## Tech stack

| Layer | Tech |
|---|---|
| Backend | Java 8 + 11 + 17 modules, Spring Boot 3, Spring Security, Spring Data JPA |
| Database | PostgreSQL (Neon) · H2 for zero-config local dev/tests |
| Cache / holds | Redis (Upstash) with in-memory fallback |
| Events | Apache Kafka (Aiven), off the critical path |
| AI | Google Gemini (free tier) + Java 8 scoring/forecast rules |
| Payments | UPI QR intent + UTR confirmation |
| Frontend | React, TypeScript, Vite, three.js, Leaflet/OSM, hand-written CSS |
| Hosting | Render (backend, Docker) · Vercel (frontend) — $0/month |
| Tests | JUnit 5, MockMvc — rules, API and Phase 1 flows |

## Key API endpoints

| Area | Endpoints |
|---|---|
| Auth | `POST /api/auth/signup` · `POST /api/auth/login` · `GET /api/auth/me` |
| Decks | `GET /api/lots` · `GET /api/lots/{id}` (live slot map) |
| Booking | `POST /api/bookings/hold` · `POST /api/bookings` · `GET /api/bookings/my` · cancel/extend |
| Payments | `POST /api/payments/{bookingId}/confirm` (UTR) · `GET /api/admin/payments` |
| Owner | `POST/GET /api/owner/decks` · `GET /api/owner/bookings` · admin approvals |
| Gate | `POST /api/gate/scan` (QR payload → check-in/out + overstay) |
| AI | `POST /api/ai/chat` · `GET /api/ai/recommendations` · `GET /api/ai/demand/{lotId}` |
| Notifications | `GET /api/notifications/my` · mark read / read-all |

Full contract in Swagger UI (link above).

## Run locally

Backend (H2, zero config):

```bash
cd backend
mvn spring-boot:run -pl bayzo-app -am
# API on http://localhost:8080 — try /api/health and /swagger-ui.html
```

Frontend:

```bash
cd frontend
npm install
npm run dev
# http://localhost:5173 (set VITE_API_URL if the API is elsewhere)
```

Tests:

```bash
cd backend && mvn test
```

## Configuration (environment)

`DB_URL/DB_USERNAME/DB_PASSWORD` (prod Postgres), `JWT_SECRET`, `CORS_ORIGINS`,
`REDIS_URL`, `KAFKA_*`, `UPI_VPA` (payments go live when set),
`GEMINI_API_KEY` + `GEMINI_MODEL` (AI chat), `RESEND_API_KEY` + `EMAIL_FROM` (email).
All optional locally — sensible demo/fallback behaviour when unset. Never commit secrets.

## Roadmap

Real deck partnerships, verified payment gateway, phone OTP login, monthly passes,
owner payouts, and splitting modules into microservices as traffic demands.
