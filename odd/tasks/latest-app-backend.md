# Latest application backend

## Objective and authorization
Build the user-approved Node.js/PostgreSQL backend in `../apps-backend`, alongside S2-Nexus. Keep one current version and download URL per application. Provide public JSON endpoints and a small authenticated administrator interface. No release history, push delivery, uploads, remote deployment, or changes to the existing website/native apps.

## Implementation route
Delegated direct: one writer owns the new backend. Preparation and writing span multiple non-trivial files. Temporary staging `/tmp/s2-nexus-apps-backend` is not a Git worktree and is not indexed with CodeGraph; install into `/media/leroy/D/Leroy/proyetos/Blogs Actions/apps-backend` using approved filesystem escalation.

## Constraints and checks
- Strict TDD enabled by user AGENTS instructions: observe RED before implementation, GREEN, then refactor.
- Runner: `node --import tsx --test test/*.test.ts` through `npm test`.
- Required: `npm test`, `npm run typecheck`, `npm run build`, real local PostgreSQL integration, and HTTP administrator/public-endpoint smoke check.
- PostgreSQL pool bounded for a 1 GB VM; one Node service serves API and static admin.
- Admin authentication, CSRF/origin protection, validation, atomic version/link replacement, no caching stale version responses, no credentials in source/logs.
- Artifacts English. No remote credentials, server access, push or deployment authorized.

## Work units
- [x] T1 — Implement and verify public API, PostgreSQL persistence, migration, configuration, and latest-record replacement. Route: delegated (preparation + multi-file write). Commit: `683fbad2cf9036caea295a714eb6647c481c3560`.
- [x] T2 — Implement and verify authenticated admin app listing, registration, version/link update form, and operating/client documentation. Route: same single delegated writer (multi-file write). Commit: `683fbad2cf9036caea295a714eb6647c481c3560`.
- [x] T3 — Independently verify installed project, review applicable native candidate, record evidence and delivery instructions. Route: delegated verification plus parent spot check. Evidence: functional verification complete; native review unavailable, no approval claimed.

## Acceptance
`GET /api/v1/apps/:slug/version` returns only `{version}`. `GET /api/v1/apps/:slug/download` returns `{version,url}`. Missing/unpublished apps return documented errors. Admin can register an app and replace its current version/link through a two-field version form. No version history exists. Unauthenticated writes fail. PostgreSQL persistence survives reconnects. Polling/native notification integration is documented, not claimed implemented.

## Delivery and recovery
Forecast: approximately 900–1400 authored lines including meaningful tests, administration UI, and deployment documentation; generated lockfile excluded. Delivery strategy: single-pr for this local standalone service; no PR/push/merge requested or created. Keep coherent work-unit commits; do not compress code to meet a line budget. Feature branch `codex/latest-app-backend`. RDD globally on in S2-Nexus; read effective mode in final standalone repository before review. Review identity must use final repository, not staging or S2-Nexus. Native consent may require user input before review.

## Progress
T1/T2 implemented and functionally verified. RED observed before production source (missing src/app.js); GREEN 8/8 tests including real PostgreSQL and HTTP. Independent final-target verification repeated 8/8 with zero skipped, typecheck and build passed. Parent spot check typecheck and JS syntax passed. Browser flow confirmed sign-in, app creation, two-field version update and visible current version. T3 complete with native review explicitly unavailable. Implementation commit 683fbad2cf9036caea295a714eb6647c481c3560. Engram recovery mirror maintained under odd/latest-app-backend/tasks (observation 136).

## Verification and rollback
Record commands, observed results, runtime checks, commit IDs, authored line counts, and review outcomes below. Rollback is removal of the new standalone apps-backend project; existing S2-Nexus sources remain unchanged.

### Functional evidence
- Writer and independent verifier: `TEST_DATABASE_URL=<isolated local database> npm test` — 8 passed, 0 failed, 0 skipped. Tests create/drop isolated schemas only.
- `npm run typecheck`, `npm run build`, `node --check public/admin.js`, `node --check scripts/password.mjs` — exit 0.
- Independent compiled-code HTTP harness: authentication rejects bad/absent credentials, CSRF rejection, create app, replace current pair twice, exact public DTO, stale-version 409, one database row, persistence after reconnect.
- Browser: temporary local preview, registered demo-app and saved version 1.0.2; confirmed success and app card. Demo uses disposable database; no real credentials stored.
- PostgreSQL pool max 3; no VM load test, deployment, Android client or website integration claimed.
- Dependency installation warned about transitive deprecated glob; no audit result claimed.
- Authored implementation approximately 925 lines excluding lockfile and task document; one coherent API+admin feature unit, generated files ignored.
- Rollback boundary: all new backend files only; original website unchanged.

### Native review outcome
- Effective mode on (global); left unchanged.
- Committed candidate: baseline c2e644d080454261bfd2cf08a648574c54159866 to feature commit 683fbad2cf9036caea295a714eb6647c481c3560.
- Native assessment refused runtime eligibility. Bound-selector preflight returned gentle-ai.review-integration.failure/v2, code immutable_review_transport_unsupported, mutation_outcome not_started, authority_applicability not_evaluated, retry_safe false, next_action stop. No review authority/receipt created, no retry or mode change.
- Assessment unavailable treated high for independent functional verification; writer plus independent verifier and parent spot check completed. No review approval claimed.
- Current next step: configure private .env, run migration and start using README. Deployment and Android/website integration remain separate scope.
