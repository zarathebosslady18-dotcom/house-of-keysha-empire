# House of Keysha — Express API Documentation

Base URL (local/staging): `http://localhost:3000` (or deployed Cloud Run origin).
All API and `/health` responses include hardened headers:
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()`
- `X-Permitted-Cross-Domain-Policies: none`
- `Cross-Origin-Opener-Policy: same-origin-allow-popups`
- `Cache-Control: no-store, no-cache, must-revalidate, private`
- `X-App-Environment: staging` (present ONLY when `APP_ENV=staging`)
- `Strict-Transport-Security: max-age=31536000; includeSubDomains` (present ONLY when `APP_ENV=production`)
- `X-Powered-By` is disabled.

---

## 1. `GET /health`
Health probe and runtime capability report.
- **Auth**: Public
- **Rate Limit**: `120` requests / `60s` per IP (`RATE_LIMIT_HEALTH_MAX`)
- **Response `200 OK`**:
```json
{
  "status": "ok",
  "service": "house-of-keysha",
  "environment": "staging",
  "timestamp": "2026-06-10T10:00:00.000Z",
  "uptimeSeconds": 120,
  "capabilities": {
    "firebaseConfigured": true,
    "firebaseConfigSource": "env",
    "geminiConfigured": true,
    "serverAuthoritativeBookingWrites": false
  }
}
```

---

## 2. `POST /api/bookings` (Server-Authoritative Transactional Creation)
Authoritative server-side booking and general enquiry creation backed by `FirebaseAdminBookingStore` (`db.runTransaction(...)` ACID transaction in `src/server/bookingStore.ts`).

- **Auth**: Public
- **Rate Limit**: `15` requests / `10 min` per IP (`RATE_LIMIT_BOOKING_MAX`)
- **Transactional Guarantees**:
  - Validates the full payload server-side (fixed catalog pricing, host/package match, 18+ consent, Dubai GST clock, duration bounds).
  - Inside a single ACID Firestore transaction, reads every required `availability_slots/{slotDate}_{hour}` document, throws `409 Conflict` if any hour is already reserved, and atomically writes `/bookings/{ref}`, `/availability_slots/{slotDate}_{hour}`, and server-only `/booking_slot_locks/{slotDate}_{hour}` ownership records.
  - Under simultaneous concurrent requests targeting overlapping hours, strictly **one** caller receives `201 Created` and all competing callers receive `409 Conflict`.
- **Activation Requirement**: Activates automatically when `FIREBASE_SERVICE_ACCOUNT_JSON`, `GOOGLE_APPLICATION_CREDENTIALS`, or `FIREBASE_ADMIN_USE_ADC=true` is configured with `roles/datastore.user` on a Blaze Firebase project.
- **Starter Tier Behavior**: On the AI Studio Starter Tier staging project (`propane-virtue-cskhn`), where runtime service-account IAM datastore access returns `403 PERMISSION_DENIED`, this endpoint honestly returns `503 Service Unavailable` with `{ "code": "SERVER_BOOKING_WRITES_UNAVAILABLE" }`. The client then falls back cleanly to `POST /api/bookings/validate` + atomic Firestore `writeBatch`.
- **Status Codes**: `201 Created` (`{ "created": true, "booking": {...}, "quote": {...} }`), `400 Bad Request`, `409 Conflict`, `429 Too Many Requests`, `503 Service Unavailable`.

---

## 3. `POST /api/bookings/validate`
Authoritative server-side validation for both **Session Bookings** (`recordType: "booking"`) and **Unified General Enquiries** (`recordType: "enquiry"`), protected by an in-flight `SlotReservationGuard` concurrency lock (`15s` TTL).

- **Auth**: Public
- **Rate Limit**: `15` requests / `10 min` per IP (`RATE_LIMIT_BOOKING_MAX`)
- **Request Body (Booking)**:
```json
{
  "recordType": "booking",
  "host": "keysha",
  "name": "Client Handle",
  "phone": "+971 50 123 4567",
  "note": "Optional limits or notes",
  "slotDate": "2026-06-15",
  "slotStartHour": 18,
  "hours": 1.5,
  "explicitPackageId": "doll",
  "selectedServiceIds": ["bond", "impact"],
  "selectedExtraIds": ["outfit"],
  "outcall": false,
  "expectedTotalAed": 2050,
  "consentAccepted": true
}
```
- **Request Body (General Enquiry)**:
```json
{
  "recordType": "enquiry",
  "host": "becky",
  "name": "Client Handle",
  "phone": "+971 50 123 4567",
  "note": "Minimum 10 characters describing preferred Dubai dates or questions.",
  "consentAccepted": true
}
```
- **Enforced Rules**:
  - `consentAccepted === true` (18+ & policies)
  - `name` 2–80 chars; `phone` 6–40 chars (7–16 digits); `note` <= 600 chars (>= 10 chars for enquiries)
  - `hours` in `[0.5..8]` in `0.5` steps
  - Strict allowlist validation of `explicitPackageId`, `selectedServiceIds`, `selectedExtraIds`
  - Host consistency check (`keysha` | `becky` | `duo` must match selected package/services/extras)
  - Dubai GST (`UTC+4`) date & hour check: rejects past dates, same-day elapsed hours, hours outside `12..23`, and windows extending past `24:00 GST`
  - Live Firestore `availability_slots` overlap check + in-flight `SlotReservationGuard` concurrency lock -> `409 Conflict` if any required hour is occupied or currently being reserved
  - Authoritative server-side pricing verification -> `400 Bad Request` if `expectedTotalAed` does not match fixed catalog pricing
- **Status Codes**: `200 OK` (returns `valid: true`, `sanitized`, `quote`), `400 Bad Request`, `409 Conflict`, `429 Too Many Requests`.

---

## 4. `POST /api/chat`
Context-aware multi-turn Gemini concierge assistant (`gemini-4-hydrogen`).

- **Auth**: Public
- **Rate Limit**: `20` requests / `15 min` per IP (`RATE_LIMIT_CHAT_MAX`) + `DailyQuotaGuard` (`300`/day global, `50`/day per IP)
- **Request Body**:
```json
{
  "message": "What is included in Royal Duo?",
  "history": [
    { "role": "user", "text": "Hello" },
    { "role": "model", "text": "Welcome to House of Keysha." }
  ],
  "context": {
    "activePackageName": "1-Hour Curated",
    "hours": 1,
    "services": ["Collar & leash"],
    "extras": [],
    "outcall": false,
    "totalAed": 1500,
    "currency": "AED",
    "selectedDate": "2026-06-15",
    "selectedHour": 18,
    "depositRequired": false,
    "openSlotsSummary": "Mon, Jun 15 open start times..."
  }
}
```
- **Input Limits**: `message` 1–1,200 chars; `history` capped to last 12 turns (1,000 chars each); combined thread <= 10,000 chars.
- **Resilience**: Automatic transient retry on `503`/`429`, strict redaction of any API key fragments in error responses.
- **Status Codes**: `200 OK` (`{ "reply": "..." }`), `400 Bad Request`, `429 Too Many Requests`, `502 Bad Gateway`, `503 Service Unavailable`.

---

## 5. `GET /api/staff/me`
Protected staff identity and RBAC permission introspection endpoint.

- **Auth**: `Authorization: Bearer <Firebase ID Token>` (verified email + bootstrap admin or Firestore `/staff/{uid}`)
- **Rate Limit**: `30` requests / `15 min` per IP (`RATE_LIMIT_STAFF_AI_MAX`)
- **Response `200 OK`**:
```json
{
  "uid": "...",
  "email": "zarathebosslady18@gmail.com",
  "role": "admin",
  "permissions": {
    "canManageBookings": true,
    "canManageCalendar": true,
    "canUseAiReply": true,
    "canManageStaffRoster": true,
    "canDownloadArchive": true
  }
}
```
- **Status Codes**: `200 OK`, `401 Unauthorized` (missing/invalid/unverified token), `403 Forbidden` (verified non-staff user).

---

## 6. `PATCH /api/staff/bookings/:ref` & `DELETE /api/staff/bookings/:ref`
Protected server-authoritative transactional booking status updates, cancellations, and deletions.

- **Auth**: `Authorization: Bearer <Firebase ID Token>` (verified staff or primary admin)
- **Rate Limit**: `30` requests / `15 min` per IP (`RATE_LIMIT_STAFF_AI_MAX`)
- **Transactional Slot Ownership Guarantees**:
  - `PATCH` validates `ref` (`^HOK-[A-Z0-9]{4,12}$`), `status` (`new | pending | confirmed | completed | cancelled`), `depositPaid` (boolean), and `staffNotes` (<= 1,200 chars).
  - Cancelling (`status: "cancelled"`) or `DELETE` inspects `/booking_slot_locks/{date}_{hour}` (and `availability_slots`) inside the transaction and releases **ONLY** slots owned by `:ref`.
  - Reactivating a cancelled booking checks every required hour inside the transaction and returns `409 Conflict` if another booking or staff block now owns any hour.
- **Status Codes**: `200 OK`, `400 Bad Request`, `401 Unauthorized`, `403 Forbidden`, `404 Not Found`, `409 Conflict`, `503 Service Unavailable` (`SERVER_BOOKING_WRITES_UNAVAILABLE` when Firebase Admin IAM is absent).

---

## 7. `POST /api/staff/ai-reply`
Protected Gemini WhatsApp reply drafter for authorized staff.

- **Auth**: `Authorization: Bearer <Firebase ID Token>` (must have verified email AND be bootstrap admin or present in Firestore `/staff/{uid}`)
- **Rate Limit**: `30` requests / `15 min` per IP (`RATE_LIMIT_STAFF_AI_MAX`)
- **Request Body**:
```json
{
  "intent": "confirm and deposit",
  "booking": {
    "ref": "HOK-AB12CD",
    "recordType": "booking",
    "host": "duo",
    "name": "Client Handle",
    "packageName": "Royal Duo: Keysha & Becky",
    "hours": 1.5,
    "slotDate": "2026-06-15",
    "slotStartHour": 19,
    "outcall": false,
    "totalAed": 2700,
    "extras": [],
    "note": ""
  }
}
```
- **Enquiry Handling**: When `booking.recordType === "enquiry"`, switches to an enquiry-specific prompt that omits booking totals, durations, and deposit language.
- **Status Codes**: `200 OK` (`{ "reply": "..." }`), `400 Bad Request`, `401 Unauthorized`, `403 Forbidden`, `429 Too Many Requests`, `502 Bad Gateway`, `503 Service Unavailable`.

---

## 8. `GET /api/staff/export-archive`
Primary-admin-only download of the secret-free handover ZIP package (`exports/house-of-keysha-handover-export.zip`).

- **Auth**: `Authorization: Bearer <Firebase ID Token>` (verified email matching `STAFF_BOOTSTRAP_ADMIN_EMAIL`)
- **Rate Limit**: `30` requests / `15 min` per IP
- **Status Codes**: `200 OK` (`application/zip`), `401 Unauthorized`, `403 Forbidden` (blocked for non-staff AND non-admin staff), `404 Not Found`.
