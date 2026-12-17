# Bayzo Development Principles

How we build Bayzo — the engineering principles every change is reviewed
against. This is the companion to [CONTRIBUTING.md](../CONTRIBUTING.md)
(workflow) and [ARCHITECTURE.md](ARCHITECTURE.md) (system design):
CONTRIBUTING says *how a change lands*, this document says *what good code
looks like here*.

Maintainers: **Mohammed Arif** ([@Arifcodes11](https://github.com/Arifcodes11))
and **Mohammad Rehan** ([@rehan474](https://github.com/rehan474)).
If a principle and a deadline conflict, we ship the smaller correct thing
and record the debt in the [audit roadmap](#audit--refactor-roadmap) —
we never silently break a principle.

---

## 1. SOLID

**What:** Single Responsibility, Open/Closed, Liskov Substitution,
Interface Segregation, Dependency Inversion.

**How Bayzo applies it**

- **S** — One service, one job: `HoldService` (5-minute bay holds),
  `PaymentService` (UPI confirm/refund), `GateService` (QR check-in/out),
  `NotificationService`, `AiService`. Controllers only translate HTTP ↔ DTOs.
- **O** — New pricing/refund behaviour goes into `bayzo-rules`
  (`PricingRules`, `RefundPolicy`, `DemandScore`) as new rule code, not
  edits scattered through services.
- **L** — Hold storage has Redis and in-memory implementations behind one
  contract; swapping them must not change booking behaviour.
- **I** — Small DTO records per use-case (`BookingDtos`, `PaymentDtos`,
  `OwnerDtos`…) instead of one giant shared DTO.
- **D** — Constructor injection everywhere in production code; services
  depend on repository interfaces and the dependency-free `bayzo-rules` /
  `bayzo-notify` modules, never on concrete infrastructure in domain logic.

**Do:** add a focused class when a service grows a second reason to change.
**Don't:** field injection (`@Autowired` on fields), god services, or
business logic in controllers.

## 2. DRY — Don't Repeat Yourself

**What:** Every piece of knowledge has one authoritative home.

**How Bayzo applies it**

- Money/date formatting lives once in `frontend/src/utils.ts`
  (`formatINR`, date helpers); refund tiers live once in
  `bayzo-rules/RefundPolicy` and are quoted by API, UI copy and FAQ.
- The frontend reads live lot data from one API source — hero stats, deck
  cards, map pins and 3D labels all derive from the same `totalFree`
  computation, so numbers can never disagree on screen.
- Error shape (`{error, message, status, timestamp}`) is produced by one
  `GlobalExceptionHandler` (and mirrored in `SecurityConfig.writeError`).

**Do:** extract the second copy; single-source any number shown twice.
**Don't:** copy-paste a validation rule, price formula or error format —
link to the one implementation.

## 3. KISS — Keep It Simple

**What:** The simplest design that correctly solves today's problem wins.

**How Bayzo applies it**

- A layered Spring Boot monolith, not microservices — one deployable,
  three Maven modules. We split only when traffic demands it (roadmap).
- UPI QR + manual UTR confirmation instead of a payment-gateway
  integration we don't yet need; OpenStreetMap tiles instead of a keyed
  maps API.
- Hash-based routing and a single `styles.css` design system instead of
  router/CSS frameworks for a seven-view PWA.

**Do:** prefer boring, readable code a new contributor understands in one pass.
**Don't:** add a framework, queue or abstraction "for later".

## 4. YAGNI — You Aren't Gonna Need It

**What:** Build for the requirement in front of us, not imagined futures.

**How Bayzo applies it**

- No multi-city tenancy, monthly passes or OTP login until real deck
  partnerships exist — they sit in the README roadmap, not in half-built code.
- Email is log-only without `RESEND_API_KEY`; AI degrades to rule-based
  fallback without `GEMINI_API_KEY`. Optional features stay optional.

**Do:** delete dead code in the PR that obsoletes it.
**Don't:** leave speculative flags, unused endpoints or "just in case" tables.

## 5. Clean / Layered Architecture

**What:** Dependencies point inward; the domain doesn't know about HTTP,
databases or vendors.

**How Bayzo applies it**

```
controller → service → repository → domain      (bayzo-app, Java 17)
                   ↘ bayzo-rules  (Java 8, pure logic, zero dependencies)
                   ↘ bayzo-notify (Java 11, outbound HTTP: email, Gemini)
```

- `bayzo-rules` has **no Spring, no JPA, no I/O** — pricing, refunds and
  demand scoring are pure functions, unit-tested in milliseconds.
- Controllers accept/return DTOs; JPA entities never leak into API responses
  (the authenticated `User` principal is the one deliberate exception).
- The frontend talks only to the REST API via `frontend/src/api.ts`;
  views never call `fetch` directly.

**Do:** put a new rule in `bayzo-rules` first, then wire it in a service.
**Don't:** import a repository into a controller, or a vendor SDK into domain code.

## 6. Separation of Concerns

**What:** Each module/file owns one concern; cross-cutting concerns are
handled once, centrally.

**How Bayzo applies it**

- Cross-cutting: `GlobalExceptionHandler` (errors), `SecurityConfig` +
  JWT filter (auth), `ScheduledJobs` (expiry/reminders),
  `BookingEventPublisher` (Kafka), `SchemaMigration` (additive DDL fixes).
- Frontend: `views/` (screens), `components/` (shared UI), `three/`
  (3D scenes), `hooks.ts`/`utils.ts`/`data.ts` (logic, formatting, seed shape).
- Config is separated from code: `application.yml` + environment variables;
  secrets live only in hosting dashboards.

**Do:** handle a cross-cutting need in its one home.
**Don't:** sprinkle try/catch error formatting, auth checks or scheduling
through feature code.

## 7. DDD-lite — Model the Domain Honestly

**What:** Use the business's language and state machines; keep aggregates
small. Full DDD ceremony is overkill at our size — the vocabulary is not.

**How Bayzo applies it**

- Ubiquitous language everywhere: *deck, bay, hold, booking, QR pass,
  gate scan, overstay* — in code, API, UI copy and docs.
- Booking lifecycle is an explicit state machine enforced server-side:
  `PENDING_PAYMENT → CONFIRMED → CHECKED_IN → COMPLETED`, plus
  `CANCELLED / REFUNDED / EXPIRED`. Illegal transitions are rejected,
  never silently coerced.
- Invariants live with the data: a bay cannot be double-booked (Redis hold
  + overlap check), a UTR cannot confirm two payments (unique + idempotent
  confirm), an owner deck is invisible until admin approval.

**Do:** name things as drivers/owners name them; guard state transitions.
**Don't:** add generic `status` strings or let the frontend decide a booking's state.

## 8. Twelve-Factor App

**What:** Config in the environment, stateless processes, logs as streams,
dev/prod parity, disposability.

**How Bayzo applies it**

- All config via env vars (`DB_URL`, `JWT_SECRET`, `GEMINI_API_KEY`,
  `UPI_VPA`, `CORS_ORIGINS`…); see [DEVELOPMENT.md](DEVELOPMENT.md).
  Production has **no default JWT secret** — it fails fast if unset.
- Stateless API: JWT auth, holds in Redis, data in Postgres. Any instance
  can die and restart (Render free tier sleeps; the app wakes cleanly).
- Backing services are attached resources: Neon Postgres, Upstash Redis,
  Aiven Kafka — swappable by changing env vars, not code.
- Logs go to stdout via SLF4J; health is `GET /api/health` /
  Actuator health (details never exposed).

**Do:** add config as an env var with a safe local default or a fast failure.
**Don't:** commit secrets, write state to local disk, or bake URLs into code.

## 9. Secure by Design (OWASP)

**What:** Security is a design input, not a patch. We review against the
OWASP Top 10 on every feature.

**How Bayzo applies it**

- **Broken access control:** role checks per route (`ADMIN`, `OWNER`,
  driver) in `SecurityConfig`, plus ownership checks in services
  (you can only cancel/pay/scan *your* bookings and decks).
- **Injection:** JPA parameterised queries only; Bean Validation
  (`@Valid` + DTO constraints) on every request body.
- **Auth failures:** BCrypt password hashing, signed JWTs, generic
  "Invalid email or password" errors, AI chat rate-limited per client.
- **Sensitive data:** secrets only in env/dashboards; Gemini key sent in a
  header, never a URL; demo accounts are public *by design* and labelled
  as demo everywhere — real credentials never appear in code or chat.
- **Misconfiguration:** CORS restricted to known origins with explicit
  allowed headers (`Authorization`, `Content-Type`); Actuator exposes
  health only; H2 console disabled; CSRF disabled *because* the API is
  stateless-token based (documented decision, revisit if cookies arrive).
- **SSRF / outbound calls:** only fixed vendor endpoints (Gemini, Resend)
  with timeouts; user input never becomes a URL we fetch.

**Do:** validate input, check ownership, least-privilege every endpoint.
**Don't:** log tokens/UTRs/passwords, trust client-sent prices or roles,
or widen CORS to `*` to "fix" a bug.

## 10. API Design

**What:** Predictable REST, honest errors, no breaking changes without a plan.

**How Bayzo applies it**

- Resource nouns under `/api` (`/api/lots`, `/api/bookings`,
  `/api/payments`, `/api/gate`, `/api/owner`, `/api/ai`…), correct verbs
  and status codes (201 created, 401/403 auth, 404 missing, 409 conflict
  for double-booking/duplicate UTR).
- One error envelope everywhere; validation errors name the field.
- Idempotency where money moves: re-confirming a payment with the same
  UTR returns the same result instead of double-charging state.
- OpenAPI/Swagger (`/swagger-ui.html`) documents every endpoint;
  [API.md](API.md) is the human index.
- **Versioning:** we are pre-1.0-API; additive changes only. The first
  breaking change introduces `/api/v2` alongside v1 — never a silent break.

**Do:** design the error cases with the happy path; document in Swagger + API.md.
**Don't:** return entities, invent per-endpoint error shapes, or change a
field's meaning in place.

## 11. Testing Pyramid

**What:** Many fast unit tests, fewer integration tests, a thin layer of
end-to-end checks on the golden path.

**How Bayzo applies it**

- **Unit (base):** `bayzo-rules` tests for pricing, refund tiers and demand
  scoring — pure Java, no Spring, run in milliseconds.
- **Integration (middle):** `bayzo-app` API tests (`ParkPulseApiTest`,
  `BayzoPhase1Test`) boot the app on H2 and exercise auth, booking,
  payment, gate and owner flows over HTTP.
- **E2E (tip):** manual golden-path verification on the live site before
  release — search → hold → book → UPI confirm → QR pass → gate scan —
  plus health checks after every deploy.
- CI (`.github/workflows/ci.yml`) runs backend tests + frontend build on
  every PR; red CI never merges.

**Do:** test the rule at the lowest level that can catch the bug; add a
regression test with every bug fix.
**Don't:** mock everything and test nothing, or merge with skipped tests.

## 12. Code Review

**What:** Every change is read by a second pair of eyes before it ships.

**How Bayzo applies it**

- Protected `main`: PR + green CI + at least one code-owner approval
  (Arif or Rehan per [CODEOWNERS](../.github/CODEOWNERS)); authors never
  approve their own PR. See [CONTRIBUTING.md](../CONTRIBUTING.md).
- Reviewers check, in order: correctness/security → principles in this
  doc → tests → readability → UI copy/screenshots.
- Small PRs, one logical change; big refactors are split or discussed in
  an issue first.

**Do:** explain *why* in the PR; respond to every comment.
**Don't:** rubber-stamp, or sneak unrelated changes into a fix PR.

## 13. Conventional Commits & Trunk/PR Workflow

**What:** History that reads like a changelog; short-lived branches into a
always-releasable `main`.

**How Bayzo applies it**

- `feat|fix|docs|refactor|test|chore|ci|perf|style(scope): summary`
  (scopes: `frontend`, `backend`, `rules`, `notify`, `api`, `db`, `docs`, `ci`).
- Branches `feature/* fix/* docs/* refactor/* chore/* hotfix/*`, branched
  from latest `main`, squash-merged, deleted after merge.
- Merging `main` auto-deploys (Vercel + Render), so `main` is production:
  [CHANGELOG.md](../CHANGELOG.md) is updated in the same PR and releases
  are tagged `vMAJOR.MINOR.PATCH`.

**Do:** keep branches days old, not weeks; rebase before review.
**Don't:** force-push shared branches or commit directly to `main`.

## 14. Observability

**What:** If it breaks at 2 a.m., the logs and health checks tell us what,
where and for whom — without leaking secrets.

**How Bayzo applies it**

- Structured-ish SLF4J logging at decision points (hold placed/expired,
  payment confirmed, gate scan, Kafka publish, AI fallback) — INFO for
  lifecycle, WARN for degraded dependencies, ERROR with stack for faults.
- `GET /api/health` for uptime checks; Actuator health only, no details.
- Booking/payment lifecycle events on Kafka (`parkpulse.booking-events`)
  double as an audit trail; failures to publish never fail the booking.
- Graceful degradation is observable: Redis/Kafka/Gemini outages log a
  WARN and fall back (in-memory holds, rule-based AI) instead of 500s.

**Do:** log the decision and its ids (booking code, lot id), never secrets.
**Don't:** `System.out.println`, silent catch blocks, or log-and-rethrow everywhere.

## 15. Accessibility

**What:** A first-time driver — including one using a keyboard, screen
reader or small phone — can book a bay without help.

**How Bayzo applies it**

- Semantic HTML, labelled controls and `aria-*` attributes across views
  (search, FAQ accordion with `aria-expanded`, map regions, dialogs).
- Visible focus rings (gold halo), sufficient contrast in both themes
  (headline gold is darkened on light backgrounds), touch targets ≥ 44px,
  sticky mobile booking CTA.
- `prefers-reduced-motion` disables float/reveal/marquee animation;
  3D and maps always have a 2D/list fallback that can complete the task.
- Plain-language copy: "14 of 18 bays free · Plenty of room", not jargon.

**Do:** keyboard-test new UI; label every icon-only button.
**Don't:** convey state by colour alone (availability also has words/bars).

## 16. Performance Budgets

**What:** Fast on a mid-range Android phone on Bengaluru mobile data —
measured, not hoped.

**How Bayzo applies it**

- Budgets: initial JS stays lean by lazy-loading three.js (3D city/deck)
  and Leaflet (street map) as separate chunks; images are compressed
  WebP/JPG under ~350 KB; hero image is the only eager visual.
- Backend: Hikari pool capped for free-tier Postgres, Tomcat threads
  capped, JVM heap capped in Docker (`-Xmx320m`), `open-in-view: false`
  to avoid lazy-loading surprises, pagination/limits on list endpoints.
- Caching where it pays: lot reads and holds in Redis; static frontend on
  Vercel's CDN with a versioned service worker for the PWA shell.

**Do:** check bundle impact in the PR if you add a dependency.
**Don't:** import a heavy library for one helper, or N+1 query in a loop.

## 17. Free-Tier Constraints ($0 Stack)

**What:** Bayzo runs entirely on free tiers with no card attached. That is
a product constraint, and the architecture respects it.

**How Bayzo applies it**

- Vercel Hobby (frontend), Render Free (backend, sleeps when idle),
  Neon Postgres (1 GB), Upstash Redis, Aiven Kafka Free-0, Gemini free
  tier, OpenStreetMap tiles (no API key, ever).
- Design for sleep and limits: waking banner + skeleton stats instead of
  broken numbers, additive-only schema, small connection pools, optional
  dependencies with fallbacks, no background job that *must* run on time.
- Every new service must answer: *free tier? card required? what breaks
  when it sleeps or hits quota?* If it needs a card, it needs Arif's
  explicit decision first.

**Do:** degrade gracefully and say so in the UI ("Connecting to live availability…").
**Don't:** add a paid dependency, store unbounded data, or assume always-on compute.

---

## Audit & Refactor Roadmap

Quick audit against these principles (2026-12-17). Small safe fixes were
applied in the same change; bigger items are recorded here instead of
being rushed.

**Fixed in this change**

- `application.yml`: stale Gemini default model (`gemini-2.0-flash`, retired
  for new users) → `gemini-3.5-flash-lite`, matching production.
- `application.yml` (prod profile): JWT secret no longer falls back to the
  dev default — production fails fast if `JWT_SECRET` is unset (§8/§9).
- `SecurityConfig`: CORS allowed headers narrowed from `*` to
  `Authorization, Content-Type` (§9).
- `KafkaConfig`: clarified that the truststore password protects a
  throwaway file built from a public CA cert — it is not a secret (§9).

**Healthy, keep it that way**

- No field injection in production code; constructor injection throughout.
- No `any` / `console.log` in the frontend; no TODO/FIXME debt markers.
- Controllers never touch repositories; DTOs at every boundary.
- 21 backend tests (13 rules unit + 8 API integration), CI on every PR.
- Lazy 3D/map chunks; aria labelling present across all views.

**Roadmap (bigger refactors, in priority order)**

1. **Split `BookingService` (356 lines)** — hold/create/cancel/extend/
   check-in/out/expiry in one class strains §1-S. Extract
   `BookingLifecycleService` (check-in/out/extend) when gate features grow.
2. **Split `AiService` (334 lines)** — rate limiting, chat, recommendations
   and demand in one class; extract `AiRateLimiter` + `DemandService`.
3. **Frontend file size** — `styles.css` (~3.2k lines), `Deck3D.tsx` /
   `CityMap3D.tsx` (~1.2k each), `Home.tsx` (~900). Split CSS by section
   and extract 3D scene builders when next touched; don't churn for size alone.
4. **Demo credentials** — seeded demo users (`demo@bayzo.app` etc.) are
   intentional and public, but gate seeding behind a profile/flag before
   real deck partnerships so production can disable them (§9).
5. **API versioning** — introduce `/api/v2` at the first breaking change;
   until then additive-only (§10).
6. **Observability** — add request-id correlation and basic metrics
   (bookings/payments counters) beyond health + logs (§14).
7. **Test depth** — frontend unit tests for utils/hooks and a Playwright
   golden-path smoke test to thicken the pyramid's tip (§11).
8. **Internal naming** — backend package is still `com.parkpulse` (the
   project's original name); rename to `com.bayzo` in one mechanical PR
   when a quiet window allows. User-visible naming is already all Bayzo.

---

*Principles are living guidance: propose changes by PR against this file,
with the reasoning in the PR description. — Arif & Rehan*
