# Developing Bayzo

Read [CONTRIBUTING.md](../CONTRIBUTING.md) first for branching, commits and the
PR process. This page covers running the project locally.

## Prerequisites

| Tool | Version | Notes |
|---|---|---|
| JDK | 17 | Builds all modules (rules target Java 8, notify Java 11, app Java 17) |
| Maven | 3.9+ | Backend build & tests |
| Node.js | 20+ | Frontend (npm) |
| Docker | optional | Postgres/Redis/Kafka via `docker-compose.yml` |

## Option A — Docker Compose (everything)

From the repository root:

```bash
docker compose up --build
```

- Frontend: http://localhost:5173
- Backend: http://localhost:8080 (`GET /api/health`)
- Postgres, Redis and Kafka run as local containers with development-only
  credentials defined in `docker-compose.yml`. Never reuse them in production.

## Option B — run services directly

### Backend

```bash
cd backend
mvn test                                   # rules + app tests
mvn -pl bayzo-app spring-boot:run          # http://localhost:8080
```

Without `DB_URL` etc. set, check `backend/.env.example` for the variables the
app expects and provide a local PostgreSQL (or use the Compose database only:
`docker compose up postgres redis kafka`).

### Frontend

```bash
cd frontend
npm ci
npm run dev                                # http://localhost:5173
npm run build                              # tsc -b && vite build (CI gate)
```

The frontend reads the API base URL from `VITE_API_URL`
(defaults to the deployed API in production builds; set it to
`http://localhost:8080` for local backend work).

## Environment variables (names only)

Backend — set in your shell, an uncommitted `.env`, or the hosting dashboard.
**Never commit real values.**

| Variable | Purpose |
|---|---|
| `SPRING_PROFILES_ACTIVE` | `prod` in deployment |
| `JWT_SECRET` | Signs JWT access tokens |
| `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` | PostgreSQL connection |
| `REDIS_URL` | Redis for bay holds/cache (optional; in-memory fallback) |
| `KAFKA_BOOTSTRAP_SERVERS`, `KAFKA_USERNAME`, `KAFKA_PASSWORD`, `KAFKA_CA_CERT` | Kafka booking events (optional) |
| `CORS_ORIGINS` | Allowed frontend origins |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `AI_PROVIDER` | AI assistant (optional; rule-based fallback) |
| `UPI_VPA` | UPI ID shown in payment QR codes |
| `RESEND_API_KEY` | Transactional email (optional; log-only without it) |

Frontend: `VITE_API_URL` only.

## Demo accounts (seeded)

| Role | Email | Password |
|---|---|---|
| Driver | `demo@bayzo.app` | `Demo@123` |
| Owner | `owner@bayzo.app` | `Owner@123` |
| Admin | `admin@bayzo.app` | `Admin@123` |

## Testing checklist before a PR

1. `cd backend && mvn test` — green.
2. `cd frontend && npm run build` — green.
3. Golden path in the browser: search → hold a bay → book → pay (UPI/UTR) →
   QR pass → gate scan check-in/out, in both light and dark themes.
4. Update `CHANGELOG.md` (*Unreleased*) and docs if behaviour changed.

## Project layout

```
bayzo/
├── frontend/          React + TypeScript + Vite PWA
├── backend/
│   ├── bayzo-rules/   Java 8  — pricing, refunds, demand (pure logic)
│   ├── bayzo-notify/  Java 11 — email + Gemini HTTP clients
│   └── bayzo-app/     Java 17 — Spring Boot API
├── docs/              Architecture, development, deployment, API
└── .github/           CI, templates, CODEOWNERS, Dependabot
```
