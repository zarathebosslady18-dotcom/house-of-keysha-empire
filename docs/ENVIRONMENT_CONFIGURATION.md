# House of Keysha — Phase 3 Environment Configuration Matrix

**Status:** Phase 3 Workspace Configuration Populated & Verified  
**Secrets Exposure:** Zero secrets written to versioned files or logs (`GEMINI_API_KEY` remains strictly in the AI Studio Secret Manager).  
**Live Firestore Rules Modified?** No.  
**Production Deployed?** No.

---

## 1. Complete Environment Variable Matrix

| Variable | Current Workspace Value | Source | Configured Now? | Manual Action Required? |
|---|---|---|---|---|
| `APP_ENV` | `development` | `.env` | Yes | Set `staging` / `production` on external hosts |
| `VITE_APP_ENV` | `development` | `.env` | Yes | Match `APP_ENV` on external hosts |
| `APP_URL` | `https://ais-dev-yf4whgua4fburnbtdb5kjv-932186941040.europe-west2.run.app` | AI Studio runtime env | Yes | Set to staging/production domain on external hosts |
| `NODE_ENV` | `development` | Platform runtime | Yes | Set `production` in production deployment |
| `PORT` | `3000` (dev server) / `8080` (container) | Platform runtime / `server.ts` | Yes | Managed by Cloud Run / host |
| `DISABLE_HMR` | *(unset; platform-managed)* | `vite.config.ts` | Optional | None |
| `GEMINI_API_KEY` | **[REDACTED — AI Studio Secret Manager]** | AI Studio Secret Manager (`process.env`) | **Yes** | Provision in GCP Secret Manager / host secret store for Staging & Production |
| `RATE_LIMIT_HEALTH_MAX` | `120` | `.env` | Yes | Optional traffic tuning |
| `RATE_LIMIT_BOOKING_MAX` | `15` | `.env` | Yes | Optional traffic tuning |
| `RATE_LIMIT_CHAT_MAX` | `20` | `.env` | Yes | Optional traffic tuning |
| `RATE_LIMIT_STAFF_AI_MAX` | `30` | `.env` | Yes | Optional traffic tuning |
| `GEMINI_GLOBAL_DAILY_CAP` | `300` | `.env` | Yes | Optional budget tuning |
| `GEMINI_IP_DAILY_CAP` | `50` | `.env` | Yes | Optional budget tuning |
| `VITE_FIREBASE_API_KEY` | Populated in gitignored `.env` *(public Firebase Web SDK key)* | `firebase-applet-config.json` (`apiKey`) | Yes (Dev/Preview) | **New Staging & Production Firebase projects required** |
| `VITE_FIREBASE_AUTH_DOMAIN` | `propane-virtue-cskhn.firebaseapp.com` | `firebase-applet-config.json` (`authDomain`) | Yes (Dev/Preview) | **New Staging & Production Firebase projects required** |
| `VITE_FIREBASE_PROJECT_ID` | `propane-virtue-cskhn` | `firebase-applet-config.json` (`projectId`) | Yes (Dev/Preview) | **New Staging & Production Firebase projects required** |
| `VITE_FIREBASE_STORAGE_BUCKET` | `propane-virtue-cskhn.firebasestorage.app` | `firebase-applet-config.json` (`storageBucket`) | Yes (Dev/Preview) | **New Staging & Production Firebase projects required** |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | `85334115202` | `firebase-applet-config.json` (`messagingSenderId`) | Yes (Dev/Preview) | **New Staging & Production Firebase projects required** |
| `VITE_FIREBASE_APP_ID` | `1:85334115202:web:9043f0e1255f4173c1459b` | `firebase-applet-config.json` (`appId`) | Yes (Dev/Preview) | **New Staging & Production Firebase projects required** |
| `VITE_FIREBASE_DATABASE_ID` | `ai-studio-e6b96d5f-1817-4837-bba5-4afbb72c773c` | `firebase-applet-config.json` (`firestoreDatabaseId`) | Yes (Dev/Preview) | **New Staging & Production Firebase projects required** (typically `(default)` or named DB) |
| `FIREBASE_WEB_API_KEY` | Populated in gitignored `.env` *(public Firebase Web SDK key)* | `firebase-applet-config.json` (`apiKey`) | Yes (Dev/Preview) | **New Staging & Production Firebase projects required** |
| `FIREBASE_PROJECT_ID` | `propane-virtue-cskhn` | `firebase-applet-config.json` (`projectId`) | Yes (Dev/Preview) | **New Staging & Production Firebase projects required** |
| `FIREBASE_DATABASE_ID` | `ai-studio-e6b96d5f-1817-4837-bba5-4afbb72c773c` | `firebase-applet-config.json` (`firestoreDatabaseId`) | Yes (Dev/Preview) | **New Staging & Production Firebase projects required** |
| `FIREBASE_STAGING_PROJECT_ID` | `propane-virtue-cskhn` | `firebase-applet-config.json` (active isolation guard) | Yes | Update to dedicated Staging Firebase project ID once provisioned |
| `STAFF_BOOTSTRAP_ADMIN_EMAIL` | `zarathebosslady18@gmail.com` | `src/shared/catalog.ts` & `firestore.rules` | Yes (Preserved) | Keep aligned with `firestore.rules` `isBootstrapAdmin()` |
| `VITE_FIRESTORE_HOST_FIELD_DEPLOYED` | `false` | `.env` | Yes | Flip to `true` ONLY after `docs/staged_firestore.rules` is explicitly approved & deployed |
| `VITE_WHATSAPP_BUSINESS_NUMBER` | *(blank — not yet provided)* | Owner-provided (`settings/public` in Firestore is `404 NOT_FOUND`) | **No** | **Owner action required**: set international digits (e.g., `9715...`) in env or `/staff -> WhatsApp & Access` |
| `GOOGLE_APPLICATION_CREDENTIALS` / Cloud Run ADC | *(blocked on AI Studio Starter Tier)* | User-owned Blaze GCP project IAM (`roles/datastore.user`) | **No** | **Owner action required** for Phase 4+ server-authoritative Firestore writes |

---

## 2. Classification of Remaining Manual Inputs

### A. Variables Requiring New Staging & Production Firebase Projects (User-Owned Blaze Tier)
- `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_DATABASE_ID`
- `FIREBASE_WEB_API_KEY`, `FIREBASE_PROJECT_ID`, `FIREBASE_DATABASE_ID`, `FIREBASE_STAGING_PROJECT_ID`

### B. Variables Requiring Owner-Provided Credentials / Business Information
- `VITE_WHATSAPP_BUSINESS_NUMBER` (or live save in `/staff -> WhatsApp & Access` -> Firestore `settings/public`) — official House of Keysha WhatsApp Business number.
- `GEMINI_API_KEY` — already configured for this AI Studio workspace via Secret Manager; owner must configure a separate Gemini API key in GCP Secret Manager / hosting secret store when deploying to external Staging and Production hosts.
- `GOOGLE_APPLICATION_CREDENTIALS` / Cloud Run runtime Service Account (`roles/datastore.user`) — required on user-owned Blaze GCP projects to enable server-authoritative booking writes via `firebase-admin` / Cloud Functions v2.
