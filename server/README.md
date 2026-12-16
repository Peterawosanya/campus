# CampusOS backend foundation

CampusOS uses Node.js and Fastify for HTTP, PostgreSQL 16 for storage, and Drizzle to run SQL and track schema versions. Fastify now serves sign-in, school registration, sessions, dashboard data, academic workflows, and school announcements. The standalone academic workflow demo uses fictional data in the browser.

## Run locally

Use Node.js 22 and Docker Compose. Start from the repository root in PowerShell.

```powershell
docker compose up -d db
docker compose ps
Copy-Item .env.example server/.env # First setup only
cd server
npm ci
npm run db:migrate
npm start
```

The migration command compiles the server first. Run `npm run dev` from the repository root in a separate terminal to start the frontend. Its requests to `/api` go to Fastify on port 3001. No Supabase credentials are required for these workflows. Keep the API process running and check it from another terminal. Use `npm run dev` for watch mode on a local environment that supports tsx.

```powershell
Invoke-RestMethod http://127.0.0.1:3001/api/health/live
Invoke-RestMethod http://127.0.0.1:3001/api/health
```

| Endpoint | What it answers |
| --- | --- |
| `GET /api/health/live` | Is Fastify running? Returns 200 even during a database outage. |
| `GET /api/health` | Can the app reach PostgreSQL? A short `SELECT 1` returns 200 when connected or 503 when unavailable. |

The Vite development server forwards relative `/api` requests to Fastify at `127.0.0.1:3001`. If you choose a different port, set `CAMPUS_API_TARGET` in the frontend environment. In a deployed environment, the hosting configuration must provide the equivalent routing.

## How the parts fit together

1. **Fastify receives requests.** Think of it as the reception desk. A request to `/api/health` asks it to check whether PostgreSQL can answer.
2. **PostgreSQL keeps the permanent records.** The Docker volume keeps the local database across container restarts. The connection pool reuses connections and has timeouts so a broken connection does not leave a health request waiting indefinitely.
3. **Migrations build the database layout.** Drizzle reads the SQL versions in `migrations/meta/_journal.json`, applies them in order, and records their versions and hashes in `drizzle.__drizzle_migrations`. A lock prevents concurrent migration runs. Running it again skips versions already recorded. Keep applied SQL versions immutable and add new versions in order.
4. **CI checks each proposed change.** The frontend job installs dependencies and checks types, lint and build. The backend jobs each start an empty PostgreSQL 16 database, apply the baseline twice, and check the recorded versions, key tables, row security flags and API health.

The journal tracks the ported SQL baseline. Drizzle table definitions can grow as endpoints are added. If the old `public.schema_migrations` ledger exists, the new runner stops before replaying anything. Use a fresh local database or plan a separate ledger reconciliation for data that must be retained.

## Verify the backend

From `server/` run `npm run typecheck` and `npm test`. To include the PostgreSQL integration check, set `TEST_DATABASE_URL` to a **disposable, migrated database**. The suite checks the running API during an outage, verifies readiness with PostgreSQL available, and compares the migration ledger against the committed SQL files. To rehearse a clean rebuild, point `DATABASE_URL` and `TEST_DATABASE_URL` at another empty database and repeat the migration and tests.

The default connection pool uses up to 10 PostgreSQL connections. For a local, single-connection PGlite demo, set `DATABASE_POOL_MAX=1`.

The standard workspace rejects demo credentials and demo sessions. Register a new school at `/register` and return at `/login`. Serve the frontend and its `/api` routes on the same HTTPS origin in production. Registration currently creates a local account without email verification. Academic class setup, enrolments, staff assignments, attendance, assessments, results, and timetable use authenticated APIs with PostgreSQL row security. School announcements are visible to active school members and can be published by school administrators. The full student and guardian directories, admissions, private files, and settings still need migration.

## Separate Cedarfield demo

Use a second local PostgreSQL database for the fictional school. Set `CAMPUS_DEMO_ONLY=true` on the demo API and seed command, then migrate and run `npm run db:seed-demo`. The demo API serves only demo accounts and disables school registration. Set `VITE_CAMPUS_DEMO_ONLY=true` on the frontend targeting that API to show the demo sign-in and classroom shortcut. Optionally set `VITE_CAMPUS_DEMO_URL` on the standard frontend and `VITE_CAMPUS_WORKSPACE_URL` on the demo frontend to link between them.

## CampusOS platform console

The platform console at `/platform` uses the same sign-in system as the school workspace. School registration assigns school ownership. Platform access is granted separately by a database administrator. After the operator has an active account, run `npm run db:grant-platform -- operator@example.com` against the intended workspace database. The console lists registered schools, their type, registration date, and status. The demo includes a fictional platform operator.

## Announcement assistant

The assistant uses a local template by default. To enable AI drafting, configure `OPENAI_API_KEY` and `OPENAI_ANNOUNCEMENT_MODEL` in the server environment. The assistant sends the supplied announcement title, facts and audience to the [OpenAI Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create). School staff can edit a draft and transfer it to the noticeboard composer for review before publishing. The test suite exercises both the local template and a mocked provider response.
