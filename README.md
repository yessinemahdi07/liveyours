# LiveYours

**A personal operating system for the parts of life that compete for your attention.**

LiveYours brings study, tasks, health routines, spending, and reflection into one private dashboard. It is being built around a practical question: can a young adult turn daily activity into clearer priorities and steadier habits without juggling five separate apps?

> **Project stage:** personal prototype. The current deployment is single-user and is not designed for public multi-tenant use.

## Portfolio

Copy-ready [LinkedIn project description and five illustrative media screenshots](docs/portfolio/LINKEDIN_PROJECT_DESCRIPTION.md). The screenshots use synthetic demo data and do not establish production provider health.

## What it does

- Capture and organize study and personal priorities, with completion history and undo.
- Record study, gym, running, sleep, and expenses from a phone.
- Review weekly and monthly activity trends.
- Keep study documents in a library, attach them to contextual chat, and generate active-recall cards from the latest upload.
- Register public RSS and Atom feeds for bounded, on-demand discovery; save manual LinkedIn references and paste their content without fetching restricted pages. Discovered candidates remain in the existing extraction and human-review workflow until approved.
- Browse worldwide cybersecurity work, internships/apprenticeships, Master’s, PhD and government-program resources by specialty, and explore country-level opportunity/programme locations on the Opportunities map. Only approved tracked opportunities are represented as opportunities; curated links remain references unless they are explicitly registered as supported feeds.
- Maintain a versioned Candidate profile and evidence portfolio, structure opportunity requirements, and create separate deterministic eligibility and profile-alignment snapshots with improvement actions.
- Track applications against approved opportunities, including lifecycle status, deadlines, next actions, document checklists, contacts, notes and a dated interaction history. Submission status is owner-entered; LiveYours does not submit applications.
- Prepare versioned application document scaffolds from evidence-verified profile claims, edit and restore versions, and download plain text, saved DOCX, or PDF versions. These are review-first scaffolds, not AI-tailored final documents.
- Store deduplicated application deadline and follow-up reminders in the in-app notification center, and schedule registered RSS/Atom feeds through a PostgreSQL-backed retryable job queue with a prepared Cloudflare Cron trigger.
- Continue AI chats in named threads and switch between quick, study, project, and reflection modes.
- Build budget-first day-trip outlines, with deterministic distance and fuel estimates when AI is unavailable.

Public feed discovery is explicitly registered, with bounded on-demand checks and configured scheduled refresh intervals. Feed results enter the existing candidate review workflow and are not auto-promoted. The global source directory is automatically and idempotently imported into the source registry when the authenticated owner first opens Opportunities; repeated visits add only missing URLs. Manual references are never fetched, while RSS/Atom endpoints are fetched only after registration and validation. A saved source link does not prove that a live feed exists. Map pins require a reviewed, promoted posting with an HTTPS source URL whose text explicitly pairs city and country and whose geocoder returns one matching city; country-only, remote, ambiguous, and unresolved opportunities remain unpinned. Curated scholarship and employer links remain directory references and never create map pins. Deadline scan, source-ingestion jobs, and in-app notifications are backed by PostgreSQL, with a Cloudflare Cron Worker prepared to trigger the queue. The Worker is not deployed or connected, so automatic jobs are not operational until configured and verified. Telegram reminders have an opt-in server-side adapter and durable delivery jobs, but no bot connection has been configured or live-tested. Expiry processing and Cloudflare Queues are not implemented. Application tracking, runtime privileges, document versions, lifecycle states, durable reminders, scheduled source ingestion, and Telegram delivery records are migrations 0009–0015. Pending migrations must be rehearsed against a restored backup before deployment. Document drafts are deterministic scaffolds based only on profile claims linked to evidence marked verified; no candidate information is sent to an AI provider. Drafts remain user-editable and require review.

## Product principles

- **Capture quickly:** mobile controls are sized for touch, and the bottom navigation respects iPhone safe areas.
- **Show the math:** budgets, fuel calculations, and activity summaries come from application data; AI does not invent those totals.
- **Stay useful when AI is down:** entries are saved through the web service independently of OmniRoute. Hosted AI uses configured providers, and trip planning has a calculated fallback.
- **Bound AI usage:** chat history, attachment context, and generated response lengths have explicit ceilings. Uploads are capped at 20 MB per request, five files, 50 pages per PDF, 13 megapixels per image, and 30,000 extracted characters per file. Chat sends at most 12,000 extracted attachment characters plus a bounded recent history; flashcards sample up to 16,000 characters across a long document. The interface tells the user when content was sampled or capped.
- **Be clear about privacy:** the hosted version stores app data in PostgreSQL and can send chat context to configured cloud AI providers when cloud fallback is enabled. Do not treat it as local-only or as a medical or financial adviser.

## Architecture

```text
iPhone / desktop browser
          │ HTTPS + app authentication
          ▼
React + Vite static bundle ── same-origin JSON API ── Flask application
                                                    ├── liveyours/ai/providers.py
                                                    ├── liveyours/documents.py
                                                    ├── migrations/*.sql
                                                    └── PostgreSQL (Supabase)
                                                         │
                                local: Ollama → OmniRoute → FreeLLMAPI → cloud fallbacks
                                hosted: Cloudflare → Groq → NVIDIA NIM → Gemini → OpenRouter → LLM7

MCP host / coding agent → local stdio server (integrations/liveyours-mcp)
                         → HTTPS + dedicated opportunities:read token
                         → Flask read-only MCP routes (/api/mcp/v1/*)
```

The Render service serves both the API and compiled frontend. Its custom domain reaches Render directly, so sign-in, logging, and database-backed records do not depend on the development PC or OmniRoute. Render is configured for manual deploys. The current Render Free instance can sleep while idle and take time to wake; it is reachable without the PC, but it is not guaranteed to stay warm. A local `.env` does not configure Render: set provider secrets and `CLOUD_AI_FALLBACK=true` in Render's environment settings, then deploy, before hosted AI can use them while the PC is off.

Flask route handlers remain in `app.py` for compatibility. AI provider selection and bounded failover live in `liveyours/ai/providers.py`; document parsing and extraction limits live in `liveyours/documents.py`. SQL migrations are ordered and checksum-verified by an explicit release command, not by ordinary web startup. This is an incremental separation of high-risk service boundaries, not a claim that the application is already split into independent services.

### AI provider configuration

Copy `.env.example` to `.env`; keep all credentials server-side. Cloud providers are used only when `CLOUD_AI_FALLBACK=true`. Cloudflare, Groq, NVIDIA NIM, Google AI Studio, and OpenRouter have passed synthetic live completion checks from the owner's local environment; deployed credentials and reachability still require a cloud-side verification. Their checked-in model defaults are in `.env.example`. Free availability and quotas can change and must be checked in each provider console. SambaNova and Mistral remain disabled until the account's current access supports a successful completion. Bytez stays disabled until its chat route passes an end-to-end check.

The gateway routes eight task types, with per-task order overrides through `AI_ROUTING_<TASK>_PRIORITY`. Per-provider enable flags use `AI_PROVIDER_<PROVIDER>_ENABLED`. Groq is configured with `GROQ_API_KEY` and the documented `openai/gpt-oss-20b` default. Mistral uses `MISTRAL_API_KEY` and `mistral-small-latest`; it stays disabled by default because Mistral Free mode does not include API inference and a paid plan or credits may be required. Optional process-local limits are configured with `AI_<PROVIDER>_RPM`, `AI_<PROVIDER>_RPD`, and `AI_<PROVIDER>_TOKENS_PER_DAY`; counters reset on restart and are not shared between workers. Capability checks only allow verified model features; unknown structured-output, tool, streaming, embedding, and size capabilities are not assumed. Local Ollama is checked against `/api/tags`; hosted deployments never try local PC endpoints.

Run `python -m liveyours.ai.smoke_test` for one short synthetic completion per configured provider, or pass `--provider cloudflare_workers_ai` / `--provider sambanova`. It never prints credential values. A `PASS` is one successful request, not a guarantee of continuing quota or availability. Do not use private CV content for provider smoke checks.

Browser authentication uses a signed, HTTP-only, SameSite=Lax session cookie; production cookies are Secure. `/healthz` and the sign-in/session bootstrap endpoints are public, while private API routes require an authenticated session. The app remains single-user with one shared login and a server-side PostgreSQL runtime role. It has no per-user row ownership or multi-tenant isolation.

The optional MCP server is a separate local stdio process. It exposes read-only search, detail, and category tools for promoted opportunities. Its backend routes accept only `LIVEYOURS_MCP_OPPORTUNITIES_READ_TOKEN` and only on those read endpoints; the token does not authenticate browser APIs or grant access to candidate profiles, applications, documents, or writes. The token is static and must be rotated through environment configuration. This is scoped bearer-token access, not OAuth2/OBO/M2M.

## Stack

- React, TypeScript, Vite, Tailwind CSS, Recharts, and Lucide
- Python, Flask, Gunicorn, PostgreSQL, and ordered SQL migrations
- pypdf, Tesseract OCR, and Pillow for document extraction
- Render for the web service and Supabase PostgreSQL for persistent data

## Local development

Docker Compose is the recommended local path. Docker Desktop's Linux engine must be running.

1. Copy `.env.example` to `.env`; set a local `APP_PASSWORD`, `SESSION_SECRET_KEY`, and long random `LOCAL_POSTGRES_PASSWORD`. Do not set the Compose database URL to Supabase. Compose overrides `DATABASE_URL` to local PostgreSQL and clears `MIGRATION_DATABASE_URL` in the app container.
2. Start the local database: `docker compose up -d db`.
3. Apply local schema migrations explicitly: `docker compose --profile tools run --rm migrate`.
4. Build and start the app: `docker compose up --build app`; open `http://127.0.0.1:10000`.
5. Stop with `docker compose down`. The named PostgreSQL volume is retained; do not add `-v` unless intentionally deleting local data.

Compose binds both services to loopback. The app container runs as non-root, drops Linux capabilities, uses a read-only root filesystem, and has temporary `/tmp`. The local database uses its bootstrap account for migrations; production uses separate runtime and migration URLs, described in [DEPLOYMENT.md](DEPLOYMENT.md).

For host-based development, install Python packages from `requirements.txt`, run `npm ci` and `npm run build` in `frontend`, provide PostgreSQL and environment variables, apply `python migrations.py` with `MIGRATION_DATABASE_URL`, then start Flask/Gunicorn. OCR uses Tesseract.

## MCP server

The MCP server uses the official TypeScript SDK and stdio transport. Build with `cd integrations/liveyours-mcp && npm ci && npm run build`. Configure `LIVEYOURS_API_ORIGIN` with the LiveYours HTTPS origin and `LIVEYOURS_MCP_OPPORTUNITIES_READ_TOKEN` with a random token of at least 32 characters in both the hosting environment and MCP host's protected environment. Do not commit the token or put it in a checked-in client config.

The MCP host launches `node <absolute-repository-path>/integrations/liveyours-mcp/dist/index.js` and passes those two environment variables. Tool names and schemas are in `integrations/liveyours-mcp/src/index.ts`. Until the scoped token is configured in the hosting service, the MCP API returns `503` by design.

Available tools are `search_opportunities` (optional text, country, category and 1–20 limit), `get_opportunity` (positive numeric ID), and `list_opportunity_types` (no input). The server makes HTTPS GET requests only to `/api/mcp/v1/*`, rejects redirects, uses a 10-second timeout, and writes bounded error categories to stderr without request data. The backend repeats authorization and input checks.

## AI coding agents

The repository includes portable agent guidance in `AGENTS.md`, with short Claude Code and Gemini/Antigravity entry points in `CLAUDE.md` and `GEMINI.md`. Shared Agent Skills are under `.agents/skills/`; Claude Code receives a project-local mirror under `.claude/skills/`. These files provide workflows and reference material only. Each coding host still requires its own installed plugins, MCP servers, sign-in, and credentials.

## iPhone Screen Time

Log a daily Screen Time total manually in the mobile logger. To add a one-tap iPhone Shortcut that opens the preselected form, follow [the iOS Screen Time guide](docs/IOS_SCREEN_TIME.md). Automatic import requires a native iOS app and Apple Screen Time entitlements; the website and Shortcut cannot read that data directly.

The production Docker image installs Tesseract and builds the frontend itself. Set `APP_USERNAME`, `APP_PASSWORD`, `SESSION_SECRET_KEY`, the least-privilege runtime `DATABASE_URL`, and selected cloud AI keys in the hosting provider's secret environment settings. Keep the privileged `MIGRATION_DATABASE_URL` out of the web service. Render configuration declares provider names and model defaults; an existing Render service still needs secrets added in its dashboard. Keep `CLOUD_AI_FALLBACK=true` in Render if hosted AI should work while the PC is off. The local `.env` does not configure Render. Non-AI logging works independently of model providers.

## Verification

```powershell
python -m unittest discover -s tests -v
cd frontend
npm ci
npm test
npm run build
npm run lint
npm audit --omit=dev --audit-level=high
cd ..\integrations\liveyours-mcp
npm ci
npm test
npm run build
```

GitHub Actions runs frontend lint/tests/build, MCP tests/build, and backend compilation/tests on branch pushes and pull requests.

The backend tests use mocked database and AI boundaries; they do not replace a signed-in production smoke test. Before a public demo, verify the authenticated app, logging, document upload, and AI fallback using synthetic data.

## Before inviting other users

The current app uses one shared application login and a server-side PostgreSQL runtime role. It has no per-user identity, tenancy model, or user-scoped row authorization. Sign-in and HTTP Basic credential attempts are throttled in memory after 10 failures in five minutes; the throttle resets when the service restarts and is scoped to the single Gunicorn worker. A public multi-user launch requires individual authentication, row ownership and authorization, account recovery, distributed request throttling, data export/deletion flows, and a documented retention policy. Treat this deployment as a personal project until those controls exist.
