# Bayzo Frontend

Bayzo — park before you arrive. Smart parking reservation for Bengaluru:
live bay maps, 5-minute holds, QR parking passes. Built by Mohammed Arif
(Java Backend Developer) as the frontend for a Java 17 + Spring Boot backend.

Design: the Bayzo brand system — Bay Yellow `#FFC700`, Asphalt `#111111`,
Concrete `#F4F3EE`, Free Bay green `#2FD16B`; Space Grotesk headlines,
Inter body, JetBrains Mono for booking codes. Hand-written CSS (no
Tailwind, no UI kit). Black nav/hero/features/footer in both themes,
yellow stats band and CTA, illustrated per-area SVG scenes, ticket-style
QR passes, scroll-reveal + count-up animations, and
`prefers-reduced-motion` support throughout. Light/dark toggle persists
in `localStorage` (`parkpulse_theme`, kept from before the rebrand) with a
no-flash inline script in `index.html`.

The hero city map and the lot-page deck view are 3D components in
`src/three/` (`CityMap3D`, `Deck3D`), loaded lazily with `React.lazy` so
three.js stays out of the initial bundle. Both sit behind an error
boundary: if the 3D chunk or WebGL is unavailable, the hero falls back to
an illustrated panel and the deck view switches to the 2D bay map
(free = white/green, held = yellow, booked = warm grey, your pick = black).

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
  `/api/health`, shows a "Waking up the Bayzo server…" banner, retries
  every 5 seconds, and renders preview parking decks until live data
  arrives.
- Auth token + user are stored in `localStorage`
  (`parkpulse_token`, `parkpulse_user` — keys kept from before the Bayzo
  rebrand so existing sessions survive) and sent as
  `Authorization: Bearer`.
- Demo accounts (seeded by the backend): `demo@parkpulse.app / Demo@123`
  (driver), `owner@bayzo.app / Owner@123` (deck owner),
  `admin@parkpulse.app / Admin@123` (admin console).
