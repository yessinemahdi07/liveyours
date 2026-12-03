# ADR-0001: Keep Flask and PostgreSQL; use cloud scheduling as a separate layer

- **Status:** Accepted for the next implementation slices; production deployment remains blocked on recovery and security gates.
- **Date:** 2026-12-03
- **Decision owners:** LiveYours owner and engineering agent

## Context

LiveYours is a single-owner React/TypeScript application served with a Flask API. PostgreSQL is the system of record. The repository contains seven ordered migrations, and the current Supabase project has existing user data. The app also uses Python document processing, including Tesseract-based OCR. There is no verified backup/restore rehearsal, the runtime database role needs a current least-privilege audit, and the current database URL and provider account configuration are not revalidated by this decision.

The owner needs phone access while the PC is off, prefers free services, and cannot assume an internationally usable payment card. No service plan can therefore be treated as an approved paid dependency.

## Decision

1. **Keep PostgreSQL and the existing Supabase database provisionally.** Do not change database provider or engine until a restorable backup exists and a migration rehearsal proves the replacement with the real schema and data. PostgreSQL remains portable and already matches the application SQL and versioned migrations.
2. **Keep Flask and React for the next release slices.** Fix the confirmed connection lifecycle bug and keep the current route/API contracts. A rewrite is not justified while database recovery, credentials, and production behavior are unverified.
3. **Keep Render as the current web runtime, with an explicit beta/best-effort availability classification on its Free plan.** The service runs independently of the owner's PC, but a sleeping service can take about a minute to wake and can restart. This is not a production availability guarantee. Render's current documentation says Free web services sleep after 15 minutes idle; Render Free Postgres expires after 30 days and has no backups, so LiveYours must continue using its separate PostgreSQL provider rather than Render Free Postgres. [Render Free limits](https://render.com/docs/free)
4. **Use Cloudflare Workers Cron and Queues as the preferred low-cost future job trigger/dispatch layer, while PostgreSQL remains the durable source of job state.** A queue message is a wake-up signal, not the only copy of work. Persist job status, lease, attempts, next-run time, and idempotency key in PostgreSQL so a later scheduled reconciliation can recover expired or lost queue work. Start with a small schedule count and bounded work batches. Cloudflare Free currently documents 100,000 Worker requests/day, 10 ms CPU per invocation, five Cron Triggers/account, and Queues with 10,000 operations/day and 24-hour message retention. Free-tier limits can stop requests or expire queue messages, so PostgreSQL must remain the recovery source. These are ceilings, not guarantees, and must be rechecked before activation. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [Queues pricing and retention](https://developers.cloudflare.com/queues/platform/pricing/)
5. **Do not move the Flask web app to Cloudflare Workers in this milestone.** Cloudflare now documents Flask/WSGI support and Python Hyperdrive drivers, so it is a credible later host candidate. But the current app's exact dependency/runtime compatibility—including OCR and outbound provider HTTP behavior—has not been demonstrated. A host migration without that proof would risk removing existing document features. [Flask on Workers](https://developers.cloudflare.com/workers/languages/python/packages/flask/), [Hyperdrive with Python Workers](https://developers.cloudflare.com/hyperdrive/examples/python-workers/)

## Alternatives considered

| Option | Assessment | Decision |
|---|---|---|
| Existing Supabase PostgreSQL + Flask/Render | Preserves user data, SQL, migrations, OCR, and existing UI. Free tiers can pause/sleep and do not provide the required recovery/availability evidence. | **Retain for now; beta only until recovery and runtime gates pass.** Supabase Free can pause after low activity over a week and recommends off-site exports; automatic daily backups are documented for paid plans. [Pausing](https://supabase.com/docs/guides/platform/free-project-pausing), [backups](https://supabase.com/docs/guides/platform/backups) |
| Neon PostgreSQL + Flask on Render | PostgreSQL-compatible with current published free resources including 100 CU-hours and 1 GB/project. It still sleeps/scales-to-zero, does not solve Render Free availability, and requires a real export/restore rehearsal. Payment-card/account eligibility from Tunisia is not verified here. | Do not migrate now; consider only if Supabase recovery or connection controls cannot be made acceptable. [Neon Free plan](https://neon.com/blog/neon-free-plan-1-gb-per-project) |
| Cloudflare D1 + Workers | Native edge stack with 500 MB per database and 7-day Time Travel on Free. But D1 is SQLite, while the current migrations and application rely on PostgreSQL JSONB, arrays, functions, triggers, SQL behavior, and migration history. Free daily row limits now stop queries when exceeded. This would require a substantial data/API rewrite and restore proof. | Reject as the primary database for this release. [D1 limits](https://developers.cloudflare.com/d1/platform/limits/), [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) |
| Render Free Postgres | Avoids a provider account but expires after 30 days and has no backups or managed pooling. | Reject for any durable user data. [Render Free limits](https://render.com/docs/free) |
| Paid always-on Render web + managed PostgreSQL | Closest path to reliable production with the current code. Render lists web compute from $7/month; database and job services add cost. The owner has not approved a recurring charge and card accessibility is unresolved. | Keep as the production fallback if a payment method and budget are approved. [Render pricing](https://render.com/pricing) |

## Operational boundaries

- No provider's availability in Tunisia or payment method acceptance is asserted unless the owner's actual account can be checked. Cloudflare account access exists for AI; Workers plan eligibility, billing state, and Cron/Queues activation have not been independently verified.
- Supabase Free has a pause risk and does not provide the paid-plan downloadable backup posture. A manual encrypted off-site export plus a successful restore rehearsal is required before migrations or a production release.
- Render Free is sufficient for remote preview and personal beta access, not a service-level commitment. If always-on access is a hard production requirement, a funded always-on host is the current code-compatible direction; no zero-cost guarantee is claimed.
- Application runtime credentials must be separated from a migration credential before production. Migration execution must become an explicit release step, not part of ordinary web startup, after the current pending migration set has been rehearsed on a restored copy.
- Scheduled processing is not implemented by this ADR. M7 must add durable job records and authenticated, idempotent job handling before enabling a Cloudflare trigger or queue consumer.
- Local Ollama, OmniRoute, FreeLLMAPI, OCR tools on the owner's PC, and any local endpoint remain optional and must never be a hosted dependency.

## Consequences

- Avoids risking existing PostgreSQL data and avoids a PostgreSQL-to-SQLite rewrite.
- Keeps working M1–M6 API and UI contracts.
- Requires targeted security and operational remediation before production: close DB connections, verify privileges/RLS/Data API exposure, back up and restore-test, separate migration/runtime roles, and remove normal startup DDL.
- Preserves a future Cloudflare-hosting option, but only after a dependency compatibility spike that proves Flask, PostgreSQL access, document extraction, and provider HTTP calls without losing functionality.
- If the required free-tier constraints cannot provide acceptable service, the honest decision is to remain beta or obtain approval for a paid always-on plan; do not hide the trade-off with keepalive traffic.
