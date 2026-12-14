# CampusOS foundation

CampusOS starts with a private school workspace that serves one school independently. The first complete workflow is class CSV import → marks entry → submission → approval → report card printing → versioned correction. The initial roles are school admin, teacher, and academic approver. The opt-in public area for school profiles, activities, competitions, and guest event registration requires explicit approval.

## Current app

- The React, TypeScript, and Vite frontend uses React Router, Tailwind, and shared layout and UI components. The signed-in workspace exposes classes, assessments, results, and report cards. The assessment and results screens call Supabase directly. Treat those integrations and the SQL under `supabase/migrations/` as references until their workflows are verified.
- The verified PR base, `staging` in `Peterawosanya/campus`, contains a Fastify scaffold under `server/` with `pg`, Drizzle ORM and Kit, and PostgreSQL 16 via Docker Compose. Its `/api/health` queries PostgreSQL. The scaffold includes a placeholder Drizzle schema and ported SQL with a custom runner. API startup, database failure behavior, and migrations are pending verification in 0.8–0.10.
- Frontend commands are `npm run dev`, `npm run typecheck`, `npm run lint`, and `npm run build`. The server package provides `dev`, `typecheck`, `build`, `start`, and `db:migrate`.

## Target architecture and migration order

Keep the React frontend and build on `server/`. Use one Node.js/Fastify API, one PostgreSQL database, and versioned Drizzle migrations in this repository. Proxy `/api` through Vite in development and serve the built frontend and API on one domain from one app deployment. Use an established authentication library or provider.

Build the frontend interactions first. Then verify the API and database, and establish a reproducible Drizzle baseline using the existing compatibility and schema SQL as inputs. Preserve the dependency order from compatibility and identity through onboarding and roles, school operations, and academics. After CI is in place, implement authentication, memberships and class assignments, then verify school ownership constraints and row security with automated cross-school and cross-class read and write tests. Connect the frontend to the API and retire each legacy integration after its replacement passes acceptance checks.

The API must enforce school membership, class permissions, server grading, approval locks, and durable versioned corrections that record the reason and actor. Use school ownership constraints and row-level security with a restricted database role. Configure academic year, terms, grading bands, report labels, locale, and time zone per school.

## Frontend priorities

Reuse the workspace layout and shared components where practical. Make results easy to reach, marks quick to enter by keyboard or on a phone, and tables readable on desktop. Use consistent typography, spacing, forms, and navigation, with accessible labels, focus, contrast, and clear loading, empty, validation, success, and error states. Each visible control must work or explain its availability.

Use clearly labeled fictional demonstrations with school admin, teacher, and approver views. Make persistence explicit and label grade previews as provisional until server grading is available. These demonstrations cover interface behavior. Durable persistence, authorization, approval enforcement, and correction audit history require backend implementation and verification.

## Checkpoints

| Segment | Status | Outcome and verification |
| --- | --- | --- |
| 0.1 Plan | Documented, awaiting review | Verify checkout, base, scripts, and backend scaffold. Review the documentation diff for sensitive data. |
| 0.2 Visual foundation | Pending | Align typography, colors, spacing, controls, and states. Run frontend checks and inspect desktop, phone, labels, focus, and contrast. |
| 0.3 Navigation | Pending | Make results easy to reach. Check links, direct routes, active state, mobile menu, keyboard use, and overflow. |
| 0.4 Class import | Pending | Select a CSV, preview records, and resolve errors. Exercise valid, empty, missing-column, and malformed files. Check feedback and phone usability. |
| 0.5 Marks entry | Pending | Select class and term, enter and review marks, and confirm submission. Check limits, invalid input, progress, keyboard entry, and phone usability. |
| 0.6 Approval | Pending | Review a submission, confirm approval, show the locked state, and capture a correction reason. Check transitions and accessible feedback. |
| 0.7 Printable report | Pending | Show school, pupil, term, subject, mark, and grade details for two fictional school configurations. Inspect mobile, desktop, and browser print/PDF for pagination and hidden workspace navigation. |
| 0.8 Local API | Scaffold present, verification pending | Verify startup, health, configuration validation, frontend compatibility, and API checks. |
| 0.9 PostgreSQL | Scaffold present, verification pending | Check readiness with the database available and unavailable. Check that credentials stay out of logs and tracked files. |
| 0.10 Drizzle migrations | Ported SQL present, verification pending | Apply to an empty disposable database, rerun safely, then recreate the schema from scratch. |
| 0.11 CI | Pending | Verify clean installs, frontend checks and build, API checks, and migrations against temporary PostgreSQL on PRs. |

After connecting the workflow, rehearse it on staging with fictional data, verify backup restoration, and set up basic uptime and error alerts. Stop before using real pupil records or deploying to production. The owner decides pilot readiness. Fees, parent portals, chat, and AI are deferred.

Deliver one feature branch and draft PR against verified `staging` per checkpoint. Run the relevant checks, review the diff for sensitive data, and pause for owner review before starting the next checkpoint.
