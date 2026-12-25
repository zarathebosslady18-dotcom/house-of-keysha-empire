# House of Keysha — Server-Authoritative Booking & Availability Privacy Design

**Status:** Server Engine Implemented & Concurrency-Tested (`src/server/bookingStore.ts`, `POST /api/bookings`, `PATCH/DELETE /api/staff/bookings/:ref`) · Live Activation Blocked Only by Firebase Starter Tier IAM (`403 PERMISSION_DENIED`)  
**Authoritative Backend:** Firebase Firestore + Firebase Authentication (single backend, no competing database)  
**Live Firestore Rules Modified?** **NO** (Live `firestore.rules` was intentionally left untouched pending explicit approval and GCP/Firebase tier upgrade.)

---

## 1. Exact Vulnerability Statement (Direct Browser-to-Firestore Writes)

### Current Flow (Starter Tier Staging vs. Blaze Target)
1. **Blaze / IAM-Enabled Flow (Implemented & Auto-Active when IAM configured):**
   - `BookingModal.tsx` submits directly to `POST /api/bookings`.
   - Express runs `validateBookingPayload()` and `FirebaseAdminBookingStore.createBookingAtomic()` inside an ACID `db.runTransaction(...)` checking all `availability_slots/{date}_{hour}`, writing `/bookings/{ref}`, `/availability_slots/{date}_{hour}` (omitting `bookingRef` when `FIRESTORE_STAGED_RULES_ACTIVE=true`), and private `/booking_slot_locks/{date}_{hour}`.
   - Browser makes **zero direct Firestore writes**.
2. **Current Starter Tier Staging Fallback (`propane-virtue-cskhn`):**
   - `POST /api/bookings` honestly returns `503 SERVER_BOOKING_WRITES_UNAVAILABLE` because runtime IAM returns `403 PERMISSION_DENIED`.
   - `BookingModal.tsx` falls back cleanly to `POST /api/bookings/validate` (protected by `SlotReservationGuard` concurrency locking) followed by client Firestore `writeBatch`.

### Why Direct Browser Writes Remain a High-Severity Risk Until `docs/staged_firestore.rules` Is Deployed
Because Firestore Security Rules cannot run the TypeScript catalog pricing engine (`calculateQuote`) or enforce per-IP rate limits, a determined attacker on Starter Tier can **bypass Express completely** and call the Firestore REST/WebChannel API directly using the public Firebase web API key to:
1. **Tamper with booking prices:** Submit a booking with `packageName: "God Mode"`, `hours: 4`, `totalAed: 0` (live rules can only bound `totalAed >= 0 && totalAed <= 100000`, not verify catalog pricing).
2. **Flood `/bookings` and lock out `/availability_slots` (Calendar DoS):** Create hundreds of synthetic `HOK-*` bookings + `pending` slot locks across upcoming months, denying legitimate clients from booking.
3. **Read booking references from `/availability_slots`:** Live `firestore.rules` requires `bookingRef` on `availability_slots` so `existsAfter(/bookings/$(incoming().bookingRef))` can verify the atomic batch. Although the React client strips `bookingRef` and never renders it, anyone querying `availability_slots` directly can observe which `HOK-*` references occupy which hours (no client name/phone is exposed, only reference codes).

### Why Rate Limiting and Firebase App Check Do NOT Close This Vulnerability
- **Express rate limiting** only governs requests that pass through `/api/*`. An attacker writing directly to `firestore.googleapis.com` bypasses Express completely.
- **Firebase App Check** raises the cost of automated abuse by verifying app attestation, but it does **not** enforce server-authoritative pricing or prevent a modified client session / attested browser tab from submitting tampered `totalAed`, mismatched host/package data, or arbitrary slot locks.
- **Closing this vulnerability permanently requires activating `FirebaseAdminBookingStore` with `roles/datastore.user` AND deploying `docs/staged_firestore.rules` (`allow create: if false` on `/bookings` and `/availability_slots`).**

---

## 2. Empirical IAM Verification in the Current Staging Workspace

Live diagnostic probing against `propane-virtue-cskhn` (`ai-studio-e6b96d5f-1817-4837-bba5-4afbb72c773c`) verified:
- Public `availability_slots` query: `HTTP 200` (live connectivity confirmed).
- Public `/bookings` read: `HTTP 403` (PII strictly blocked).
- Runtime container Cloud Run default service account Firestore write/read probe: **`HTTP 403 PERMISSION_DENIED` ("Missing or insufficient permissions.")**.
- No `FIREBASE_SERVICE_ACCOUNT_JSON` or `GOOGLE_APPLICATION_CREDENTIALS` exists in environment.
- Granting `roles/datastore.user` or provisioning a Blaze service account requires owner action on a user-owned GCP/Firebase project.

**What IS implemented and verified (zero code changes needed at Blaze cutover):**
1. Real `FirebaseAdminBookingStore` (`src/server/bookingStore.ts`) using `firebase-admin/firestore` `db.runTransaction(...)` with private `/booking_slot_locks/{date}_{hour}` ownership tracking so cancellation and deletion release **only** owned slots.
2. `POST /api/bookings`, `GET /api/staff/me`, `PATCH /api/staff/bookings/:ref`, and `DELETE /api/staff/bookings/:ref` wired in `src/server/app.ts` and tested for 10-way simultaneous slot races, multi-hour overlap races, scoped cancellation, and full `401`/`403`/`staff`/`admin` RBAC in `tests/concurrency.test.ts`.
3. `SlotReservationGuard` in-flight concurrency lock on `POST /api/bookings/validate` (verified live on staging: `[200, 409]`).
4. `BookingModal.tsx` attempts `POST /api/bookings` first and falls back cleanly only on `503 SERVER_BOOKING_WRITES_UNAVAILABLE`.
5. `docs/staged_firestore.rules` audited via ESLint security rules with 0 errors (NOT deployed).

---

## 3. Target Server-Authoritative Architecture (Phase 3+ Migration Plan)

Two equivalent paths eliminate direct browser writes while keeping **Firebase Firestore + Firebase Authentication** as the single authoritative backend:

### Option A — Express on Cloud Run + `firebase-admin` (Recommended)
Reuses the existing `server.ts` / `src/server/app.ts` Express codebase with zero duplicate backend services.

1. **Provision user-owned Firebase/GCP projects** (separate `house-of-keysha-staging` and `house-of-keysha-prod` projects on Blaze plan).
2. **Deploy Express on Cloud Run** with a dedicated runtime service account granted least-privilege IAM role `roles/datastore.user` (no static JSON key files; uses Application Default Credentials via `initializeApp()`).
3. **Promote `POST /api/bookings/validate` to `POST /api/bookings`** using a Firestore `db.runTransaction(...)`:
   - Re-run all existing server validations (package, services, extras, host, duration, price, closing hours, consent).
   - Inside the transaction, read all required `availability_slots/{date}_{hr}` documents for `getRequiredHours(slotStartHour, hours)`.
   - If any slot exists (pending, confirmed, or blocked), abort transaction and return `409 Conflict`.
   - Generate server-side `HOK-XXXXXX` reference (retry if collision).
   - Atomically write:
     - `bookings/{ref}` with explicit top-level `host`, `recordType`, server-computed `totalAed`, `status: 'new'`, `depositPaid: false`, `staffNotes: ''`, and `FieldValue.serverTimestamp()`.
     - `availability_slots/{date}_{hr}` **WITHOUT `bookingRef`** (only `{ date, hour, state: 'pending', updatedAt }`) for non-flexible bookings, and optional private `slot_links/{date}_{hr}` (staff-only readable) if staff need slot-to-booking reverse lookup.
4. **Update client `BookingModal.tsx`** to call `POST /api/bookings` once and remove `createBookingInFirestore` from public client code.
5. **Deploy locked-down Firestore rules (`docs/staged_firestore.rules`)**:
   - `/bookings/{bookingRef}`: `allow create: if false;` (Admin SDK bypasses rules; all public writes must go through Express).
   - `/availability_slots/{slotId}`: `allow create: if isStaff();` (public clients are read-only; `bookingRef` field removed from public slot documents).

### Option B — Firebase Cloud Function v2 (`createBooking`)
If the frontend is hosted statically on Vercel or Firebase Hosting without a long-running Express server:
1. Deploy a Firebase Cloud Function v2 HTTPS endpoint (`createBooking`, `region: 'me-central1'` or `'europe-west1'`) running the exact same shared `src/shared/catalog.ts` validator and Firestore transaction.
2. Enforce Cloud Function rate limiting + optional App Check (`enforceAppCheck: true`) as defense-in-depth alongside server-authoritative pricing and transaction locks.
3. Deploy the same locked-down Firestore rules (`allow create: if false` on `/bookings`, staff-only writes on `/availability_slots`).

---

## 4. Availability Privacy Upgrade Summary

| Field in `availability_slots/{date}_{hour}` | Current Live Rules (Client Batch) | Phase 1 Hardening (Implemented) | Target Server-Authoritative Rules (`docs/staged_firestore.rules`) |
|---|---|---|---|
| `date`, `hour`, `state` | Publicly readable | Publicly readable | Publicly readable (coarse occupancy only) |
| `bookingRef` | Stored (required by `existsAfter` batch check) | Stripped in client `fetchMonthAvailabilityFirestore` projection | **Removed completely from public `availability_slots`** |
| Public `create` access | Allowed for `pending` + `existsAfter` | Unchanged (live rules untouched) | **Revoked (`allow create: if isStaff()`)** |

---

## 5. Pre-Deployment Checklist (Required External Permissions)
Before moving from Phase 1/2 to server-authoritative production:
1. User-owned GCP/Firebase project upgraded to Blaze tier (separate Staging and Production projects).
2. IAM service account with `roles/datastore.user` for Cloud Run / Cloud Functions.
3. Explicit user approval to deploy `docs/staged_firestore.rules` to staging first, run integration tests against staging, and then promote to production.
4. Set `VITE_FIRESTORE_HOST_FIELD_DEPLOYED=true` only after the target rules allowing top-level `host` and `recordType` are live.
