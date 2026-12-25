# House of Keysha Empire

Canonical customer-facing project for the House of Keysha Empire consolidation.

The existing editorial front end is preserved in `index.html`. The first staging foundation is intentionally dependency-light and reversible:

- `server/` contains a local-only lead intake API and tests.
- `database/schema.sql` is a draft data model and has not been executed.
- `docs/STAGING_CHECKPOINT.md` records the scope and run instructions.

This repository is not production-ready. Do not add live payment, messaging, calendar, database, or AI credentials until the owner approves the staging preview, authoritative providers, approved catalogue, and operating policy.
