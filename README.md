<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&height=180&color=0:070b14,55:173a6e,100:6ea8ff&text=BAYZO&fontSize=72&fontColor=dbeafe&fontAlignY=38&desc=Park%20before%20you%20arrive.&descAlignY=58&descSize=20&animation=fadeIn" width="100%" alt="Bayzo header wave"/>

<a href="https://bayzo.vercel.app">
  <img src="docs/assets/hero.png" width="920" alt="Bayzo — clean blue car in a premium parking deck, Find it. Book it. Park it."/>
</a>

<br/>

<a href="https://bayzo.vercel.app">
  <img src="https://readme-typing-svg.demolab.com?font=Sora&weight=700&size=26&duration=2600&pause=900&color=6ea8ff&center=true&vCenter=true&width=760&lines=Find+it.+Book+it.+Park+it.;Live+bays+across+Bengaluru;Pay+by+UPI.+Scan+QR.+Roll+in.;AI+picks+the+best+deck+for+you" alt="Find it. Book it. Park it."/>
</a>

<p>
  <b>Bayzo</b> is a smart parking reservation platform for Bengaluru — see live bays in the deck explorer
  on a real map, hold yours for 10 minutes, pay by UPI QR, and roll in with a QR gate pass.
  <br/><i>No circling. No double-booking. No paper tickets.</i>
</p>

<p>
  <a href="https://bayzo.vercel.app"><img src="https://img.shields.io/badge/%F0%9F%9A%80_Live_Demo-bayzo.vercel.app-173a6e?style=for-the-badge&logo=vercel&logoColor=111111" alt="Live demo"/></a>
  <a href="https://bayzo-api.onrender.com/swagger-ui.html"><img src="https://img.shields.io/badge/%F0%9F%93%96_API_Docs-Swagger-111111?style=for-the-badge&logo=swagger&logoColor=6ea8ff" alt="API docs"/></a>
  <a href="https://bayzo-api.onrender.com/api/health"><img src="https://img.shields.io/badge/%E2%9A%99%EF%B8%8F_API_Health-bayzo--api.onrender.com-2FD16B?style=for-the-badge&logo=render&logoColor=white" alt="API health"/></a>
  <a href="https://github.com/Arifcodes11/bayzo/stargazers"><img src="https://img.shields.io/github/stars/Arifcodes11/bayzo?style=for-the-badge&logo=github&color=6ea8ff&labelColor=111111" alt="GitHub stars"/></a>
</p>

<p>
  <img src="https://img.shields.io/badge/Java-8_%7C_11_%7C_17-ED8B00?style=flat-square&logo=openjdk&logoColor=white" alt="Java 8, 11 and 17"/>
  <img src="https://img.shields.io/badge/Spring_Boot-3.3-6DB33F?style=flat-square&logo=springboot&logoColor=white" alt="Spring Boot 3.3"/>
  <img src="https://img.shields.io/badge/React-TypeScript-61DAFB?style=flat-square&logo=react&logoColor=111111" alt="React and TypeScript"/>
  <img src="https://img.shields.io/badge/Apache_Kafka-Events-231F20?style=flat-square&logo=apachekafka&logoColor=white" alt="Apache Kafka"/>
  <img src="https://img.shields.io/badge/Redis-5--min_Holds-DC382D?style=flat-square&logo=redis&logoColor=white" alt="Redis holds"/>
  <img src="https://img.shields.io/badge/PostgreSQL-Neon-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL on Neon"/>
  <img src="https://img.shields.io/badge/Gemini_AI-3.5_Flash--Lite-8E75B2?style=flat-square&logo=googlegemini&logoColor=white" alt="Gemini AI"/>
  <img src="https://img.shields.io/badge/UPI-QR_Payments-097939?style=flat-square&logo=googlepay&logoColor=white" alt="UPI QR payments"/>
  <img src="https://img.shields.io/badge/PWA-Installable-5A0FC8?style=flat-square&logo=pwa&logoColor=white" alt="Installable PWA"/>
  <img src="https://img.shields.io/badge/Hosting-%240_Free_Tier-111111?style=flat-square&logo=render&logoColor=6ea8ff" alt="Zero-cost free-tier hosting"/>
  <img src="https://img.shields.io/badge/Status-Live-2FD16B?style=flat-square&logo=statuspage&logoColor=white" alt="Live status"/>
</p>

<p>
  <a href="#-features">Features</a> ·
  <a href="#-how-it-works">How it works</a> ·
  <a href="#%EF%B8%8F-architecture">Architecture</a> ·
  <a href="#-screenshots">Screenshots</a> ·
  <a href="#-demo-accounts">Demo accounts</a> ·
  <a href="#-run-locally">Run locally</a> ·
  <a href="#-roadmap">Roadmap</a>
</p>

</div>

> ⏳ **Free-tier note:** the backend sleeps after ~15 idle minutes, so the first request can take ~1 minute to wake it. The frontend shows a friendly “connecting to live availability” state meanwhile — then real bays, real prices.

---

## ✨ Features

| | Feature | What it does |
|---|---|---|
| 🗺️ | **Live bays, three ways** | Live deck explorer with a real OpenStreetMap, pulsing pins and a synced glass deck list, a 3D parking deck you can orbit and click to hold a bay, plus a 2D bay grid |
| ⏱️ | **5-minute holds** | Redis TTL hold with countdown, so nobody snatches your bay mid-booking (in-memory fallback if Redis sleeps) |
| 🔒 | **Double-booking guard** | Overlapping bookings for the same bay are rejected transactionally in PostgreSQL — two drivers never get one bay |
| 💸 | **UPI QR payments** | Pay to `bayzo@ybl`, confirm with your 12-digit UTR; a 10-minute payment window frees unpaid bays automatically |
| ↩️ | **Fair refunds** | 100% back ≥2h before start · 50% under 2h · 0% after start — computed by the Java 8 rules engine |
| 🎫 | **QR gate pass + scanner** | Ticket-style `BZ-XXXXXX` pass; gate staff scan to check in/out, with overstay fees after a 15-minute grace |
| 🤖 | **Gemini AI assistant** | Chat grounded in live availability, scored “AI picks”, and a 12-hour demand forecast with best-time & price hints |
| 🏢 | **Owner onboarding** | List your deck, admin approval, then a live owner dashboard — revenue, occupancy, bookings |
| 🔔 | **Notifications** | In-app bell + best-effort email on booking, payment, refund, check-in and reminders |
| 🔐 | **Auth & roles** | BCrypt + stateless JWT with `DRIVER` / `OWNER` / `ADMIN` role-based APIs |
| 📱 | **Installable PWA** | Offline app shell, Bayzo deep blue / black / silver design, light & dark themes |
| 🆓 | **$0 to run** | Every service on a free tier, no card anywhere — and bookings keep working if Redis or Kafka naps |

---

## 🚗 How it works

<div align="center">

**1 · Pick your bay** &nbsp;→&nbsp; **2 · Pay by UPI** &nbsp;→&nbsp; **3 · Scan QR at the gate**

</div>

1. **Pick your bay** — browse decks in MG Road, Koramangala, Indiranagar, Whitefield, HSR Layout and Electronic City. Tap a free bay in 3D or 2D; it’s held for you for 5 minutes.
2. **Pay by UPI** — scan the QR (or tap the UPI intent on mobile), pay, and confirm with the UTR. Your booking flips to confirmed with a `BZ-XXXXXX` QR pass.
3. **Scan QR at the gate** — staff scan your pass to check you in, and again on exit. Stay longer? Overstay is billed per started hour after a 15-minute grace.

<details>
<summary><b>💡 Why Bayzo? The engineering story</b></summary>

<br/>

Parking in Bengaluru is a **concurrency problem disguised as a map problem**: two drivers, one bay, same second.
Bayzo solves it the way production systems do — transactional booking with overlap checks in PostgreSQL,
short-lived Redis holds with TTL, UPI payment windows that free unpaid bays, JWT-secured role-based APIs,
and Kafka events for every booking and payment lifecycle change.

One deployable that fits free-tier hosting, with module boundaries that map cleanly to future
microservices. Redis and Kafka are both optional at runtime — Bayzo books correctly with either asleep.

</details>

---

## 🏗️ Architecture

```mermaid
flowchart TB
    subgraph FE["🌐 Frontend · Vercel"]
        UI["React + TypeScript PWA<br/>Sora / Manrope · light + dark"]
        CITY["Live deck explorer + 3D deck<br/>map pins · three.js, lazy-loaded"]
        MAP["Real map<br/>Leaflet + OpenStreetMap"]
        CHAT["AI chat · notifications<br/>installable PWA"]
    end

    subgraph BE["⚙️ Backend · Render · Docker · Maven multi-module"]
        APP["bayzo-app · Java 17<br/>Spring Boot 3.3 · REST · JWT security<br/>booking + payment engine"]
        RULES["bayzo-rules · Java 8<br/>pricing · refunds · demand scoring<br/>pure logic, no Spring"]
        NOTIFY["bayzo-notify · Java 11<br/>HttpClient · Resend email<br/>Gemini AI client"]
        APP --> RULES
        APP --> NOTIFY
    end

    subgraph DATA["🗄️ Data & events · all free tier"]
        PG[("PostgreSQL · Neon<br/>source of truth")]
        REDIS[("Redis · Upstash<br/>5-min holds + fallback")]
        KAFKA["Kafka · Aiven<br/>booking/payment events"]
    end

    GEMINI["🤖 Gemini 3.5 Flash-Lite"]
    UPI["💸 UPI · bayzo@ybl"]

    UI -->|"REST + JWT"| APP
    CITY --> UI
    MAP --> UI
    CHAT --> UI
    APP --> PG
    APP --> REDIS
    APP -.->|"off critical path"| KAFKA
    NOTIFY --> GEMINI
    APP --> UPI

    style FE fill:#070b14,stroke:#6ea8ff,color:#ffffff
    style BE fill:#0b1626,stroke:#6ea8ff,color:#ffffff
    style DATA fill:#0f1410,stroke:#2FD16B,color:#ffffff
    style APP fill:#173a6e,stroke:#6ea8ff,color:#ffffff
    style RULES fill:#10233f,stroke:#6ea8ff,color:#ffffff
    style NOTIFY fill:#10233f,stroke:#6ea8ff,color:#ffffff
```

<details>
<summary><b>🧩 Why three Java versions?</b></summary>

<br/>

| Module | Java | Role |
|---|---|---|
| `bayzo-rules` | **8** | Pure business logic — pricing, refund policy, demand scoring. No framework, fully unit-tested. |
| `bayzo-notify` | **11** | `java.net.http.HttpClient` integrations — Resend email and the Gemini AI client. |
| `bayzo-app` | **17** | Spring Boot 3.3 application — REST API, security, booking/payment engine, gate scanner. |

Bytecode targets 52 / 55 / 61 are verified in the build, so each module genuinely compiles
and runs at its own language level inside one deployable JAR.

</details>

---

## 📸 Screenshots

<div align="center">

<img src="docs/assets/hero.png" width="920" alt="Bayzo home — clean blue car hero, Find it. Book it. Park it."/>

<br/><br/>

<img src="docs/assets/explorer.png" width="49%" alt="Bayzo live deck explorer — real map with pulsing pins and glass deck list"/>
<img src="docs/assets/why.png" width="49%" alt="Why Bayzo — Live Bay Lock, your bay held only for you"/>

<br/><br/>

<img src="frontend/public/images/hero-bengaluru.jpg" width="920" alt="Bengaluru — Bayzo's home city"/>

<br/><br/>

<img src="frontend/public/images/deck-koramangala.jpg" width="49%" alt="Koramangala deck"/>
<img src="frontend/public/images/deck-mg-road.jpg" width="49%" alt="MG Road deck"/>

<img src="frontend/public/images/deck-indiranagar.jpg" width="49%" alt="Indiranagar deck"/>
<img src="frontend/public/images/deck-whitefield.jpg" width="49%" alt="Whitefield deck"/>

<img src="frontend/public/images/area-hsr-layout.jpg" width="49%" alt="HSR Layout"/>
<img src="frontend/public/images/deck-electronic-city.jpg" width="49%" alt="Electronic City deck"/>

<sub>Deck and area imagery: AI-generated + Pexels free-license photos — see <a href="frontend/public/images/CREDITS.md">image credits</a>.</sub>

</div>

---

## 🔑 Demo accounts

Try every role live at **[bayzo.vercel.app](https://bayzo.vercel.app)**:

| Role | Email | Password | What to try |
|---|---|---|---|
| 🚗 Driver | `demo@bayzo.app` | `Demo@123` | Hold a bay, book, pay by UPI QR, view your QR pass |
| 🏢 Owner | `owner@bayzo.app` | `Owner@123` | Owner dashboard, list a deck, gate scanner |
| 🛡️ Admin | `admin@bayzo.app` | `Admin@123` | Approve deck applications, payments, gate scan |

> The 6 Bengaluru decks are demo seed data — the booking, payment-window, QR and gate flows are fully real inside the app.

---

## 🧰 Tech stack

| Layer | Tech |
|---|---|
| ☕ Backend | Java **8 + 11 + 17** multi-module Maven, Spring Boot 3.3, Spring Security, Spring Data JPA |
| 🐘 Database | PostgreSQL (Neon) · H2 for zero-config local dev and tests |
| ⚡ Cache / holds | Redis (Upstash) with in-memory fallback |
| 📨 Events | Apache Kafka (Aiven), off the critical path |
| 🤖 AI | Google Gemini **3.5 Flash-Lite** + Java 8 scoring/forecast rules with graceful fallback |
| 💸 Payments | UPI QR intent (`bayzo@ybl`) + UTR confirmation |
| 🎨 Frontend | React, TypeScript, Vite, three.js, Leaflet + OpenStreetMap, hand-written CSS, PWA |
| ☁️ Hosting | Vercel (frontend) · Render Docker (backend) — **$0/month** |
| 🧪 Tests | JUnit 5, MockMvc — rules, API and end-to-end booking/payment/gate flows |

---

## 🔌 API highlights

| Area | Endpoints |
|---|---|
| 🔐 Auth | `POST /api/auth/signup` · `POST /api/auth/login` · `GET /api/auth/me` |
| 🅿️ Decks | `GET /api/lots` · `GET /api/lots/{id}` — live slot map |
| 🎟️ Booking | `POST /api/bookings/hold` · `POST /api/bookings` · `GET /api/bookings/my` · cancel / extend |
| 💸 Payments | `POST /api/payments/{bookingId}/confirm` (UTR) · `GET /api/admin/payments` |
| 🏢 Owner | `POST/GET /api/owner/decks` · `GET /api/owner/bookings` · admin approvals |
| 🚧 Gate | `POST /api/gate/scan` — QR payload → check-in/out + overstay |
| 🤖 AI | `POST /api/ai/chat` · `GET /api/ai/recommendations` · `GET /api/ai/demand/{lotId}` |
| 🔔 Notifications | `GET /api/notifications/my` · mark read / read-all |

📖 Full contract: **[Swagger UI](https://bayzo-api.onrender.com/swagger-ui.html)** · ❤️ Health: **[/api/health](https://bayzo-api.onrender.com/api/health)**

---

## 💻 Run locally

**Backend** — H2, zero config:

```bash
cd backend
mvn spring-boot:run -pl bayzo-app -am
# API on http://localhost:8080 — try /api/health and /swagger-ui.html
```

**Frontend:**

```bash
cd frontend
npm install
npm run dev
# http://localhost:5173 (set VITE_API_URL if the API is elsewhere)
```

**Tests:**

```bash
cd backend && mvn test
```

<details>
<summary><b>⚙️ Configuration — environment variables</b></summary>

<br/>

All optional locally; Bayzo falls back to demo behaviour when unset. **Never commit secrets.**

| Variable | Purpose |
|---|---|
| `DB_URL` / `DB_USERNAME` / `DB_PASSWORD` | Production PostgreSQL (Neon) |
| `JWT_SECRET` | Signing key for auth tokens |
| `CORS_ORIGINS` | Allowed frontend origins |
| `REDIS_URL` | Upstash Redis for 5-minute holds |
| `KAFKA_BOOTSTRAP_SERVERS` / `KAFKA_USERNAME` / `KAFKA_PASSWORD` / `KAFKA_CA_CERT` | Aiven Kafka events |
| `UPI_VPA` | UPI ID shown on payment QR (live: `bayzo@ybl`) |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | AI chat (live model: `gemini-3.5-flash-lite`) |
| `AI_PROVIDER` | AI provider switch |
| `RESEND_API_KEY` / `EMAIL_FROM` | Transactional email (log-only without a key) |
| `VITE_API_URL` | Frontend → API base URL |

</details>

---

## ☁️ Deployment — the $0 stack

| Piece | Service | Free tier |
|---|---|---|
| 🌐 Frontend | Vercel Hobby | `bayzo.vercel.app` |
| ⚙️ Backend | Render (Docker, Singapore) | `bayzo-api.onrender.com` |
| 🐘 Database | Neon PostgreSQL | 1 GB |
| ⚡ Redis | Upstash | 250 MB · 500K commands |
| 📨 Kafka | Aiven Free-0 | Booking/payment events |
| 🤖 AI | Google AI Studio | Gemini free tier |
| 🗺️ Maps | OpenStreetMap + Leaflet | No API key, ever |

No card added anywhere. If a service sleeps, Bayzo degrades gracefully instead of breaking.

---

## 🛣️ Roadmap

- [x] Live booking, UPI payments, QR gate pass & scanner
- [x] Owner onboarding with admin approvals
- [x] Gemini AI assistant, recommendations & demand forecast
- [x] 3D city, 3D deck, real street map, installable PWA
- [ ] Real deck partnerships across Bengaluru
- [ ] Verified payment gateway + automatic owner payouts
- [ ] Phone OTP login and monthly passes
- [ ] Own domain and public launch
- [ ] Split modules into microservices as traffic demands

---

## 🛠️ Development & Contributing

Bayzo follows a professional development workflow: protected `main`,
`feature/*` · `fix/*` · `docs/*` branches, Conventional Commits, reviewed
pull requests and CI on every change.

| Guide | What it covers |
|---|---|
| [docs/PRINCIPLES.md](docs/PRINCIPLES.md) | Development principles: SOLID, DRY, KISS, YAGNI, security, testing, a11y, performance |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Branching, commits, PR process, code review, style |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | Local setup, env vars, demo accounts, testing |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System design, modules, data flow |
| [docs/API.md](docs/API.md) | REST endpoints by area and role |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Free-tier topology, deploys, rollback |
| [CHANGELOG.md](CHANGELOG.md) | Release history (Keep a Changelog) |
| [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) · [SECURITY.md](SECURITY.md) · [SUPPORT.md](SUPPORT.md) | Community, security reporting, help |

---

## 🔐 Security

Bayzo is hardened end to end — see [SECURITY.md](SECURITY.md) for reporting
and [docs/PRINCIPLES.md](docs/PRINCIPLES.md) for the full model.

| Layer | Protection |
|---|---|
| **Auth** | BCrypt (cost 12) passwords, 8+ char letter+number policy, JWT (issuer/audience, ≤24h), failed-login lockout (5 tries → 15 min), per-IP rate limits on auth/gate/payment endpoints |
| **Authorization** | Role-based access (driver / owner / admin) + ownership checks on every booking, payment, notification and gate scan; admins can never self-register |
| **Booking integrity** | Pessimistic row locks serialise bay booking, payment confirmation and gate scans — no double-booking race, duplicate-UTR protection, idempotent payment confirm |
| **Gate QR** | Strict `code\|vehicle\|bay` payload validation, owner-only decks, check-in window (1h before start → end time) |
| **Transport & headers** | HTTPS everywhere, strict CSP, `X-Frame-Options: DENY`, `nosniff`, Referrer/Permissions policies, HSTS (frontend + API), CORS locked to Bayzo origins |
| **Input** | Bean Validation size/range/pattern limits on every request, parameterised JPA queries (no SQL injection), React escaping + CSP (no XSS sinks), AI chat rate-limited and length-capped |
| **Secrets** | Environment variables only — never in the repo; production fails fast without a strong JWT secret; Swagger/API docs disabled in production |

> Demo accounts above are public by design for portfolio review. Before real
> deck partnerships, demo seeding must be disabled and demo passwords rotated
> (tracked in [docs/PRINCIPLES.md](docs/PRINCIPLES.md)).

---

## 🤝 Contributors

<div align="center">

<a href="https://github.com/Arifcodes11"><img src="https://github.com/Arifcodes11.png" width="90" alt="Mohammed Arif"/></a>
&nbsp;&nbsp;&nbsp;
<a href="https://github.com/rehan474"><img src="https://github.com/rehan474.png" width="90" alt="Mohammad Rehan"/></a>

**[Mohammed Arif](https://github.com/Arifcodes11)** · Creator &nbsp;|&nbsp; **[Mohammad Rehan](https://github.com/rehan474)** · Collaborator

</div>

---

<div align="center">

<a href="https://github.com/Arifcodes11/bayzo">
  <img src="https://github-readme-stats.vercel.app/api/pin/?username=Arifcodes11&repo=bayzo&theme=dark&bg_color=070b14&title_color=6ea8ff&text_color=ffffff&icon_color=6ea8ff&border_color=6ea8ff&hide_border=false" alt="Bayzo repository card"/>
</a>

### ⭐ Enjoying Bayzo? Star the repo — it helps more drivers find a bay.

Built with ☕ Java and 🟡 by **[Mohammed Arif](https://github.com/Arifcodes11)** — Java Backend Developer, Bengaluru

<p>
  <a href="https://github.com/Arifcodes11"><img src="https://img.shields.io/badge/GitHub-Arifcodes11-111111?style=for-the-badge&logo=github&logoColor=6ea8ff" alt="GitHub"/></a>
  <a href="https://www.linkedin.com/in/mohammed-arif-codes11/"><img src="https://img.shields.io/badge/LinkedIn-Mohammed_Arif-0A66C2?style=for-the-badge&logo=linkedin&logoColor=white" alt="LinkedIn"/></a>
  <a href="https://bayzo.vercel.app"><img src="https://img.shields.io/badge/Try_Bayzo-Live-173a6e?style=for-the-badge&logo=vercel&logoColor=111111" alt="Try Bayzo live"/></a>
</p>

<sub>Bayzo · Park before you arrive. · Bengaluru, India</sub>

<img src="https://capsule-render.vercel.app/api?type=waving&height=110&color=0:6ea8ff,55:173a6e,100:070b14&section=footer&animation=fadeIn" width="100%" alt="Bayzo footer wave"/>

</div>
