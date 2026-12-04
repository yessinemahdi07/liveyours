# LiveYours deployment runbook

## Target architecture

- Render runs the Flask app and serves the built React client from the same origin. The client uses relative `/api/...` requests, so no separate frontend API URL is required.
- Supabase PostgreSQL stores tasks, activities, sleep logs, transactions, conversations, and extracted file content. Render's local filesystem is temporary and must not be used as the source of truth.
- OmniRoute, FreeLLMAPI, and Ollama are optional local providers used only by local requests. Hosted requests skip them entirely. Default hosted order is Cloudflare Workers AI, Groq, NVIDIA NIM, Mistral, SambaNova, Google AI Studio, OpenRouter, Bytez, then LLM7, subject to task priorities, provider enable flags, and credentials. Cloud fallback must be enabled. Chat prompts and selected context can be sent to whichever external provider answers. Daily logging does not depend on any AI provider.
- The Cloudflare Tunnel remains useful for reaching the PC directly. The public app hostname should point to Render when phone access must continue with the PC off.

The repository includes a PostgreSQL-backed job queue and a Cloudflare Cron Worker that can invoke the hosted API independently of the owner's PC. A tick enqueues application deadline/follow-up reminders and registered RSS/Atom feeds whose configured refresh interval has elapsed, then processes at most one job. **The Worker is code only and has not been deployed or verified against a Cloudflare account.** Until it is configured, no scheduled job runs. Render Free web services sleep after 15 minutes without inbound traffic, so a Cloudflare request may need to wake the API before the tick completes. This does not guarantee always-on interactive access. Supabase Free projects can pause after inactivity and do not include downloadable automatic backups. The prepared Worker avoids requiring a Render Cron service. Do not use keepalive traffic as a substitute for a supported availability plan.

## Render service

The checked-in `render.yaml` builds the frontend, installs Tesseract, validates hosted configuration, and starts Gunicorn on Render's assigned `$PORT`. Ordinary web startup does not run schema migrations.

Set these environment values in the Render service:

| Variable | Required value |
| --- | --- |
| `DATABASE_URL` | Runtime database URL for a login role that inherits `liveyours_runtime`; use the Dashboard Session Pooler URL when the host/network requires IPv4 |
| `CLOUDFLARE_API_TOKEN` | Cloudflare Workers AI token; store as a Render secret |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account ID |
| `CLOUDFLARE_MODEL` | Explicit Workers AI model ID; the example selects `@cf/meta/llama-3.3-70b-instruct-fp8-fast` |
| `CLOUDFLARE_AI_GATEWAY_ID` | Optional AI Gateway ID |
| `AI_PROVIDER_CLOUDFLARE_WORKERS_AI_ENABLED` | `true` to include Cloudflare in hosted routing |
| `GROQ_API_KEY` | Groq API key; store as a Render secret |
| `GROQ_MODEL` | Model ID; the checked-in default is `openai/gpt-oss-20b` |
| `AI_PROVIDER_GROQ_ENABLED` | Enable after verifying a synthetic completion on the deployed service |
| `NVIDIA_NIM_API_KEY` | NVIDIA API key; store as a Render secret |
| `NVIDIA_NIM_MODEL` | Model ID; the checked-in default is `nvidia/nemotron-3.5-lightning-30b-a3b` |
| `AI_PROVIDER_NVIDIA_NIM_ENABLED` | Enable after verifying a synthetic completion on the deployed service |
| `SAMBANOVA_API_KEY` | Optional SambaCloud key; store as a Render secret |
| `SAMBANOVA_MODEL` | Exact model ID from the account's `/v1/models` catalog |
| `SAMBANOVA_BASE_URL` | Optional; defaults to `https://api.sambanova.ai/v1` |
| `AI_PROVIDER_SAMBANOVA_ENABLED` | Enable only after a synthetic completion succeeds for the account |
| `GOOGLE_AI_STUDIO_API_KEY` | Optional Google AI Studio key for Gemini hosted fallback |
| `GOOGLE_AI_STUDIO_MODEL` | Optional Gemini model; the example uses `gemini-3.1-flash-lite` |
| `AI_PROVIDER_GOOGLE_AI_STUDIO_ENABLED` | Provider enable switch |
| `OPENROUTER_API_KEY` | OpenRouter key for AI when the local PC is unavailable |
| `OPENROUTER_MODEL` | Optional model; the checked-in default is `openrouter/free` |
| `AI_PROVIDER_OPENROUTER_ENABLED` | Provider enable switch |
| `LIVEYOURS_COACH_PROFILE` | Optional private coaching profile (max 4,000 chars); sent only with OpenRouter requests, never to Bytez/LLM7 fallback |
| `BYTEZ_API_KEY` | Optional Bytez fallback key for AI when the local PC is unavailable |
| `BYTEZ_MODEL` | Optional Bytez chat model ID; defaults to `Qwen/Qwen3-4B` |
| `BYTEZ_ENABLED` | `false` by default; keep disabled until a Bytez chat completion succeeds for this account |
| `HOME_CITY` | Optional private trip-planning origin; leave unset to require a selected supported origin |
| `OPPORTUNITY_GEOCODER_URL` | Optional HTTPS Nominatim-compatible search endpoint; defaults to OpenStreetMap Nominatim. It receives only an explicitly sourced city and country after owner approval. |
| `LLM7_API_KEY` | Optional LLM7 fallback key; model defaults to the configured LLM7 `gpt-4o-mini-2024-07-18` endpoint |
| `FREELLMAPI_URL` | Local FreeLLMAPI chat endpoint; defaults to `http://127.0.0.1:3001/v1/chat/completions` |
| `FREELLMAPI_API_KEY` | Optional local FreeLLMAPI unified API key; do not set this on Render |
| `APP_USERNAME` | Login name; defaults to `liveyours` in the Blueprint |
| `APP_PASSWORD` | A unique strong password; Render can generate one |
| `SESSION_SECRET_KEY` | Long random signing secret for browser sessions; required on Render |
| `CLOUD_AI_FALLBACK` | `true` on Render to enable the requested hosted fallback |
| `LOGIN_FAILURE_LIMIT` | Optional; defaults to `10` failures before cooldown |
| `LOGIN_FAILURE_WINDOW_SECONDS` | Optional; defaults to a `300` second rolling window |
| `LOGIN_FAILURE_MAX_CLIENTS` | Optional; defaults to `2048` remembered client buckets |

Required for the hosted app: `DATABASE_URL`, `APP_PASSWORD`, `SESSION_SECRET_KEY` (minimum 32 characters), `CLOUD_AI_FALLBACK=true`, and at least one configured cloud provider key/model with its provider switch enabled. `APP_USERNAME` defaults to `liveyours` but should be explicitly selected. Other provider keys and model settings are optional; only configure providers you intend to allow. Local-only provider variables are not needed on Render.

The `.env.example` currently sets `CLOUD_AI_FALLBACK=true`; set it to `false` for local-only behavior, or keep it enabled only when you intend to send prompts and selected context to hosted providers. A local `.env` does not configure Render; add these values in the Render dashboard, then deploy. Set `OMNIROUTE_API_KEY` to an active OmniRoute API key locally; the app does not expose OmniRoute credentials. To use FreeLLMAPI, start its local server, copy its unified API key from the dashboard, and set `FREELLMAPI_API_KEY` in LiveYours' local `.env`. API keys, session secrets, passwords, and database URLs belong only in environment variables, never in Git. Keep `LIVEYOURS_COACH_PROFILE` private and free of credentials or sensitive records. It is included only on OpenRouter requests; fallback providers receive chat context without this additional profile. Configure it only when you consent to OpenRouter processing those profile details.

Before deployment, run `python -m liveyours.env_check --hosted`. It reports only environment variable names and PASS/FAIL; it does not print values or test connectivity. Render must have a unique `APP_PASSWORD`, a `SESSION_SECRET_KEY` of at least 32 characters, a valid PostgreSQL URL, `CLOUD_AI_FALLBACK=true`, and at least one enabled cloud provider with its key and model configured. The checker cannot verify that Render actually contains these values; compare its variable names against the Render dashboard. Never put `DATABASE_URL` in `.env.example` or source control.

Login failures are tracked per normalized client address using an HMAC key in bounded process memory. Defaults are `LOGIN_FAILURE_LIMIT=10`, `LOGIN_FAILURE_WINDOW_SECONDS=300`, and `LOGIN_FAILURE_MAX_CLIENTS=2048`; values are clamped to safe ranges, and the checker fails when configured values need clamping. The app ignores `X-Forwarded-For`. On Render it uses `CF-Connecting-IP` when valid, relying on Render's public ingress to supply that header; do not expose this service through a private path that bypasses that ingress without changing the trust model. This limiter is process-local, resets on restart, and is not shared across multiple instances. Keep a single instance for this setup; multi-instance operation needs a shared limiter or upstream protection. Storage is bounded and old entries expire, but eviction under high client churn can shorten protection.

AI requests have bounded provider retries and timeouts, and move to the next eligible configured provider on retryable failures. The default hosted order is Cloudflare Workers AI, Groq, NVIDIA NIM, Mistral, SambaNova, Google AI Studio, OpenRouter, Bytez (only when `BYTEZ_ENABLED=true`), then LLM7. Bytez stays disabled by default. Provider health and quota counters are process-local and reset on restart; they do not provide durable quota guarantees. When a private `LIVEYOURS_COACH_PROFILE` is configured, OpenRouter is prioritized for the chat path so only the explicitly selected provider receives it; other providers remain profile-free fallbacks. Unconfigured or disabled providers are skipped. The trip planner returns a fuel-calculated, budget-first outline if all AI providers are slow or unavailable.

## Database preflight and backup/recovery

### M7 opportunity source registry

Migration `0008_opportunity_source_registry.sql` adds registered source metadata, source-category links, idempotent ingestion-run history, and feed-entry-to-review-candidate provenance. The source registry routes return a temporary unavailable response until this migration has been applied. It passed a fresh local PostgreSQL rehearsal but has not been applied to production or rehearsed against a restored production backup.

Migration `0009_applications.sql` adds the application tracker and interaction history. Migration `0010_runtime_role.sql` creates the non-login runtime group and least-privilege grants/policies. Migration `0011_application_documents.sql` adds application-linked versioned drafts with profile/opportunity snapshots and approval state. Migration `0012_application_lifecycle.sql` expands application workflow states. Migration `0013_durable_jobs_notifications.sql` adds the database queue and in-app reminders. Migration `0014_scheduled_source_ingestion.sql` adds bounded feed refresh configuration and scheduled source jobs. Migration `0015_telegram_notification_delivery.sql` adds opt-in delivery state and Telegram jobs. Migrations 0001–0015 passed a fresh PostgreSQL 17.11 local migration rehearsal and runtime-role integration checks for queueing, reminders, scheduled ingestion, Telegram delivery, and document export. None of 0008–0015 has been applied to production or rehearsed against a restored production backup. Rehearse all pending migrations against a disposable restored database; do not expose the new pages against a database that has not passed that migration set.

The M7 discovery slice supports registered public RSS/Atom feeds, manual references, and queued periodic feed checks. Each feed has a refresh interval from 60 minutes to 7 days (six hours by default); feeds are saved into the review pipeline and never auto-promoted. Deadline scans create deduplicated in-app notifications. The signed scheduler endpoint uses PostgreSQL row locking and processes one job per tick, with expiring leases, bounded retry/backoff and dead-job recovery. `/automation` shows job history and retries; `/notifications` displays and marks reminders read.

### Optional Cloudflare deadline scheduler

`cloudflare/scheduler/wrangler.toml` defines a Cron Trigger every 15 minutes. Each invocation drains at most 20 one-job scheduler ticks, stopping early when the durable queue is empty. Cloudflare documents a 15-minute maximum wall time for Cron invocations; LiveYours request/fetch bounds keep a full batch below that in the normal path, but real service latency and Render cold starts still need cloud verification. To activate it, use a Cloudflare Workers account and a deployed LiveYours API origin. Configure `LIVEYOURS_API_ORIGIN` as a Worker variable and `SCHEDULER_SHARED_SECRET` as a Worker secret. Set the same randomly generated secret in the Render web service and select `LIVEYOURS_TIMEZONE` (default `Africa/Tunis`). Keep the secret out of Git, URLs, and logs. Deploy from `cloudflare/scheduler/` using the Cloudflare dashboard or Wrangler. The Worker sends only empty tick requests; no candidate data is sent to Cloudflare. A successful Worker deployment and scheduled run must be verified in the Cloudflare dashboard and the LiveYours Automation page before claiming automation is operational. See [Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/), [Worker limits](https://developers.cloudflare.com/workers/platform/limits/), and [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/).

Telegram delivery is opt-in and disabled by default. Configure `TELEGRAM_NOTIFICATIONS_ENABLED=true`, `TELEGRAM_BOT_TOKEN`, and `TELEGRAM_CHAT_ID` as Render secrets/variables. The app sends newly-created deadline/follow-up reminders through a durable `telegram_notification` job; credentials stay server-side. The Notifications page offers a user-triggered static test message and shows delivery status. No Telegram delivery is active until a real test message is verified. Delivery retries are bounded and best-effort; Telegram does not provide an idempotency key, so a network timeout after remote acceptance can rarely lead to a duplicate on retry.

Ordinary startup never runs migrations. To migrate intentionally, first finish all preflight, backup and restore-rehearsal gates below, then run `python -m migrations` from a protected environment where `MIGRATION_DATABASE_URL` is set to a migration-capable connection. Keep that secret out of the web service's runtime environment; `DATABASE_URL` must use a separate login that inherits only `liveyours_runtime`. After migration 0010, create a `liveyours_app` login in Supabase, grant membership in `liveyours_runtime`, set its unique password without adding it to source control, and use that login for Render's `DATABASE_URL`. Never grant it membership in `postgres` or `service_role`. The runner takes a PostgreSQL advisory transaction lock, validates that migration history is a contiguous prefix of local migrations, checks checksums for every applied migration, and applies all pending files in one transaction with bounded lock/statement timeouts. Any mismatch or an existing LiveYours table without usable history blocks the command. A failed transaction is rolled back. Do not manually replay SQL files or edit a migration whose checksum has been recorded. Versioned document drafts are saved only after this migration succeeds; the current template generator uses no AI provider. Saved versions export as plain text or DOCX. PDF export supports Windows-1252 and should not be used for Arabic or other unsupported scripts; use DOCX instead.

Before a migration, install the Supabase CLI, Docker Desktop, and PostgreSQL client tools. Obtain a connection string from Supabase Dashboard **Connect** and place it in a protected local environment variable, never in source control, shell history, chat, or logs. In PowerShell, with `$env:SUPABASE_DB_URL` already set privately, create logical dumps:

```powershell
supabase db dump --remote="$env:SUPABASE_DB_URL" -f roles.sql --role-only
supabase db dump --remote="$env:SUPABASE_DB_URL" -f schema.sql
supabase db dump --remote="$env:SUPABASE_DB_URL" -f data.sql --use-copy --data-only -x "storage.buckets_vectors" -x "storage.vector_indexes"
Get-FileHash roles.sql,schema.sql,data.sql -Algorithm SHA256
```

Store the files in encrypted storage outside the repository and verify each is non-empty. A successful dump command alone is not proof of recovery: create a separate disposable Supabase project, configure any required extensions/webhooks there, then restore into that project (never the production project):

```powershell
psql --single-transaction --variable ON_ERROR_STOP=1 --file roles.sql --file schema.sql --command "SET session_replication_role = replica" --file data.sql --dbname "$env:SUPABASE_RESTORE_URL"
```

Then verify the restored migration tracker, essential tables, constraints, and application read-only checks. Rehearse pending migrations only on this disposable target. Database dumps do not include objects stored through Supabase Storage; back those up separately if used. Supabase Free does not include automatic database backups, so schedule and verify manual exports yourself. See [Supabase database backups](https://supabase.com/docs/guides/platform/backups) and [CLI backup and restore](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore).

Migration release checklist:

1. In Supabase, confirm the target project, database health, available storage, and a recent backup. Do not infer migration state from local files.
2. Run the read-only preflight. Applied migrations must form a contiguous prefix of the local migration files and every recorded checksum must match the canonical checksum. Record the pending versions; do not require pending migrations to already appear in history. Verify RLS, policies, effective grants, and default privileges. Stop on unknown or unexpected state.
3. Restore the backup into a separate disposable database and rehearse the pending migration set there. Validate expected tables/indexes and application smoke checks after restore.
4. Record the current Render image/revision and keep the previous deploy available for application rollback. An application rollback does not reverse committed schema changes.
5. If an explicit migration run fails, preserve the prior service revision, inspect sanitized errors and migration history, and do not retry after changing an applied migration. The runner transaction should have rolled back the batch; verify before taking any recovery action. Restore only to a separate recovery target first. If a migration was committed but the app is unhealthy, use a reviewed forward fix or a verified database restore plan; do not assume rolling back the Render image restores the schema.
6. Manually verify the Render secret names and values in its dashboard, the selected Supabase connection mode, backup completion, and restore evidence before authorizing production deployment.

If a Supabase database hostname cannot resolve from the environment performing a preflight or backup, stop before connecting. Use the project Dashboard **Connect** flow to select an appropriate direct or Session Pooler connection for that network; do not hand-compose a pooler username or hostname. Re-run the identity check before any database operation.

`render.yaml` declares environment names and non-secret model defaults for Cloudflare, Groq, NVIDIA NIM, Google AI Studio, and OpenRouter. Secret values must be added in the Render dashboard. Render Blueprint `sync:false` entries prompt for secrets when a Blueprint is first created; changing the file does not automatically add them to an already-created service. Confirm every required name in the service environment before deploying.
After deployment, check `https://<render-service>.onrender.com/healthz` returns `200`. The app shell serves a sign-in screen; verify unauthenticated `/api/*` requests return `401`, then sign in and test task, sleep, activity, and expense logging while the PC and OmniRoute are off. Use synthetic test entries and remove them through the app's normal recovery flow after verification.

## Move the app hostname to Render

1. In the Render web service settings, add your chosen hostname under Custom Domains. Use the exact `onrender.com` hostname shown for that service; do not infer it from the service label.
2. In Cloudflare DNS, replace the current `app` tunnel record with a CNAME to that Render hostname. Start with **DNS only**. Remove any `AAAA` record for `app` and set Cloudflare SSL/TLS mode to **Full**.
3. Verify the domain in Render and wait for its TLS certificate to become valid. Then test the HTTPS domain with the PC off. Render's instructions allow enabling Cloudflare proxying after certificate issuance; keeping DNS-only is the simpler initial setup.
4. Keep the named tunnel configuration available for local access or rollback. It no longer serves the public app hostname once that DNS record points to Render.
5. Add the HTTPS domain to the iPhone Home Screen after the cloud test succeeds.

The Render custom-domain flow must be completed before changing DNS. The exact service hostname and domain-verification state are account-specific, so they must be read from the Render dashboard. If the Render service uses the Free plan, expect it to sleep after 15 minutes idle and take about a minute to wake; an always-on paid instance is required for consistently immediate access.

## Local development

Install Python requirements and the `frontend` npm lockfile dependencies, install Tesseract OCR, and set the runtime `DATABASE_URL` in `.env`. `python app.py` starts the loopback-only development server at `127.0.0.1:5000` without changing the schema. For an intentionally approved migration run, set `MIGRATION_DATABASE_URL` in the command environment to the separate migration-capable connection and run `python -m migrations`. Run `npm --prefix frontend run build` before checking the Flask-served production bundle.
