# House of Keysha — Final Acceptance Test & Verification Report

- **Environment Verified**: Staging Workspace (`APP_ENV=staging`, `VITE_APP_ENV=staging`)
- **Staging Firebase Project**: `propane-virtue-cskhn` / Database: `ai-studio-e6b96d5f-1817-4837-bba5-4afbb72c773c`
- **Data Policy**: Synthetic data only — zero real customers, zero production writes, zero production deployments.

---

## 1. Automated Verification Summary

| Check | Command | Result | Details |
| :--- | :--- | :--- | :--- |
| TypeScript Strict Check | `npm run lint` (`tsc --noEmit`) | **PASS (exit 0)** | 0 type errors across frontend, shared catalog, server, and tests |
| Automated Test Suite | `npm test` (`tsx --test tests/*.test.ts`) | **PASS (41 / 41)** | 14 suites, 41 tests passed, 0 failed, 0 skipped |
| Firestore Rules ESLint | `npx eslint firestore.rules docs/staged_firestore.rules` | **PASS (exit 0)** | Verified via `@firebase/eslint-plugin-security-rules` |
| Production Client Build | `npm run build` (`vite build`) | **PASS (exit 0)** | Built `dist/` cleanly in ~1.25s; zero secret strings found in bundle |

---

## 2. Test Suite Breakdown (`41 / 41 Passing`)

1. **`tests/catalog.test.ts` (12 tests — PASS)**
   - Shared catalog invariants (unique IDs, valid hosts, positive prices)
   - Authoritative fixed pricing for Keysha, Becky, and Royal Duo packages
   - Extended/shortened package hour scaling, outcall fee (+200 AED), valid add-ons, deposit threshold (`> 1 hr` = 500 AED)
   - Explicit host resolution (`keysha` / `becky` / `duo`) and `storedPackageId` round-trip encoding
   - Overlap prevention (`getRequiredHours`, `checkSlotFit`)
   - WhatsApp booking & enquiry summary/URL generation and host-aware staff reply templates
   - Dubai GST (`UTC+4`) clock computation including midnight rollover
2. **`tests/api.test.ts` (13 tests — PASS)**
   - `GET /health` `200 OK`, security headers, `X-App-Environment: staging`, `X-Powered-By` disabled
   - Staging vs. production Firebase project isolation guard (`assertEnvironmentSeparation`)
   - `POST /api/bookings/validate`: authoritative pricing, invalid package/service/extra rejection (`400`), tampered price rejection (`400`), duration/closing-hour/past-date/elapsed-GST rejection (`400`), host/package mismatch rejection (`400`), occupied-slot `409 Conflict`, unified general enquiry validation, rate limiting (`429` + `Retry-After`)
   - `POST /api/staff/ai-reply`: `401` (missing/bad/unverified token), `403` (verified non-staff), `200` (authorized staff), enquiry-safe prompt formatting
   - `POST /api/chat`: `503` unconfigured, `400` empty/oversized/huge history, transient `503` retry recovery, API key redaction (`[redacted]`), daily per-IP quota cap (`429`)
3. **`tests/concurrency.test.ts` (7 tests — PASS)**
   - **10-way simultaneous booking race** (`Promise.all` to `POST /api/bookings` on same slot): strictly **1 `201 Created`**, **9 `409 Conflict`**, 1 booking, 1 owned slot lock
   - **Overlapping multi-hour concurrent race** (`15:00` x 2h vs `16:00` x 1h): strictly `[201, 409]`, zero orphan/partial slot locks
   - **Tamper/restriction bypass prevention**: tampered total, invalid package, past date, elapsed Dubai GST hour, missing 18+ consent, and host mismatch all rejected `400` with 0 writes
   - **Scoped cancellation & owned-slot protection**: cancelling Booking A (`15:00–17:00`) releases ONLY `[15, 16]` while leaving Booking B (`17:00`) intact; Customer C re-books `[15, 16]`; reactivating Booking A returns `409 Conflict`; deleting Booking A leaves C's `[15, 16]` and B's `[17]` completely untouched
   - **Starter Tier `/api/bookings/validate` 5-way race (`SlotReservationGuard`)**: strictly **1 `200 OK`**, **4 `409 Conflict`**, unlocks after TTL expiry
   - **Honest Starter Tier fallback**: `POST /api/bookings`, `PATCH /api/staff/bookings/:ref`, and `DELETE /api/staff/bookings/:ref` return `503 SERVER_BOOKING_WRITES_UNAVAILABLE` when Admin IAM is absent
   - **Full Staff RBAC Matrix (`401` / `403` / `staff` / `admin`)** across all 5 protected routes (`GET /api/staff/me`, `PATCH /api/staff/bookings/:ref`, `DELETE /api/staff/bookings/:ref`, `POST /api/staff/ai-reply`, `GET /api/staff/export-archive`) plus input validation (`400` / `404`)
4. **`tests/firestore-rules.test.ts` (4 tests — PASS)**
   - Global default-deny & verified staff RBAC in `firestore.rules` and `docs/staged_firestore.rules`
   - Client PII strict isolation on `/bookings` (public `read`, `list`, `update`, `delete` denied)
   - Bounded public `availability_slots` queries (`limit <= 31`), protected `settings/public`, bootstrap-admin-only `/staff` writes
   - Schema alignment with `firebase-blueprint.json` + ESLint security-rules lint pass
5. **`tests/storefront-mobile.test.ts` (5 tests — PASS)**
   - 18+ age verification modal, brand metadata, viewport meta tag
   - Keysha Gold (`#e8b84b`), Becky Pink (`#f07eb0`), and Royal Duo theme separation
   - Mobile-responsive layout, touch targets, zero public `/staff` links in storefront
   - Manual WhatsApp handoff only (`https://wa.me/...`), zero `window.alert`/`window.open`, clean image assets

---

## 3. Live Staging Integration Verification (`http://127.0.0.1:3000`)

Executed directly against the running staging Express server and live staging Firestore project (`propane-virtue-cskhn`):

| Probe | Target | Observed Result | Status |
| :--- | :--- | :--- | :--- |
| Health & Staging Headers | `GET /health` | `200 OK`, `environment: "staging"`, `X-App-Environment: staging`, `X-Content-Type-Options: nosniff`, `X-Powered-By: null`, `firebaseConfigured: true`, `geminiConfigured: true`, `serverAuthoritativeBookingWrites: false` | **PASS** |
| Storefront Root HTML | `GET /` | `200 OK`, brand title & mobile viewport meta present | **PASS** |
| Server ACID Create (Starter Tier) | `POST /api/bookings` | `503` `{ "code": "SERVER_BOOKING_WRITES_UNAVAILABLE" }` (honest IAM capability reporting) | **PASS** |
| Live Validation Race (2 concurrent) | `POST /api/bookings/validate` | `[200, 409]` (in-flight `SlotReservationGuard` blocked duplicate race live) | **PASS** |
| Tampered Price Rejection | `POST /api/bookings/validate` (`expectedTotalAed: 1`) | `400` `{ "expectedTotalAed": 1500 }` | **PASS** |
| Protected Staff Routes (Unauth / Bad Token) | `GET /api/staff/me`, `PATCH/DELETE /api/staff/bookings/:ref`, `POST /api/staff/ai-reply`, `GET /api/staff/export-archive` | All returned `401 Unauthorized` | **PASS** |
| Live Gemini Concierge | `POST /api/chat` | `200 OK`, accurate fixed-rate reply (`1500 AED`, no deposit for 1 hr), zero leaked keys | **PASS** |
| Live Staging Firestore Rules | `availability_slots` query | `200 OK` (public calendar readable) | **PASS** |
| Live Staging Firestore Rules | Public `/bookings`, `/staff`, `/booking_slot_locks` read | `403 Forbidden` (all private collections strictly isolated) | **PASS** |
| Runtime Service Account IAM Probe | GCE Default SA -> Firestore `/bookings` | `403 PERMISSION_DENIED` ("Missing or insufficient permissions.") | **DOCUMENTED EXTERNAL BLOCKER** |

---

## 4. Explicit External Dependency & Non-Tested Boundaries

1. **Blocked by External Infrastructure Dependency (Blaze Plan & GCP IAM)**:
   - Live activation of `FirebaseAdminBookingStore` (`POST /api/bookings`, `PATCH/DELETE /api/staff/bookings/:ref`) and deployment of `docs/staged_firestore.rules` (`allow create: if false` on `/bookings` for direct browser writes) require a user-owned Firebase Blaze project where the backend service account holds `roles/datastore.user` (`FIREBASE_SERVICE_ACCOUNT_JSON`, `GOOGLE_APPLICATION_CREDENTIALS`, or `FIREBASE_ADMIN_USE_ADC=true`).
   - All server code, ACID transaction logic, ownership-scoped cancellation, and concurrency tests are already implemented and passing.
2. **Not Tested Against Live Google OAuth Tokens in CLI**:
   - Automated tests verify `401`, `403`, `staff`, and `admin` flows across all 5 staff endpoints with deterministic token/role fixtures, and live staging HTTP probes verified `401` on all 5 endpoints. Interactive Google OAuth popup sign-in for a real staff browser session (`zarathebosslady18@gmail.com`) requires browser login in `/staff` by the account owner.
