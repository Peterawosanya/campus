# CampusOS foundation

CampusOS starts with a private school workspace that serves one school independently. The first complete workflow is class CSV import → marks entry → submission → approval → report card printing → versioned correction. The initial roles are school admin, teacher, and academic approver. The opt-in public area for school profiles, activities, competitions, and guest event registration requires explicit approval.

## Product and hosting decisions

CampusOS is a live school management product. The fictional 0.4–0.7 workflow is a temporary frontend placeholder for validating the experience while the real app is built. Keep it isolated from school accounts and records. Remove it from the product entry points once the real workflow is connected and verified on staging. Completion of a frontend checkpoint establishes interface behavior only.

Node.js with Fastify, PostgreSQL, and Drizzle is the target backend. Supabase is being retired, including frontend authentication and data calls, SDK and environment configuration, and obsolete schema files. Preserve schema requirements as migration inputs until their Node.js and PostgreSQL replacements are verified. Each replacement must pass staging checks before removing its predecessor.

ChatGPT Sites is a hosting candidate for the React frontend. Evaluate deployment with the existing React build and verify API connectivity, sessions, and school access boundaries with the separately hosted Fastify service before selecting it for production. Keep the full product in the CampusOS repository.

## Current app

- The React, TypeScript, and Vite frontend uses React Router, Tailwind, and shared layout and UI components. The signed-in workspace exposes classes, assessments, results, and report cards. The assessment and results screens call Supabase directly. Treat those integrations and the SQL under `supabase/migrations/` as references until their workflows are verified.
- This branch runs the Fastify API in `server/` with PostgreSQL 16 and Drizzle. The backend exposes liveness and database readiness, and Vite proxies local `/api` requests. The CI workflow checks frontend and server builds and the migration baseline.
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
| 0.2 Visual foundation | Complete (2026-12-14) | Shared tokens and controls applied to classes, assessments, results, and report cards. Responsive, keyboard, validation, accessibility, and contrast evidence is recorded in the [0.2 handoff](#checkpoint-02-handoff). |
| 0.3 Navigation | Complete (2026-12-14) | Added a dedicated Results & reports group and an accessible mobile navigation dialog. Link, direct-route, active-state, keyboard, and viewport evidence is recorded in the [0.3 handoff](#checkpoint-03-handoff). |
| 0.4 Class import | Complete in demo | Select a CSV, preview records, and resolve errors. Exercise valid, empty, missing-column, and malformed files. Check feedback and phone usability. |
| 0.5 Marks entry | Complete in demo | Select class and term, enter and review marks, and confirm submission. Check limits, invalid input, progress, keyboard entry, and phone usability. |
| 0.6 Approval | Complete in demo | Review a submission, confirm approval, show the locked state, and capture a correction reason. Check transitions and accessible feedback. |
| 0.7 Printable report | Complete in demo | Show school, pupil, term, subject, mark, and grade details for two fictional school configurations. Inspect mobile, desktop, and browser print/PDF for pagination and hidden workspace navigation. |
| 0.8 Local API | Implemented | Validate configuration, expose liveness and readiness, and proxy local frontend requests through Vite. |
| 0.9 PostgreSQL | Implemented | Bound connection and query waits. Verify the API stays live and reports database readiness separately. |
| 0.10 Drizzle migrations | Implemented | Version the existing SQL in the Drizzle journal and verify fresh builds and safe reruns. |
| 0.11 CI | Configured, hosted run pending | Check clean frontend and API installs, build, and apply migrations twice on each disposable PostgreSQL 16 service. |

After connecting the workflow, rehearse it on staging with fictional data, verify backup restoration, and set up basic uptime and error alerts. Stop before using real pupil records or deploying to production. The owner decides pilot readiness. Fees, parent portals, chat, and AI are deferred.

Deliver one feature branch and draft PR against verified `staging` per checkpoint. Run the relevant checks, review the diff for sensitive data, and pause for owner review before starting the next checkpoint.

### Checkpoint 0.2 handoff

**Design revision.** CampusOS now uses a school-first header, an ink sidebar with a custom CampusOS mark, cobalt actions, and brass rules on the active destination and page masthead. At wide widths the masthead pairs the title with its controls and classes places sessions and grade levels side by side. Results puts its three measures on a single ruled strip. Tables, section headings, and controls share the same type hierarchy and flat surfaces. Reuse these patterns when applying the foundation to 0.3.

**Revision evidence.** Compare [classes before the revision](docs/visual-foundation/0.2-after-classes-1440.png) with [classes after the revision](docs/visual-foundation/0.2-rework-classes-1440.png). Additional captures show [results on desktop](docs/visual-foundation/0.2-rework-results-1440.png), [assessments on a phone](docs/visual-foundation/0.2-rework-assessments-375.png), and [a report card on a phone](docs/visual-foundation/0.2-rework-report-cards-375.png). Captures use the fictional local review fixture.

**Revision checks.** Typecheck and lint passed with the same three lint warnings. The production build passed with Vite's runner config loader because the default loader could not read an ancestor directory in this environment. The bundle size advisory remains. Classes, assessments, results, and report cards fit at 375, 768, and 1440px. The fixture passed keyboard scrolling, dialog focus return, field labels and associated validation, save feedback, and correction error checks. Axe-core reported zero violations and marked three report-card labels for manual contrast review because they were overlapped. The configured ink label color on the white form surface measures 13.15:1. Cobalt on white measures 7.20:1, table heading text on its tint 9.42:1, brass on the sidebar 11.67:1, and the control border on white 3.99:1. Review used fictional data and does not cover live sign-in or persistence.

#### Original checkpoint evidence

**Outcome.** The workspace now uses warm neutral surfaces, deep ink text, and evergreen actions, with serif page headings and sans-serif working text. Compact spacing, quiet borders, restrained shadows, and visible focus keep tables and forms practical for school staff. Status colors remain separate from the brand palette.

**Shared foundation.** `tailwind.config.js` defines color, type, spacing, radius, shadow, and focus tokens; `src/index.css` applies shared control, table, checkbox, and focus rules. Shared `Button`, `Input`/`Select`/`Textarea`, `Badge`, `Card`, `DataTable`, `EmptyState`, `Modal`, and `Toast` components have consistent states. `PageHeading` and `TableScroll` provide reusable page hierarchy and keyboard-accessible wide-table scrolling. The layout and the classes, assessments, results, report-card, and sign-in screens use the foundation.

**Visual evidence.** The integrated browser was used with clearly fictional, locally intercepted review data. Desktop before/after: [classes before](docs/visual-foundation/0.2-before-classes-1440.png), [classes after](docs/visual-foundation/0.2-after-classes-1440.png), [results before](docs/visual-foundation/0.2-before-results-1440.png), and [results after](docs/visual-foundation/0.2-after-results-1440.png). Representative desktop and phone captures: [assessments, 1440px](docs/visual-foundation/0.2-after-assessments-1440.png), [assessments, 375px](docs/visual-foundation/0.2-after-assessments-375.png), [report card, 1440px](docs/visual-foundation/0.2-after-report-cards-1440.png), and [report card, 375px](docs/visual-foundation/0.2-after-report-cards-375.png). The review fixture labels its data “Fictional data · sample grades · local preview.”

**Checks.** `npm run typecheck`, `npm run lint`, and `npm run build` pass. Lint reports three warnings (Fast Refresh export warnings in `Toast.tsx` and `AuthContext.tsx`, plus an existing missing dependency warning in `UsersRolesPage.tsx`); build reports the existing advisory that the main chunk exceeds 500 kB. The local visual-review harness inspected classes, assessments, results, and report cards at 375px, 768px, and 1440px: no page overflow. It also checked the wide results table’s keyboard scrolling, dialog Tab/Escape/focus return, associated score errors, success/error feedback, and ran axe-core WCAG 2.1 A/AA scans at desktop and on the class dialog: zero violations after refinement.

Contrast was checked with the WCAG relative-luminance ratio formula using the configured hex colors and confirmed with axe-core. Measured examples: ink on warm surface 13.58:1; muted text on warm surface 5.85:1; muted text on the neutral table surface 4.91:1; evergreen on white 8.33:1; focus outline on white 6.40:1; and success, warning, error, and primary badge text on their tinted surfaces 6.66:1, 6.43:1, 9.77:1, and 7.31:1 respectively.

**Limitations.** Real sign-in could not reach the configured Supabase host (`ERR_NAME_NOT_RESOLVED`), so screenshots and interaction checks use only the fictional local fixture; they do not verify persistence or live integrations. The real authenticated workspace was not available for a live-user check. The fixture’s results are sample grades, not live pupil data.

**Rules for 0.3.** Reuse the Tailwind tokens and shared controls; keep evergreen for actions and keep workflow status colors distinct. Preserve heading/body typography and compact spacing. Use labelled controls, visible `:focus-visible` states, exact active routes, and `TableScroll` with an accessible label for wide tables. Keep mobile navigation keyboard-operable and ensure each route remains reachable directly.

### Checkpoint 0.3 handoff

**Outcome.** Results and Report Cards now have a dedicated “Results & reports” navigation group immediately after Academics. The existing links, paths, role permissions, and page behavior are unchanged. The mobile menu uses a native modal dialog with labelled open/close controls, visible expanded state, initial focus, a focus boundary, Escape/backdrop dismissal, and focus return.

**Visual evidence.** The 0.2 results screen is the before state: [1440px](docs/results-navigation/0.3-before-results-1440.png) and [375px](docs/results-navigation/0.3-before-results-375.png). The 0.3 result screen: [1440px](docs/results-navigation/0.3-after-results-1440.png) and [375px](docs/results-navigation/0.3-after-results-375.png). The open mobile navigation at 375px is captured [here](docs/results-navigation/0.3-mobile-navigation-375.png). All fixture data remains clearly labelled fictional.

**Checks.** Typecheck, lint, and production build pass; lint retains only the three warnings listed in the 0.2 handoff, and the build retains the >500 kB chunk advisory. The review fixture checked classes, assessments, results, and report cards at 375px, 768px, and 1440px with no overflow. It verified that Results and Report Cards navigate to their existing paths, direct routes load, only the matching link has `aria-current="page"`, the menu remains in the Tab sequence, Escape and backdrop dismissal return focus, and the mobile navigation axe-core scan reports zero violations.

**Limitations.** The same live Supabase DNS limitation recorded in 0.2 applies; route and menu checks used fictional local data and do not claim live authentication or persistence verification.

### Checkpoints 0.4–0.7 handoff

Open `/demo/academic-workflow` or use **Try the fictional academic workflow** on the sign-in page. The demo loads independently of the authenticated workspace. Both sample schools use fictional data and keep their class, terms, and approved reports in page memory. Reloading or leaving the page clears the session.

1. **0.4 Class import.** Choose a CSV or load the built-in sample. Preview the pupil records and fix any row errors before import. This demo accepts one class per school and up to 100 pupils per class.
2. **0.5 Marks entry.** Switch to Teacher, choose a term, and enter each pupil's marks. Review and confirm submission when all marks are valid.
3. **0.6 Approval and corrections.** Switch to Academic approver and approve the submitted marks. The approved version locks. A correction requires a reason and goes back through teacher submission and reapproval. Earlier approved versions remain available.
4. **0.7 Report card.** Preview an approved version, choose a pupil, and print or save as PDF through the browser. Sample schools have separate academic years, term labels, subjects, and grading bands. Grades are provisional.

Typecheck, lint, and the production build passed. Lint retained the three existing warnings. Browser checks covered invalid, empty, duplicate, and quoted CSV data, keyboard score entry, validation, approval and locking, term and school isolation, correction and report history, and reload reset. The 375px and 1440px views checked for overflow, the desktop report passed the axe WCAG A/AA scan, and Chromium produced a single A4 page per school with the controls hidden.

This handoff covers interface behavior with fictional data. The Fastify and PostgreSQL checkpoints still need to supply durable imports, authorization, server grading, and auditable approval and corrections before a pilot with school records.

### Checkpoints 0.8–0.11 handoff

See [the backend guide](server/README.md) for commands and an explanation of Fastify, PostgreSQL, Drizzle and CI. The SQL baseline now uses a Drizzle journal. The runner serializes migrations and refuses to replay the baseline over the old migration ledger. The first SQL migration required a repair to the identity function and duplicate role block.

Local checks passed on two separate empty PostgreSQL 16.16 databases. Each applied all five SQL versions and reran without duplicate ledger entries. The API passed readiness, outage, and transaction identity checks. The Vite proxy forwarded both health endpoints. Clean installs, frontend typecheck and lint, and frontend and backend builds passed locally. Lint retained three existing warnings. GitHub-hosted CI has yet to run.

The next product milestone is school sign-in and persistent class import through the Node API. Before any tenant data flows through the API, verify authorization, the restricted database role, and isolation between schools and classes.


### Milestone 4: Classroom Map

**Outcome.** A teacher opens an assigned class and sees its saved seating layout and current roster. The same class view is reachable from class management and, once available, from the student directory. This is a signed-in CampusOS feature.

**Interaction.** Show a top-down layout with a labelled front of room, rows, aisles, empty seats, and an unseated list. Hover or keyboard focus shows a pupil's name, seat and attendance. Click, tap, or press Enter to open a pupil panel with the selected term's available attendance, latest approved results, and recorded activities. Use the shared CampusOS colors, restrained animation, and a searchable roster view on phones and as a keyboard-accessible alternative. Use text alongside status colors and honor reduced motion.

**Delivery.** Start with editable rows of desks and a select-seat/assign-pupil interaction that works with keyboard, mouse, and touch. Add drag and drop only as a shortcut. Store layouts and seat assignments in PostgreSQL by school, class section and academic session. Load the roster from active enrollments and use Fastify to validate every read and write against school membership and class assignment. Reject duplicate pupil or seat assignments and keep saves transactional. An authorized teacher or admin can edit the layout. A pupil who leaves the roster should no longer appear as seated.

**Data boundaries.** Reuse class enrollment, attendance and authorized result data. Display an explicit unavailable state for missing data. Finance is a later integration. Only finance-authorized roles may receive fee balances from the API or view them inside the detail panel after Finance is connected. Fees never appear on desks, hover previews, or teacher roster responses. The teacher sees only pupils in classes and subjects they are authorized to access.

**Acceptance.** Open an assigned class from the teacher workspace, assign and move pupils, reload and see the saved positions, and open a pupil by mouse, keyboard and phone. Verify stale enrollments and duplicate assignments are handled, and test that teachers cannot read or edit another class or school or receive fee data without permission. Exercise empty, unseated, and larger rosters with both Map and List views.

**First implementation.** The teacher dashboard and class sections link to the map. A teacher can configure rows and columns, assign or move enrolled pupils, or clear seats. Saving uses a revision check so edits based on an older layout cannot overwrite a newer one. Map and searchable List views open a pupil panel with attendance activity and approved or published results in subjects the current staff member may access. The map uses PostgreSQL migration `0007_classroom_maps` and the signed-in Fastify API. The student directory and finance links remain follow-up work as those modules are brought online. The initial editor uses select-and-assign controls on mouse, keyboard and touch.
