# House of Keysha Empire

Canonical customer-facing project for the House of Keysha Empire consolidation.

## Active integration architecture

The branch `integration/ai-studio-foundation` uses the Google AI Studio export as the full-stack foundation:

- `src/` contains the React/Vite storefront, booking studio, age gate, concierge, staff portal, and shared catalogue.
- `server.ts` and `src/server/` provide the Express API, Gemini server routes, booking validation, and Firebase-backed persistence adapters.
- `firestore.rules` and `docs/staged_firestore.rules` define the current and staged Firestore security posture.
- `tests/` contains the catalogue, booking, concurrency, Firestore-rules, API, mobile, and contact-handoff checks.

The official business contact points are centralized in `src/shared/catalog.ts`. WhatsApp and Telegram links are customer-initiated manual handoffs only; this repository does not implement automatic WhatsApp sending.

## Preserved legacy foundation

The pre-integration canonical site and staging API are preserved, unchanged, under:

`legacy/canonical-foundation/`

The legacy root `api/`, `server/`, `database/`, `render.yaml`, and `vercel.json` files remain recoverable compatibility material while the full application is validated. They are not the active full-stack entrypoint on this integration branch.

## Staging and production boundary

The existing lightweight staging deployment and the production site must remain separate from the full-application staging deployment. No production deployment, production Firebase project, live payment setting, or real customer record is changed by this branch.

The current documented external blocker is server-authoritative Firestore writes on the Starter Firebase project. Activation requires an owner-controlled Blaze Firebase project, a server credential configured outside Git, the `roles/datastore.user` IAM grant, staged rules, and owner-side OAuth testing. Credentials must never be committed or pasted into chat.

## Local checks

Install dependencies with the available package manager, then run:

```bash
npm run lint
npm run build
npm test
```

This branch is an integration/staging candidate, not a production release. Production deployment requires a separate explicit approval after remote synthetic journeys pass and Firebase/IAM dependencies are resolved.
