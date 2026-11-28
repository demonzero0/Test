# Hosting and release gate

The feature is implemented as a local/testable pilot. Production is not replaced by this package.

## Resolve before hosting

1. Authorize the existing Vercel team connection and identify the real production alias and source.
2. Compare the November 6/7 simulator packages with the inspected November 4 review; preserve unique improvements.
3. Identify an approved shared transactional store. The included D1 adapter is optional; no database or subscription has been provisioned.
4. Capture a known-good rollback release and export real records before any routing change.
5. Configure private environment values without printing them:
   - CLASSROOM_ORIGIN: exact HTTPS origin
   - CLASSROOM_STORE: d1
   - CLASSROOM_D1_ACCOUNT_ID / CLASSROOM_D1_DATABASE_ID / CLASSROOM_D1_TOKEN
   - CLASSROOM_SESSION_SECRET: at least 32 random characters
   - CLASSROOM_LEARNER_CODE / CLASSROOM_REVIEWER_CODE: distinct private values, at least 24 characters each
   - CLASSROOM_LEARNER_ID: stable opaque learner identifier
   - Optional CLASSROOM_NOTION_TOKEN / CLASSROOM_NOTION_PAGE_ID for the existing progress notebook
6. Initialize D1_SCHEMA from classroom-store.mjs in the approved database. This is an explicit administrator step; the application does not silently create a resource.
7. Initialize exactly one Simulator progress section ending at Learning notes in the intended Notion progress page. Never target the original exam ledger.
8. Deploy an isolated preview using Node 24 and the existing public output folder. api/classroom.mjs and api/session.mjs are the entry points.
9. Verify real authentication, two-device recovery, accepted-submit retry, evidence review, prerequisite enforcement and Notion delivery with isolated records.
10. Promote only the reconciled and verified candidate. Keep one known-good rollback and preserve historical attempts. Remove old previews/attachments only after naming them and proving they are superseded.

## Current limits

Vercel authorization and shared-storage access were unavailable in the implementation session. The real network/hosted save flow is therefore unverified. The code fails closed when shared storage or private access settings are absent. No paid resource, model API call, credential change or production promotion was performed.

Local Node loopback requests and browser launch were restricted by the execution environment. Local unit/API/UI-driven tests are distinct from a hosted browser verification. The retained browser-check.mjs can run with an existing Playwright installation when that environment is available.
