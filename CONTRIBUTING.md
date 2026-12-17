# Contributing to Bayzo

Thanks for helping build Bayzo — smart parking for Bengaluru: *find it, book it, park it.*
This guide is the single source of truth for how we develop. It applies to everyone,
including the maintainers: **Mohammed Arif** ([@Arifcodes11](https://github.com/Arifcodes11), creator)
and **Mohammad Rehan** ([@rehan474](https://github.com/rehan474), collaborator).

By participating you agree to our [Code of Conduct](CODE_OF_CONDUCT.md).

> **Read first:** [docs/PRINCIPLES.md](docs/PRINCIPLES.md) — the engineering
> principles (SOLID, DRY, KISS, YAGNI, layered architecture, secure by design,
> testing pyramid, accessibility, performance and free-tier constraints) that
> every change is reviewed against.

---

## 1. Branching model

`main` is the production branch. It is **protected**: no direct pushes, no force-pushes,
and every change lands through a reviewed pull request with green CI.

| Branch prefix | Use for | Example |
|---|---|---|
| `feature/<short-name>` | New functionality | `feature/monthly-passes` |
| `fix/<short-name>` | Bug fixes | `fix/hold-expiry-race` |
| `docs/<short-name>` | Documentation only | `docs/api-examples` |
| `refactor/<short-name>` | No behaviour change | `refactor/booking-service` |
| `chore/<short-name>` | Tooling, deps, CI | `chore/bump-vite` |
| `hotfix/<short-name>` | Urgent production fix | `hotfix/gate-scan-500` |

Rules:

- Branch from the latest `main`; keep branches short-lived (days, not weeks).
- One logical change per branch / PR. Small PRs get reviewed fast.
- Rebase on `main` before requesting review if your branch is behind.
- Delete the branch after merge.
- Releases are tagged from `main` as `vMAJOR.MINOR.PATCH` (see [CHANGELOG.md](CHANGELOG.md)).

## 2. Commit messages — Conventional Commits

We follow [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <short summary in imperative mood>

<optional body: what changed and why>

<optional footer: Fixes #123>
```

Types: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `ci`, `perf`, `style`.
Scopes: `frontend`, `backend`, `rules`, `notify`, `api`, `db`, `docs`, `ci`.

Examples:

```
feat(backend): add overstay fee to gate checkout
fix(frontend): stop 3D float card clipping on mobile
docs: document UPI confirmation flow
```

## 3. Pull request process

1. Open an issue first for anything non-trivial, so we agree on the approach.
2. Create your branch (see above) and push it.
3. Open a PR against `main` and fill in the
   [pull request template](.github/pull_request_template.md) completely —
   what changed, why, how you tested it, screenshots for UI changes.
4. CI must pass: backend tests (JDK 17) and frontend build
   (see [`.github/workflows/ci.yml`](.github/workflows/ci.yml)).
5. **Code review:** at least one approval from a code owner
   ([`.github/CODEOWNERS`](.github/CODEOWNERS)) — Arif or Rehan.
   The author never approves their own PR. Reviewers check the change against
   [docs/PRINCIPLES.md](docs/PRINCIPLES.md). Address every review comment
   or explain why not; re-request review after changes.
6. Squash-merge with a Conventional Commit title. Update
   [CHANGELOG.md](CHANGELOG.md) under *Unreleased* in the same PR.
7. Merging to `main` deploys automatically (Vercel frontend, Render backend),
   so treat every merge as a production release.

## 4. Local setup

Prerequisites: JDK 17, Maven 3.9+, Node 20+, Docker (optional, for Postgres/Redis/Kafka).

```bash
git clone https://github.com/Arifcodes11/bayzo.git
cd bayzo

# Backend (Java 8 rules + Java 11 notify + Java 17 Spring Boot app)
cd backend && mvn test && mvn -pl bayzo-app spring-boot:run   # http://localhost:8080

# Frontend (React + TypeScript + Vite)
cd ../frontend && npm ci && npm run dev                       # http://localhost:5173
```

Or run everything with Docker Compose from the repo root: `docker compose up --build`.
Full details, environment variables and troubleshooting: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

> Never commit secrets. Copy `backend/.env.example` for local values and keep real
> keys only in the hosting dashboards. See [SECURITY.md](SECURITY.md).

## 5. Testing

- Backend: `cd backend && mvn test` — rules module (Java 8) and app tests must pass.
- Frontend: `cd frontend && npm run build` — TypeScript (`tsc -b`) + Vite build must pass.
- New logic needs tests: pricing/refund/demand rules in `bayzo-rules`,
  API behaviour in `bayzo-app`. Bug fixes should include a regression test.
- Manually verify the golden path before requesting review:
  search → hold a bay → book → UPI confirm → QR pass → gate scan.

## 6. Code style

- Formatting is governed by [`.editorconfig`](.editorconfig): UTF-8, LF, 2-space
  indent for TS/JSON/YAML/Markdown, 4-space for Java.
- Java: follow the existing package layout (`controller → service → repository`),
  keep `bayzo-rules` dependency-free pure Java 8, `bayzo-notify` Java 11,
  `bayzo-app` Java 17. No business logic in controllers.
- TypeScript/React: functional components + hooks, strict types (no `any` without
  a comment), keep views in `frontend/src/views/`, shared UI in `components/`.
- Names say what things do; comments explain *why*, not *what*.
- Keep the UI copy plain and friendly — a first-time driver should understand
  every screen without help.

## 7. Reporting bugs & requesting features

Use the issue templates: [bug report](.github/ISSUE_TEMPLATE/bug_report.yml) ·
[feature request](.github/ISSUE_TEMPLATE/feature_request.yml).
For security issues, do **not** open a public issue — see [SECURITY.md](SECURITY.md).
Questions: see [SUPPORT.md](SUPPORT.md).

---

Happy parking. 🟡
