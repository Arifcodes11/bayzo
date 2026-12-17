# ParkPulse Frontend

Smart parking reservation for Bengaluru — live slot maps, 5-minute Redis holds,
QR parking passes. Built by Mohammed Arif (Java Backend Developer) as the
frontend for a Java 17 + Spring Boot backend.

Design: premium light, Apple/Airbnb grade — #FBFBFD background, ink #1D1D1F,
deep teal-emerald accent, Inter + JetBrains Mono, hand-written CSS design
system (no Tailwind, no UI kit, no animation library). Animated hero with a
floating app card and glass chips, Airbnb-style search pill, illustrated
per-area lot cards, scroll-reveal + count-up animations via
IntersectionObserver, marquee area strip, wallet-style QR passes, and
`prefers-reduced-motion` support throughout.

## Run locally

```bash
npm install
npm run dev        # http://localhost:5173
```

The API base URL comes from `VITE_API_URL` (see `.env.example`),
defaulting to `http://localhost:8080`:

```bash
cp .env.example .env   # then edit VITE_API_URL if needed
```

## Build

```bash
npm run build      # type-checks (tsc) then bundles to dist/
npm run preview    # serve the production build locally
```

## Deploy (Vercel)

- Root directory: `frontend/`
- Framework preset: Vite
- Environment variable: `VITE_API_URL=https://<your-render-backend>.onrender.com`

## Notes

- The free-tier Java backend sleeps when idle. On load the app pings
  `/api/health`, shows a "Waking up the Java server…" banner, retries every
  5 seconds, and renders preview parking decks until live data arrives.
- Auth token + user are stored in `localStorage`
  (`parkpulse_token`, `parkpulse_user`) and sent as `Authorization: Bearer`.
- Demo accounts (seeded by the backend): `demo@parkpulse.app / Demo@123`,
  `admin@parkpulse.app / Admin@123`.
