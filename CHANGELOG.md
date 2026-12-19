# Changelog

All notable changes to Bayzo are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Security

- Hardening pass: security headers + strict CSP (Vercel + API), auth
  rate limiting and failed-login lockout, stronger password policy,
  JWT issuer/audience claims, CORS locked to Bayzo origins, Swagger
  disabled in production, pessimistic row locks against double-booking
  / payment / gate races, stricter input validation everywhere, and
  the live link updated to https://bayzo.vercel.app.

### Added

- Professional development structure: contributing guide, code of conduct,
  security/support policies, issue & PR templates, CODEOWNERS, CI workflow
  (backend tests + frontend build), Dependabot, and `docs/`
  (architecture, development, deployment, API).

## [1.0.0] - 2026-12-17

First public release — Bayzo live at https://bayzo.vercel.app
(frontend) and https://bayzo-api.onrender.com (backend), entirely on free tiers.

### Added

- **Booking core:** live Bengaluru decks and bays, 5-minute Redis-backed holds,
  double-booking protection, `BZ-XXXXXX` booking codes, QR entry passes.
- **UPI payments:** QR payment to `bayzo@ybl`, 12-digit UTR confirmation,
  duplicate-UTR protection, refund policy (100% ≥ 2h before start, 50% < 2h).
- **Gate operations:** QR scan check-in/check-out with overstay fees
  (15-minute grace), owner onboarding with admin approval, notifications.
- **AI:** Gemini assistant chat grounded in live availability, AI deck
  recommendations, and per-deck demand forecast.
- **Maps:** interactive 3D city + 3D parking deck (three.js) and a real
  OpenStreetMap street map with live free-bay pins.
- **Backend:** multi-module Maven build — `bayzo-rules` (Java 8, pricing /
  refund / demand logic), `bayzo-notify` (Java 11, email + Gemini client),
  `bayzo-app` (Java 17, Spring Boot 3.3) with JWT auth, role-based access
  (driver / owner / admin), PostgreSQL, Redis and Kafka booking events.
- **Frontend:** React + TypeScript + Vite PWA, light/dark themes,
  Sora/Manrope typography, installable app shell.
- **Deployment:** Vercel (frontend), Render (backend), Neon Postgres,
  Upstash Redis, Aiven Kafka — $0/month, no card.
