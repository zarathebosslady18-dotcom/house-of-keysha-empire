# House of Keysha — Firestore Database Schema & Security Rules Reference

Firebase Firestore is the **single authoritative database** for House of Keysha (no duplicate lead database, no competing catalog tables).

---

## 1. Collections Overview

| Collection | Document ID | Public Read | Public Write | Staff Read/Write | Purpose |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `/bookings/{bookingRef}` | `HOK-XXXXXX` | **Denied** | Live rules: create `new` only; Staged rules: **Denied** (`allow create: if false`) | Verified staff: get/list/update/delete | Private client bookings & unified general enquiries (PII isolated) |
| `/availability_slots/{slotId}` | `YYYY-MM-DD_HH` | `get` + `list` (`limit <= 400`) | Live rules: atomic `pending` create with booking; Staged rules: **Denied** | Verified staff: create/update/delete | PII-free hourly calendar occupancy locks (`12..23` GST) |
| `/settings/{settingId}` | `public` | `get` (`public` only); `list` denied | **Denied** | Verified staff: create/update; `delete` denied | Public WhatsApp Business number & brand display label |
| `/staff/{uid}` | Firebase Auth UID | Self `get` if verified; `list` denied | **Denied** | Staff: `get`/`list`; Bootstrap admin ONLY: `create`/`update`/`delete` | Role-based access control registry (`admin` / `staff`) |

---

## 2. Document Schemas

### `/bookings/{bookingRef}`
Live schema (18 required keys — matches `firestore.rules` and `firebase-blueprint.json`):
- `ref`: `string` (`^HOK-[A-Z0-9]{4,12}$`, equals document ID)
- `status`: `'new' | 'pending' | 'confirmed' | 'completed' | 'cancelled'`
- `depositPaid`: `boolean`
- `name`: `string` (1–80 chars)
- `phone`: `string` (6–40 chars)
- `slotDate`: `string` (`YYYY-MM-DD` or `'Flexible'`)
- `slotStartHour`: `int` (`12..23`, or `-1` when `'Flexible'`)
- `hours`: `number` (`0.5..8`)
- `packageId`: `string` (<= 40 chars — stores package ID, `custom:<host>`, or `enquiry:<host>` for backward-compatible host persistence)
- `packageName`: `string` (1–80 chars; `'General Enquiry'` for enquiries)
- `services`: `string[]` (max 20 items)
- `extras`: `string[]` (max 15 items)
- `outcall`: `boolean`
- `totalAed`: `int` (`0..100000`; `0` for enquiries)
- `note`: `string` (<= 600 chars)
- `staffNotes`: `string` (<= 1200 chars; must be `''` on creation)
- `createdAt`: `timestamp` (`request.time` on creation, immutable)
- `updatedAt`: `timestamp` (`request.time`)

Staged target schema (`docs/staged_firestore.rules` — 20 required keys, activated when `VITE_FIRESTORE_HOST_FIELD_DEPLOYED=true`):
- Adds top-level `host`: `'keysha' | 'becky' | 'duo'` (immutable on update)
- Adds top-level `recordType`: `'booking' | 'enquiry'` (immutable on update)

### `/availability_slots/{slotId}`
- `date`: `string` (`YYYY-MM-DD`)
- `hour`: `int` (`12..23`)
- `state`: `'pending' | 'confirmed' | 'blocked'`
- `bookingRef`: `string` (`''` or `^HOK-...` in live rules; **removed** in `docs/staged_firestore.rules` for stricter privacy)
- `updatedAt`: `timestamp`

### `/settings/public`
- `whatsappNumber`: `string` (`^[0-9]{7,20}$`)
- `businessLabel`: `string` (1–80 chars)
- `updatedAt`: `timestamp`

### `/staff/{uid}`
- `uid`: `string` (equals document ID)
- `email`: `string` (3–160 chars)
- `role`: `'admin' | 'staff'`
- `createdAt`: `timestamp` (immutable)

---

## 3. Slot Lock & Ownership Integrity

- When creating a dated booking, `createBookingInFirestore` atomically commits the booking doc + all required `availability_slots/{date}_{hour}` docs in a single Firestore `writeBatch`.
- When staff cancels or deletes a booking (`updateStaffBookingFirestore` / `deleteStaffBookingFirestore`), each hour slot is inspected first and **only deleted if `slot.bookingRef === booking.ref`**, preventing an older cancelled booking from accidentally wiping another client's active booking or a staff block.
- When staff reactivates a previously cancelled booking, each hour slot is verified to be unoccupied (or already owned by `booking.ref`) before re-locking; any conflict aborts cleanly with an explicit error message.
- General enquiries (`recordType: 'enquiry'`) never touch `availability_slots`.

---

## 4. Security Rules Comparison & Deployment Gate

| Control | Live Workspace (`firestore.rules`) | Staged Target (`docs/staged_firestore.rules`) |
| :--- | :--- | :--- |
| Global default-deny | Enforced | Enforced |
| `/bookings` public read/list/update/delete | Denied (`isStaff()` only) | Denied (`isStaff()` only) |
| `/bookings` direct browser `create` | Allowed (strict schema + `new` only) | **Denied (`allow create: if false`)** — requires Admin SDK / Cloud Function |
| `/bookings` top-level `host` & `recordType` | Encoded via `packageId` (`custom:<host>`, `enquiry:<host>`) | Top-level validated & immutable fields |
| `/availability_slots` `bookingRef` | Present (projected out in client code) | **Removed** from public collection |
| ESLint security rules check | **0 errors, 0 warnings** | **0 errors, 0 warnings** |

> **DO NOT deploy `docs/staged_firestore.rules` until server-authoritative booking creation is live on a Blaze Firebase project.**
