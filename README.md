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
  <a href="#-demo-accounts">Demo accounts</a> ·
  <a href="#-run-locally">Run locally</a> ·
  <a href="#-roadmap">Roadmap</a>
</p>

</div>

> ⏳ **Free-tier note:** the backend sleeps after ~15 idle minutes, so the first request can take ~1 minute to wake it. The frontend shows a friendly “connecting to live availability” state meanwhile — then real bays, real prices.

---

## ✨ Features

- 🗺️ **Live bays, three ways** — OpenStreetMap deck explorer, orbitable 3D deck, 2D bay grid
- ⏱️ **5-minute holds** — Redis TTL hold (in-memory fallback) + transactional double-booking guard in PostgreSQL
- 💸 **UPI QR payments** — pay, confirm with UTR; unpaid bays auto-free after 10 minutes; fair tiered refunds
- 🎫 **QR gate pass + scanner** — `BZ-XXXXXX` pass, check-in/out, overstay fees after a 15-minute grace
- 🤖 **Gemini AI assistant** — chat grounded in live availability, scored picks, 12-hour demand forecast
- 🏢 **Owner onboarding** — list a deck, admin approval, live revenue/occupancy dashboard
- 🔐 **Auth & roles** — BCrypt + stateless JWT (`DRIVER` / `OWNER` / `ADMIN`), installable PWA, light & dark

## 🚗 How it works

**1 · Pick your bay** → **2 · Pay by UPI** → **3 · Scan QR at the gate**

Browse decks across Bengaluru (MG Road, Koramangala, Indiranagar, Whitefield, HSR Layout, Electronic City), tap a free bay — it's held 5 minutes — pay by UPI QR, confirm with the UTR, and roll in with your QR pass.

## 🏗️ Architecture

Maven multi-module, one deployable JAR: `bayzo-rules` (Java 8 — pricing/refunds/scoring, no Spring) · `bayzo-notify` (Java 11 — Resend email + Gemini client) · `bayzo-app` (Java 17 — Spring Boot 3.3 REST API, JWT security, booking/payment engine). React + TypeScript PWA on Vercel; backend on Render (Docker); Neon PostgreSQL, Upstash Redis, Aiven Kafka — **$0/month, no card anywhere**, and bookings keep working if Redis or Kafka naps. Full design: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## 🔑 Demo accounts

| Role | Email | Password |
|---|---|---|
| 🚗 Driver | `demo@bayzo.app` | `Demo@123` |
| 🏢 Owner | `owner@bayzo.app` | `Owner@123` |
| 🛡️ Admin | `admin@bayzo.app` | `Admin@123` |

> The 6 Bengaluru decks are demo seed data — booking, payment-window, QR and gate flows are fully real inside the app. Demo accounts are public by design for portfolio review.

## 💻 Run locally

```bash
cd backend && mvn spring-boot:run -pl bayzo-app -am   # API :8080, H2 zero-config
cd frontend && npm install && npm run dev             # app :5173
cd backend && mvn test                                # tests
```

Env vars (all optional locally, never commit secrets): `DB_URL`/`DB_USERNAME`/`DB_PASSWORD`, `JWT_SECRET`, `CORS_ORIGINS`, `REDIS_URL`, `KAFKA_*`, `UPI_VPA`, `GEMINI_API_KEY`, `RESEND_API_KEY`, `VITE_API_URL`. Details: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) · API: [Swagger UI](https://bayzo-api.onrender.com/swagger-ui.html).

## 🛣️ Roadmap

- [x] Live booking, UPI payments, QR gate pass & scanner, owner onboarding, Gemini AI, 3D deck + real map, PWA
- [ ] Real deck partnerships · verified payment gateway + owner payouts · phone OTP & monthly passes · own domain

**Docs:** [Principles](docs/PRINCIPLES.md) · [Architecture](docs/ARCHITECTURE.md) · [API](docs/API.md) · [Deployment](docs/DEPLOYMENT.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md)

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

Built with ☕ Java and 🟡 by **[Mohammed Arif](https://github.com/Arifcodes11)** — Software Engineer, Bengaluru

<p>
  <a href="https://github.com/Arifcodes11"><img src="https://img.shields.io/badge/GitHub-Arifcodes11-111111?style=for-the-badge&logo=github&logoColor=6ea8ff" alt="GitHub"/></a>
  <a href="https://www.linkedin.com/in/mohammed-arif-codes11/"><img src="https://img.shields.io/badge/LinkedIn-Mohammed_Arif-0A66C2?style=for-the-badge&logo=linkedin&logoColor=white" alt="LinkedIn"/></a>
  <a href="https://bayzo.vercel.app"><img src="https://img.shields.io/badge/Try_Bayzo-Live-173a6e?style=for-the-badge&logo=vercel&logoColor=111111" alt="Try Bayzo live"/></a>
</p>

<sub>Bayzo · Park before you arrive. · Bengaluru, India</sub>

<img src="https://capsule-render.vercel.app/api?type=waving&height=110&color=0:6ea8ff,55:173a6e,100:070b14&section=footer&animation=fadeIn" width="100%" alt="Bayzo footer wave"/>

</div>
