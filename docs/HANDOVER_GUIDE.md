# House of Keysha — Complete Handover & Deployment Guide

This guide enables any engineer (including the future Manus integration team) to run, test, audit, stage, and deploy the **House of Keysha** platform independently outside Google AI Studio without touching production until explicitly authorized.

---

## 1. Repository & Module Structure

```text
house-of-keysha/
├── index.html                        # SPA entry point, viewport, OG/Twitter metadata, Google Fonts
├── metadata.json                     # App metadata & server-side Gemini capability declaration
├── package.json                      # Scripts: dev, start, build, lint, test
├── tsconfig.json                     # Strict TypeScript compiler configuration
├── vite.config.ts                    # Vite + React + Tailwind v4 configuration
├── eslint.config.js                  # ESLint security rules config for Firestore rules
├── firebase-blueprint.json           # Canonical Firestore entity & collection blueprint
├── firestore.rules                   # Live workspace Firestore security rules (DO NOT auto-deploy)
├── firebase-applet-config.json       # Workspace non-secret Firebase fallback config
├── .env.example                      # Complete documented environment template (no secrets)
├── server.ts                         # Production/dev Express + Vite middleware HTTP entrypoint (port 3000)
├── public/
│   └── favicon.ico                   # Brand favicon served at /favicon.ico
├── src/
│   ├── main.tsx                      # React root + ErrorBoundary wrapper
│   ├── index.css                     # Tailwind v4 theme tokens (Gold #e8b84b / Pink #f07eb0 / Obsidian #09090d)
│   ├── App.tsx                       # Public storefront + isolated /staff & #/staff route switcher
│   ├── shared/
│   │   └── catalog.ts                # Single source of truth: packages, services, extras, pricing, GST clock, host resolution, WhatsApp summaries & staff templates
│   ├── server/
│   │   ├── app.ts                    # Express API factory (/health, /api/bookings, /api/bookings/validate, /api/chat, /api/staff/*)
│   │   ├── bookingStore.ts           # Firebase Admin ACID transactional booking engine + SlotReservationGuard concurrency lock
│   │   ├── firebaseConfig.ts         # Env-first server Firebase loader + staging/production isolation guard
│   │   └── security.ts               # Security headers, X-App-Environment: staging, IP rate limiters, DailyQuotaGuard
│   ├── lib/
│   │   ├── api.ts                    # Typed frontend HTTP client for /api/* routes
│   │   ├── envConfig.ts              # Env-first client Firebase config & VITE_APP_ENV resolver
│   │   ├── firebase.ts               # Firebase Auth + Firestore SDK initialization
│   │   ├── firestoreBookings.ts      # Firestore reads/writes, slot ownership verification, staff RBAC check
│   │   └── media.ts                  # Hero image & linked gallery media catalog (Keysha / Becky / Duo)
│   ├── components/
│   │   ├── AgeGateModal.tsx          # Strict 18+ age verification modal
│   │   ├── Navbar.tsx                # Responsive header + mobile drawer (zero public /staff links)
│   │   ├── HeroSection.tsx           # Full-bleed Dubai penthouse hero + live open slots count
│   │   ├── GallerySection.tsx        # Filterable Keysha/Becky/Duo gallery + lightbox + direct service links
│   │   ├── BookingCalendar.tsx       # Live GST monthly calendar & slot selector (client + staff block modes)
│   │   ├── BookingModal.tsx          # Unified Reserve Session + General Enquiry modal + manual WhatsApp handoff
│   │   ├── ConciergeChat.tsx         # Multi-turn context-aware Gemini concierge drawer
│   │   ├── FaqSection.tsx            # FAQ accordion, legal policy links, and discreet 5-tap staff wordmark shortcut
│   │   ├── LegalPolicies.tsx         # Privacy, Terms, Deposit, Cancellation, Consent & Safety dialogs
│   │   ├── StaffPortal.tsx           # Protected /staff auth gate (401 sign-in, 403 restricted, Staging badge)
│   │   ├── StaffConsole.tsx          # Real-time bookings/enquiries inbox, calendar manager, AI composer, CSV/ZIP export, settings
│   │   └── ErrorBoundary.tsx         # Global React error boundary
│   └── assets/images/
│       └── hero_dubai_penthouse_1795733888125.jpg
├── tests/
│   ├── catalog.test.ts               # Unit tests: catalog, pricing, GST clock, host resolution, WhatsApp summaries & staff templates
│   ├── api.test.ts                   # Integration tests: /health, /api/bookings/validate, 409 conflicts, 401/403/200 auth, Gemini retry/quota/redaction
│   ├── concurrency.test.ts           # Priority 1 & 2 tests: 10-way slot race, multi-hour overlap, scoped cancellation, full 401/403/staff/admin RBAC matrix
│   ├── firestore-rules.test.ts       # Security rules contract & ESLint verification for firestore.rules & staged_firestore.rules
│   └── storefront-mobile.test.ts     # Automated storefront, 18+ gate, theme separation, mobile responsiveness & manual WhatsApp checks
└── docs/
    ├── HANDOVER_GUIDE.md             # This file
    ├── API_DOCUMENTATION.md          # Full Express API specification
    ├── DATABASE_SCHEMA.md            # Firestore schema, rules comparison & migration guide
    ├── ENVIRONMENT_CONFIGURATION.md  # Complete environment variable matrix
    ├── SERVER_AUTHORITATIVE_BOOKING_DESIGN.md # Blaze/Admin SDK transactional booking architecture
    ├── TEST_REPORT.md                # Final Acceptance test report & live staging integration probe results
    ├── HOUSE_OF_KEYSHA_DOSSIER.md    # Complete executive summary & Final Acceptance dossier
    └── staged_firestore.rules        # Target server-authoritative Firestore rules (NOT deployed)
```

---

## 2. Local Development & Verification Commands

### Prerequisites
- Node.js 22+ (with `npm`)
- A Firebase project (staging only for development) with Firestore and Google Auth enabled
- A Gemini API key stored strictly as a server-side secret (`GEMINI_API_KEY`)

### Setup & Run
```bash
npm install
cp .env.example .env
# Populate non-secret Firebase staging values in .env and set GEMINI_API_KEY in your secret manager
npm run dev          # Starts Express + Vite middleware on http://localhost:3000
```

### Build, Lint & Test
```bash
npm run lint         # TypeScript strict type-check (tsc --noEmit)
npm run build        # Production Vite client bundle -> dist/
npm test             # Runs all 5 automated test suites (41 tests across tests/*.test.ts)
npx eslint firestore.rules docs/staged_firestore.rules
```

---

## 3. Staging Configuration & Explicit Identification

Staging deployments MUST set:
```env
NODE_ENV=production
APP_ENV=staging
VITE_APP_ENV=staging
FIREBASE_STAGING_PROJECT_ID=<your-staging-firebase-project-id>
FIREBASE_PROJECT_ID=<your-staging-firebase-project-id>
VITE_FIREBASE_PROJECT_ID=<your-staging-firebase-project-id>
```

When `APP_ENV=staging` and `VITE_APP_ENV=staging`:
1. `GET /health` returns `"environment": "staging"`.
2. Express attaches `X-App-Environment: staging` to HTTP responses.
3. `/staff` displays an explicit **Staging Environment** badge in the sign-in card and staff header (never shown in production; zero clutter on the public storefront).
4. If `APP_ENV=production` is ever started while pointing at `FIREBASE_STAGING_PROJECT_ID`, `assertEnvironmentSeparation()` throws a fatal startup error to prevent cross-environment contamination.

---

## 4. Production Isolation Instructions (CRITICAL)

Before any future production cutover (strictly upon explicit owner approval):
1. **Create a dedicated Production Firebase Project** (Blaze plan) separate from the staging Firebase project (`propane-virtue-cskhn`).
2. **Never reuse staging credentials or database IDs in production.** Set `APP_ENV=production`, `VITE_APP_ENV=production`, and `FIREBASE_STAGING_PROJECT_ID=<staging-id>` so the runtime guard enforces isolation.
3. **Provision Server-Authoritative Booking Creation** per `docs/SERVER_AUTHORITATIVE_BOOKING_DESIGN.md` using a Cloud Run service account or Cloud Functions v2 with `firebase-admin` (IAM `roles/datastore.user`).
4. **Deploy `docs/staged_firestore.rules`** ONLY after server-authoritative booking creation is live and verified in staging — these rules set `allow create: if false` on `/bookings` for direct browser writes, require top-level `host` and `recordType`, and strip `bookingRef` from public `availability_slots`.
5. **Flip `VITE_FIRESTORE_HOST_FIELD_DEPLOYED=true`** once the 20-key staged schema is deployed.
6. **Configure Authorized OAuth Domains** in Firebase Authentication -> Settings -> Authorized domains for the production domain before accessing `/staff`.
7. **Store `GEMINI_API_KEY`** exclusively in Cloud Run Secret Manager / server environment variables — never prefix it with `VITE_` and never commit `.env`.

---

## 5. Deploying Outside Google AI Studio (Cloud Run / Node.js Host)

1. Build the static frontend:
   ```bash
   npm ci
   npm run build
   ```
2. Run the production Express server (serves `dist/` + `/api/*` + `/health` on `PORT` or `3000`):
   ```bash
   NODE_ENV=production APP_ENV=staging npm start
   ```
   *(Note: `package.json` defines `"start": "node server.ts"` for Node 22+ native TypeScript execution or `npx tsx server.ts` on older Node builds.)*
3. Configure health checks against `GET /health` expecting HTTP `200` and `{"status":"ok"}`.
4. Ensure reverse proxy sets `X-Forwarded-For` (`app.set('trust proxy', 1)` is already enabled for per-IP rate limiting and daily Gemini quota enforcement).

---

## 6. Known Limitations & External Prerequisites

1. **Direct Browser-to-Firestore Booking Writes (AI Studio Starter Tier IAM Constraint)**:
   - The server-authoritative ACID transactional engine (`src/server/bookingStore.ts` + `POST /api/bookings` + `PATCH/DELETE /api/staff/bookings/:ref`) is **fully implemented and verified**.
   - On the current Google-hosted AI Studio Firebase project (`propane-virtue-cskhn`), live IAM probing confirmed `HTTP 403 PERMISSION_DENIED` for the container's default Cloud Run service account on Firestore (`roles/datastore.user` is not granted, and no service account JSON key is present).
   - Therefore, on this Starter Tier staging workspace, `POST /api/bookings` honestly returns `503 SERVER_BOOKING_WRITES_UNAVAILABLE`, and `BookingModal.tsx` falls back to `POST /api/bookings/validate` (protected by `SlotReservationGuard` concurrency locking) + atomic client Firestore `writeBatch`.
   - **To activate full server-authoritative writes** on a user-owned Blaze Firebase project: attach a service account with `roles/datastore.user` (`FIREBASE_SERVICE_ACCOUNT_JSON`, `GOOGLE_APPLICATION_CREDENTIALS`, or `FIREBASE_ADMIN_USE_ADC=true`), deploy `docs/staged_firestore.rules`, and set `FIRESTORE_STAGED_RULES_ACTIVE=true`. Zero application code changes are required.
2. **In-Memory Rate Limiter & Quota Counter**:
   - `createRateLimiter` and `DailyQuotaGuard` in `src/server/security.ts` run in-process. For multi-instance Cloud Run autoscaling in production, swap the backing store to Redis / Upstash or Cloud Armor.
3. **WhatsApp Business Number**:
   - Configured in Firestore `settings/public` via `/staff` -> **WhatsApp & Access** (or `VITE_WHATSAPP_BUSINESS_NUMBER`). All WhatsApp messages are manual handoff only (`https://wa.me/...`); no automatic sending API is enabled.
4. **External Gallery Media**:
   - Editorial gallery images in `src/lib/media.ts` currently reference verified CDN URLs with graceful fallback states; migrating them to a dedicated Firebase Storage / R2 bucket is recommended before high-traffic production launch.
