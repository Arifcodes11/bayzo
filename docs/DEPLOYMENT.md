# Deploying Bayzo

Bayzo runs entirely on free tiers ($0/month, no card). Merging to `main`
deploys automatically; this page documents the topology so any maintainer can
rebuild it.

## Topology

| Piece | Service | Notes |
|---|---|---|
| Frontend | Vercel (Hobby) | https://bayzo-seven.vercel.app — auto-deploys from `main`, root `frontend/` |
| Backend | Render (Free, Docker, Singapore) | https://bayzo-api.onrender.com — service `bayzo-api`, root `backend/`, health check `/api/health` |
| Database | Neon Postgres (free) | Source of truth; schema evolves additively |
| Cache / holds | Upstash Redis (free) | 5-minute bay holds; app falls back to in-memory if unavailable |
| Events | Aiven Kafka (free) | Booking lifecycle events; publishing never blocks bookings |
| AI | Google Gemini (free key) | Model via `GEMINI_MODEL`; rule-based fallback if unavailable |
| Maps | OpenStreetMap tiles | No API key required |

## How a deploy happens

1. PR merged to `main` (CI green + code-owner approval — see
   [CONTRIBUTING.md](../CONTRIBUTING.md)).
2. Vercel builds the frontend (`npm run build`) and promotes it.
3. Render rebuilds the backend Docker image (all Maven modules) and rolls it
   out; the health check must pass before traffic switches.
4. Verify: `GET https://bayzo-api.onrender.com/api/health` returns
   `{"status":"UP",…,"app":"Bayzo"}`, then load the site and run the golden
   path (search → hold → book → UPI confirm → QR → gate scan).

## Configuration

All secrets live in the hosting dashboards (Render environment group,
Vercel project settings) — never in this repository. Variable names are
listed in [DEVELOPMENT.md](DEVELOPMENT.md#environment-variables-names-only).
`render.yaml` in the repo root describes the backend service shape for
reference; the live service is managed in the Render dashboard.

## Free-tier caveats (known, accepted)

- Render free instances sleep after ~15 idle minutes; the first request can
  take about a minute while the backend wakes. The frontend shows a
  "connecting to live availability" state instead of stale numbers.
- Aiven free Kafka may power off when idle; bookings still succeed.
- Vercel Hobby is for non-commercial use; revisit before monetising.

## Rollback

- Frontend: promote the previous deployment in the Vercel dashboard.
- Backend: roll back to the previous deploy in Render, or revert the merge
  commit on `main` through a PR. Database changes are additive, so rolling
  back code does not require a data migration.
