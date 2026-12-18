# Staging foundation checkpoint

This checkpoint is local and staging-only. It does not connect to Supabase, Render, Cloudflare, Vercel, Cal.com, PayPal, WhatsApp, Telegram, or Google AI Studio.

## Added

- `server/index.js`: dependency-light API with `GET /health`, `POST /api/leads`, and token-protected `GET /api/admin/leads`.
- `server/index.test.js`: Node test coverage for validation, health, lead creation, and authorization.
- `server/package.json`: no-dependency Node runtime scripts.
- `database/schema.sql`: draft catalogue, leads, and lead-events schema; not executed.
- Front-end enquiry handoff: the existing local composer will attempt a same-origin staging API submission when available, then retain the original copy-to-device fallback.

## Run locally

```bash
cd server
npm test
HOK_STAGING_ADMIN_TOKEN=replace-this-before-sharing npm start
```

The API is available at `http://localhost:8787`. The browser front end remains safe when the API is not running: it falls back to local copy and displays that no enquiry was transmitted.

## Deliberate limitations

- In-memory storage only; restarting the process clears staging leads.
- No authentication system; the admin bearer token is for local testing only.
- No payment, calendar, messaging, AI, CRM, or production deployment.
- No database migration has been run.
- No historical customer data has been imported.
- No live URL or public contact route has been changed.
