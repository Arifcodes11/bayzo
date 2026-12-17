# Bayzo Architecture

Bayzo is a smart-parking platform for Bengaluru: drivers find a live deck,
hold a bay for 5 minutes, book and pay by UPI, then enter with a QR pass.
Deck owners list their space; admins approve decks and oversee operations.

- **Live app:** https://bayzo-seven.vercel.app
- **API:** https://bayzo-api.onrender.com (`GET /api/health`, Swagger at `/swagger-ui.html`)

## System overview

```mermaid
flowchart LR
    subgraph Client
        FE["React + TypeScript PWA<br/>(Vercel)"]
    end
    subgraph Backend["Spring Boot backend (Render, Docker)"]
        APP["bayzo-app<br/>Java 17 · REST API · JWT · RBAC"]
        RULES["bayzo-rules<br/>Java 8 · pricing / refund / demand"]
        NOTIFY["bayzo-notify<br/>Java 11 · email + Gemini client"]
        APP --> RULES
        APP --> NOTIFY
    end
    FE -->|HTTPS JSON| APP
    APP --> PG[("PostgreSQL<br/>Neon")]
    APP --> REDIS[("Redis<br/>Upstash · bay holds/cache")]
    APP -->|booking events| KAFKA[["Kafka<br/>Aiven"]]
    NOTIFY --> GEMINI["Gemini AI<br/>chat assistant"]
    FE --> OSM["OpenStreetMap<br/>street tiles"]
```

## Backend — multi-module Maven (`backend/`)

| Module | Java | Responsibility |
|---|---|---|
| `bayzo-rules` | 8 | Pure, dependency-free business logic: `PricingRules`, `RefundPolicy` (100% ≥ 2h before start, 50% < 2h, 0% after), `DemandScore`. Fully unit-tested, no Spring. |
| `bayzo-notify` | 11 | Outbound HTTP via `java.net.http.HttpClient`: transactional email (Resend; log-only without a key) and the Gemini `generateContent` client (key in header, timeout, graceful fallback). |
| `bayzo-app` | 17 | Spring Boot 3.3 application: REST controllers, services, JPA repositories, JWT security, scheduling. Depends on both modules above. |

Layering inside `bayzo-app` (package `com.parkpulse`, the project's original
internal name): `controller → service → repository → domain`, with `dto`,
`security`, `config` and `exception` packages alongside.

Key design points:

- **No double-booking:** a bay is held in Redis for 5 minutes while the driver
  pays; holds expire automatically and the booking/payment state machine
  (`PENDING_PAYMENT → CONFIRMED → CHECKED_IN → COMPLETED`, plus
  `CANCELLED` / `REFUNDED` / `EXPIRED`) is enforced server-side. Redis/Kafka
  outages degrade gracefully — holds fall back to in-memory and event
  publishing never fails a booking.
- **Payments:** UPI QR intent (`upi://pay?pa=bayzo@ybl…`) with manual
  12-digit UTR confirmation, duplicate-UTR rejection and idempotent confirm.
- **Auth & roles:** JWT access tokens; roles `USER` (driver), `OWNER`,
  `ADMIN` enforced per endpoint. Owner deck applications require admin approval
  before a deck and its bays go live.
- **Gate flow:** QR payload scan toggles check-in/check-out; overstay is
  billed per started hour after a 15-minute grace period.
- **AI:** chat answers are grounded in live lot data with a rule-based
  fallback if Gemini is unavailable; recommendations and demand forecasts use
  the Java 8 scoring rules.
- **Events & jobs:** booking/payment lifecycle events are published to Kafka;
  scheduled jobs expire unpaid bookings and send start reminders.

## Frontend (`frontend/`)

React 19 + TypeScript + Vite, installable PWA with light/dark themes.

- `src/views/` — Home, LotDetail (2D/3D bay picker), Auth, Bookings,
  Gate (QR scanner), Owner, Admin.
- `src/three/` — lazy-loaded three.js scenes: 3D city map and 3D parking deck.
- `src/components/` — real street map (Leaflet + OpenStreetMap), AI assistant,
  payment modal, notifications, install prompt.
- The frontend talks only to the REST API (`VITE_API_URL`); it holds no secrets.

## Data

PostgreSQL (Neon) is the source of truth: users, parking lots/slots,
bookings, payments, notifications and deck applications. Schema evolves
additively (`ddl-auto=update` plus a startup migration for enum constraints),
so deploys never destroy data.

## Deployment

Everything runs on free tiers — see [DEPLOYMENT.md](DEPLOYMENT.md).
Local development: [DEVELOPMENT.md](DEVELOPMENT.md). API reference: [API.md](API.md).
