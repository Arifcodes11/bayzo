# Bayzo API

Base URL (production): `https://bayzo-api.onrender.com`
Interactive docs: Swagger UI at `/swagger-ui.html` on the backend.

- JSON over HTTPS. Authenticated endpoints expect
  `Authorization: Bearer <JWT>` from `POST /api/auth/login`.
- Roles: `USER` (driver), `OWNER`, `ADMIN`. Errors return
  `{ "error", "message", "status", "timestamp" }`.

## Health

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/health` | — | Service status, version and app name |

## Auth — `/api/auth`

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/signup` | — | Create account (role `DRIVER` or `OWNER`) |
| POST | `/api/auth/login` | — | Log in, returns JWT |
| GET | `/api/auth/me` | Bearer | Current user profile |

## Lots — `/api/lots`

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/lots` | — | All decks with live free-bay counts, prices, ratings |
| GET | `/api/lots/{id}` | — | One deck with its bays (slots) and availability |

## Bookings — `/api/bookings`

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/bookings/hold` | Bearer | Hold a bay for 5 minutes while paying |
| POST | `/api/bookings` | Bearer | Create booking (starts `PENDING_PAYMENT`, returns UPI intent) |
| GET | `/api/bookings/my` | Bearer | My bookings |
| POST | `/api/bookings/{id}/cancel` | Bearer | Cancel (refund per policy: 100% ≥ 2h, 50% < 2h) |
| POST | `/api/bookings/{id}/extend` | Bearer | Extend an active booking |

Booking codes look like `BZ-XXXXXX` and are encoded in the QR entry pass.

## Payments — `/api/payments`

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/payments/{bookingId}/confirm` | Bearer | Confirm UPI payment with 12-digit UTR (idempotent; duplicate UTR rejected) |

## Gate — `/api/gate`

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/gate/scan` | Owner/Admin | Scan QR payload — toggles check-in → check-out, bills overstay after 15-min grace |

## Owner — `/api/owner`

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/owner/decks` | Owner | Apply to list a new deck |
| GET | `/api/owner/decks` | Owner | My approved decks |
| GET | `/api/owner/deck-applications` | Owner | My applications and their status |
| GET | `/api/owner/bookings` | Owner | Bookings across my decks |

## Notifications — `/api/notifications`

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/notifications/my` | Bearer | My notifications |
| GET | `/api/notifications/unread-count` | Bearer | Unread count (bell badge) |
| POST | `/api/notifications/{id}/read` | Bearer | Mark one as read |
| POST | `/api/notifications/read-all` | Bearer | Mark all as read |

## AI — `/api/ai`

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/ai/chat` | Optional | Gemini assistant grounded in live decks (`source: "gemini"` or `"fallback"`), rate-limited |
| GET | `/api/ai/recommendations` | — | Ranked deck picks with reasons |
| GET | `/api/ai/demand/{lotId}` | — | Hourly demand forecast, best/peak hour, price multiplier |

## Admin — `/api/admin` (Admin only)

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/admin/stats` | Platform statistics |
| GET | `/api/admin/bookings` | All bookings |
| POST | `/api/admin/bookings/{id}/checkin` | Manual check-in |
| POST | `/api/admin/bookings/{id}/checkout` | Manual check-out |
| GET | `/api/admin/payments` | All payments |
| GET | `/api/admin/deck-applications` | Pending owner applications |
| POST | `/api/admin/deck-applications/{id}/approve` | Approve — creates deck + bays live |
| POST | `/api/admin/deck-applications/{id}/reject` | Reject application |
| POST | `/api/admin/lots` | Create a deck directly |
| POST | `/api/admin/lots/{id}/slots` | Add bays to a deck |
