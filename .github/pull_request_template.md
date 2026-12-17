<!--
  Title must follow Conventional Commits, e.g.:
  feat(backend): add overstay fee to gate checkout
  See CONTRIBUTING.md
-->

## What does this PR do?

<!-- One or two sentences. Link the issue: Fixes #123 -->

## Why?

<!-- The problem this solves, or the user story behind it. -->

## Type of change

- [ ] `feat` — new functionality
- [ ] `fix` — bug fix
- [ ] `docs` — documentation only
- [ ] `refactor` — no behaviour change
- [ ] `test` / `chore` / `ci` / `perf`

## How was it tested?

- [ ] Backend: `cd backend && mvn test` passes
- [ ] Frontend: `cd frontend && npm run build` passes
- [ ] Manual golden path: search → hold → book → UPI confirm → QR pass → gate scan
- [ ] New/changed logic has tests

<!-- Describe any other manual testing, devices/browsers used, etc. -->

## Screenshots (UI changes)

<!-- Before / after, light + dark theme if relevant. Delete if not applicable. -->

## Checklist

- [ ] Branch is `feature/*`, `fix/*`, `docs/*`, … and rebased on latest `main`
- [ ] Commit messages follow Conventional Commits
- [ ] No secrets, keys or personal data committed
- [ ] `CHANGELOG.md` updated under *Unreleased*
- [ ] Docs updated if behaviour/API changed (`docs/`, README)
- [ ] Review requested from a code owner (@Arifcodes11 / @rehan474)
