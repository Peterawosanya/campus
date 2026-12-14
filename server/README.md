# CampusOS backend foundation

CampusOS uses Node.js and Fastify for HTTP, PostgreSQL 16 for storage, and Drizzle to run SQL and track schema versions. The academic workflow placeholder is separate from this backend. The next product milestone connects school sign-in and class import to this API.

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

The migration command compiles the server first. Keep the API process running and check it from another terminal. Use `npm run dev` for watch mode on a local environment that supports tsx.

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
3. **Migrations build the database layout.** Drizzle reads the five SQL versions in `migrations/meta/_journal.json`, applies them in order, and records their versions and hashes in `drizzle.__drizzle_migrations`. A lock prevents concurrent migration runs. Running it again skips versions already recorded. Keep applied SQL versions immutable and add new versions in order.
4. **CI checks each proposed change.** The frontend job installs dependencies and checks types, lint and build. The backend jobs each start an empty PostgreSQL 16 database, apply the baseline twice, and check the recorded versions, key tables, row security flags and API health.

The journal tracks the ported SQL baseline. Drizzle table definitions can grow as endpoints are added. If the old `public.schema_migrations` ledger exists, the new runner stops before replaying anything. Use a fresh local database or plan a separate ledger reconciliation for data that must be retained.

## Verify the backend

From `server/` run `npm run typecheck` and `npm test`. To include the PostgreSQL integration check, set `TEST_DATABASE_URL` to a **disposable, migrated database**. The suite checks the running API during an outage, verifies readiness with PostgreSQL available, and compares the migration ledger against the committed SQL files. To rehearse a clean rebuild, point `DATABASE_URL` and `TEST_DATABASE_URL` at another empty database and repeat the migration and tests.

Authentication and real school writes come after this foundation. Before enabling tenant endpoints, configure a restricted runtime database role, enforce school and class permissions, and prove isolation with cross-school and cross-class tests.
