# MeetSphere handoff

## Start here

MeetSphere is a community event platform with a React frontend, Express API, MongoDB, JWT authentication, role-based permissions, Socket.IO group chat, Jitsi video meetings, and optional Gemini-assisted planning. The placement goal is a reproducible project with a verified organizer → event prep → participant registration → group chat demo.

- Repository: `Srishty-cmd/meet-sphere`. Active branch: `fix/socket-auth`. Work on the current branch unless the user asks to switch. The project root is the `Meet-Sphere` directory containing `package.json` and `.git`.
- The user's workflow is to commit and push each verified batch. Check `git status -sb`, `git diff`, and `git log -5 --oneline` before editing. Leave unrelated working-tree changes alone and never include local environment files or credentials in commits. If a push fails, record the exact blocker and whether the commit is local.
- Read this file and the [setup guide](README.md) before making changes. Treat `git status`, the latest commits, and current verification output as authoritative if this file is stale. Update this file in the same batch as future changes. Record completed work, checks that actually ran, failed or skipped checks, remaining risks, and the next task. Keep the file concise by replacing stale status and retaining decisions that still affect the project.

## Run and verify

From the repository root, with Node.js 24.x:

```sh
npm ci
npm run dev
```

In another terminal, run `npm run dev:frontend` and open `http://localhost:3000`. Check `http://127.0.0.1:5000/api/health` for database readiness. The frontend connects to the API directly in development. Set `REACT_APP_API_BASE` in `frontend/.env.local` if the backend is on another port.

Copy `backend/.env.example` to `backend/.env` for local settings. `MONGO_URI` and `JWT_SECRET` are required in production. Local development can fall back to an in-memory MongoDB instance, whose data disappears on restart. `GEMINI_API_KEY` and `GEMINI_MODEL` are optional backend settings. Without the key, Event Prep and group `@ai` use demo responses. Never put the Gemini key in a frontend environment file.

```sh
npm test                 # Frontend smoke test using Jest
npm test --workspace backend  # HTTP authorization integration tests
npm run build            # Production frontend in frontend/build
npm audit --omit=dev     # Runtime dependency audit
npm audit               # Includes development tools
```

## Phase 1 status (December 24, 2026)

- `f858ce3` wired the real root build, workspace commands, and Node's built-in watch mode.
- `f09d305` documented local setup and aligned the environment example and UI copy with Gemini.
- `9613751` updated flagged runtime dependencies, removed `axois`, and consolidated installation on the root lockfile.
- `32bd501` added a standalone Jest smoke test for landing-to-login navigation with the external API and Jitsi mocked. The backend still has no automated tests.
- `d88413f` removes the Create React App development proxy and uses the local API address directly. Keep `frontend/build` and `REACT_APP_API_BASE` compatible with the existing deployment setup.
- `npm ci`, `npm test`, and `npm run build` passed in a fresh checkout of `32bd501`. The smoke test and production build passed again after the local startup fix. The frontend served the `/login` app shell, and the backend returned healthy MongoDB status with a CORS response that allows the development frontend. Deployment and authenticated end-to-end flows still need verification.
- Vite was evaluated. Windows Application Control blocked its native Rolldown dependency on the current machine. Create React App remains the frontend build tool and Jest runs independently of the CRA test runner.
- The runtime audit reported 0 findings. The full audit reported 56 findings, including 4 critical, in development dependencies. Rerun both audits when the lockfile changes and keep the full-audit findings visible when assessing release readiness.

The backend tests use a dedicated temporary database. Set `TEST_MONGO_URI` to a local test MongoDB instance if this machine cannot launch the bundled MongoDB binary. The suite creates and drops its own randomly named database.

## Phase 2 status

Event ownership and roster privacy landed in `a38f806`. Group chat authorization, room revocation, and private attachments landed in `76ba199`. The request validation and rate-limit batch records its checks here.

| Capability | Access |
| --- | --- |
| Read the event catalog | Public event details and participant counts |
| Create events | Core and admins |
| Edit or delete an event, view its roster, or remove attendees | Core organizer of that event or admin |
| Read or send group messages, upload or download attachments | Current group member |
| Create groups | Core and admins |
| Remove group members or delete group messages | Core organizer of that group or admin |
| Use group `@ai` | Current group member through `POST /api/groups/:id/ai` |
| Generate or save Event Prep | Core and admins. Linking a plan to an event requires organizer or admin access. |

Verified six backend integration tests against the local MongoDB service using `TEST_MONGO_URI`. They cover event privacy and ownership, admin access, authenticated attachment handling, Socket.IO access revocation, auth and AI input validation, and request limits. The frontend smoke test and production build passed, and `npm audit --omit=dev` reported zero findings. AI tests use demo mode without contacting Gemini. The bundled MongoDB binary failed to start on this Windows machine, so that fallback was not verified.

Attachments use the authenticated message attachment route. The public `/uploads` endpoint is retired. Legacy files are supported when their stored filename resolves safely within the upload directory. Use `GROUP_UPLOAD_DIR` to set a different private storage directory. See Phase 4 for GridFS persistence. Group membership is open to signed-in users, so removal ends the current access and a subsequent join restores it.

Request validation bounds JSON bodies, auth fields, group creation, event writes, and AI input. The API limits failed logins to 10 per IP per 15 minutes, signups to 10 per IP per hour, and combined AI requests to 8 per authenticated user per minute. These counters live in one API process. At deployment, verify `TRUST_PROXY_HOPS` against the actual trusted proxy path and use a shared rate-limit store if running multiple instances.

## Phase 3 status

- Event registration (`b95fc3b`) is available on the dashboard. Repeat joins and leaves are idempotent. Participants can hold one registration at a time, including for past events, until they leave, are removed, or the event is deleted. Core, admin and volunteer users can join multiple events. The participant slot is a conditional single-document write, and legacy event rosters are still read without a migration.
- Verified concurrent joins into different events, repeated joins and leaves, roster/count agreement, and organizer removal using local MongoDB. The frontend dashboard join/leave test and production build passed.
- On connect or reconnect (`a5f0c86`), chat waits for the room acknowledgement, fetches persisted history, and merges live arrivals and deletions by message ID. An unconfirmed send leaves the draft in place. Verified with two authenticated Socket.IO clients, a frontend overlap/deletion test, and the production build. History is fetched in full on reconnect, so long chat histories may benefit from pagination later.
- Saved Event Prep list and detail both allow volunteers, core, and admins. Participants cannot read the library. Staff authors can delete their own plans. The frontend loads summaries first, fetches a plan on expansion, and allows retrying a failed library load. `/api/event-prep/mine` still returns the full list for existing callers, while `?view=summary` omits notes and blueprint content.
- Phase 3 verification passed with 9 backend integration tests against local MongoDB, 4 frontend tests, and a production build. The workflow test creates an event, generates a demo blueprint, saves and shares the linked plan, registers a participant, and checks the roster. Live Gemini and browser-to-deployed-app verification remain open.

## Phase 4 progress

- GitHub Actions (`fdcb99c`) runs a clean workspace install, backend integration tests against an isolated MongoDB service, frontend tests, the production build, and the runtime dependency audit on pushes and pull requests. The deployment batch adds dependency pruning and a production-mode smoke test. Local Windows tests can still use `TEST_MONGO_URI`.
- Production uploads (`88940c9`) are persisted in MongoDB GridFS after validation in a private staging directory. The authenticated download route supports both GridFS uploads and legacy files on disk. Local development defaults to disk and can exercise GridFS with `GROUP_UPLOAD_STORAGE=gridfs`. No legacy files are moved automatically. Tests verified multi-chunk storage and deletion, staged-file cleanup, access controls, and an authenticated legacy download.
- The Render Blueprint (`8835989`) builds from the workspace root and serves the React build, API, and Socket.IO from one origin. It requires external `MONGO_URI` and a private `JWT_SECRET`. Render's public URL is automatically allowed. `FRONTEND_ORIGINS` adds split-host or custom-domain browser origins. The same allowlist also gates Socket.IO handshakes.
- Verified 10 backend integration tests, 4 frontend tests, the production build, the runtime audit, and the local production smoke test. The production smoke test checks the login route, bundle, API/CORS/Socket.IO readiness, and an authenticated download after restarting the API with the same database.
- GitHub Actions passed on the deployment commit ([push run](https://github.com/Srishty-cmd/meet-sphere/actions/runs/51541352002)). The CI follow-up switches checkout and setup to their Node 24 actions after the first green run reported the Node 20 deprecation warning.
- Live check against `https://meet-sphere-54yj.onrender.com` returned HTTP 200 with MongoDB connected at `/api/health` and HTTP 404 at `/login`. The deployed endpoint does not serve the proposed same-origin frontend. The Render dashboard opened to sign-in, and no deploy hook was available. No hosted service configuration was changed.

## Phase 5 progress

- `npm run demo:local` starts the production build on loopback with temporary MongoDB data and three synthetic accounts. It deliberately uses demo-mode planning and cleans up its own database on normal shutdown.
- The landing page and home screen now show implemented features and real event data. The README describes the architecture and local demo, and [docs/demo.md](docs/demo.md) contains a timed walkthrough, résumé bullets, and interview prompts.
- The running local production demo passed with all three seeded logins, template generation and save, shared plan access, participant registration, organizer roster access, and a real-time message between two authenticated clients. All 10 backend tests, 5 frontend tests, and the frontend build also passed locally.
- Stabilization step 1 (template label): saved Event Prep now records `source` (`template`, `gemini` or `unknown`, validated server-side) and the list and detail views show a Template/Gemini badge. The generate banner states plainly that the output is a built-in template. The source value is supplied by the client, so treat it as a label, not a security guarantee. Verified 10 backend tests (local MongoDB via `TEST_MONGO_URI`) and 5 frontend tests. Production build not re-run for this step. Remaining stabilization: App.js session/API extraction, loading/empty/error states, two-browser chat check. Commit `c7f61b7` (UI polish) was not pushed because `git push` hung.
- Stabilization step 2: session storage and auth headers moved from `App.js` into `frontend/src/session.js` (with its own test). The events load is now abortable and retryable. Home shows loading and error states instead of claiming there are no events, and the dashboard error has a Retry button. `Dashboard.js`, `EventList.js` and `EventDetails.js` are not imported anywhere and look like dead code. Verified 8 frontend tests and the production build. Remaining: two-browser chat check, further `App.js` extraction.
- Capacity and waitlist: events take an optional `capacity` (1–100000, set at creation or via `PUT /api/events/:id`). It limits participant-role registrations only. Core, admin and volunteer users are never counted or blocked. A seat is claimed atomically with a conditional `seatsTaken < capacity` update before the user slot is written, and released if that write loses a race. Full events add the participant to `Event.waitlist`. Leaving, organizer removal, or a capacity increase promotes the waitlist in order, skipping people who joined another event meanwhile. Public responses expose `capacity`, `spotsLeft` and `waitlistCount`, never waitlist identities. `seatsTaken` is recounted whenever capacity changes. Verified 11 backend tests (including four simultaneous joins for two seats), 9 frontend tests and the production build. Not yet covered: waitlist position display, notifications to promoted people, and editing capacity from the dashboard UI.
- Playwright end-to-end test (`npm run test:e2e`, `e2e/`): starts the production build on port 5077 with a seeded temporary database (`TEST_MONGO_URI` required, `npm run build` first) and drives two browser sessions. An organizer and an attendee chat in real time. The attendee goes offline, reconnects and recovers the missed message. After the organizer removes the attendee, later messages never reach them. It passed locally in Microsoft Edge (about 23 seconds). CI installs Chromium and runs it before the production prune, but that CI run has not been seen yet. The member list now refreshes when opened, so the test no longer reopens the chat.
- Waitlist polish: joined-events reports `waitlistPosition` and the dashboard shows "#N on the waitlist". A promoted person gets a one-time notice stored on the user (`notices`, capped at 20) and read-and-cleared by `GET /api/auth/notices`. The dashboard shows it with a Dismiss button. Capacity is editable in the dashboard event form (empty means unlimited). The chat member list refetches groups when opened. Verified 12 backend tests, 10 frontend tests, the production build and the Playwright test. Notices appear only when the dashboard loads; there is no live push or email.
- Removed the unused `Dashboard`, `EventList` and `EventDetails` components and their CSS. Nothing imported them, and they called API routes that do not exist. They remain in git history (commits `735b2aa`, `1653ba7`, `d7bec7e`). Frontend tests (10) and the production build passed afterwards.
- QR check-in: a registered attendee gets a signed ticket (`GET /api/events/:id/ticket`, HMAC of event and user ids keyed from `JWT_SECRET`, rendered as a QR code with the raw code shown as a fallback). The organizer or an admin checks people in with `POST /api/events/:id/check-in`. The ticket is verified, matched to the event and re-checked against the live roster, so a removed attendee's ticket stops working. A repeat scan is idempotent through a conditional push, and leaving the event removes the check-in. Organizers watch live counts through a `watchEvent` Socket.IO room that only the organizer or an admin can join. Public event responses never include check-in data. The dashboard has a Show ticket button for attendees and a Check-in panel for organizers. New runtime dependency: `qrcode` (frontend). Verified 14 backend tests (signing, authorization, repeat scans, removal, socket privacy), 12 frontend tests, 2 Playwright tests (three consecutive green runs, including a second organizer session updating live), the production build and `npm audit --omit=dev` with 0 findings. Not built: camera scanning. Organizers paste or type the code, or use a keyboard-style hardware scanner. Tickets do not expire. A ticket proves a past registration, but the roster is re-checked on every scan.
- Action-taking AI: on the Event Prep page an organizer picks one of their events and asks for a schedule or a volunteer task list (`POST /api/event-prep/plan/propose`). The prompt includes the event's real data (date, location, capacity, registered count, waitlist size). Gemini is asked for JSON, and the server accepts it only if it matches the exact shape (1–20 items, `HH:MM` times, bounded text). Anything else returns 502. Without a key a deterministic template proposal is used and labelled as such. Proposing saves nothing. The organizer reviews, can remove items, then approves. `POST /api/event-prep/plan/apply` validates again and saves `Event.schedule` or `Event.tasks`. The schedule is public on the event. Tasks are returned only to staff and volunteers through `GET /api/event-prep/plan/:eventId`. Propose shares the existing 8-per-minute AI quota. `@ai summarize` in group chat summarises the last 60 stored messages server-side, treats the transcript as untrusted, and falls back to a labelled template summary without a key. Verified 16 backend tests (including a stubbed Gemini reply accepted when valid and rejected in four malformed cases, and a check that proposing saves nothing), 14 frontend tests, 3 Playwright tests, the production build and `npm audit --omit=dev` with 0 findings. Live Gemini output has not been exercised against the real API. Tasks cannot yet be marked done or assigned, and schedule/tasks cannot be edited after approval except by proposing again.
- Scale and polish: (1) Chat history is paged. `GET /api/groups/:id/messages` still returns everything when called without parameters, and accepts `limit` (1–100) and `before=<messageId>` (a cursor that breaks timestamp ties by id, and must belong to the same group). The chat loads the latest 50 and offers Load older messages while keeping the reader's scroll position. Reconnect now fetches only the latest page. (2) `GET /api/events/:id/calendar.ics` is public, like event details. It returns an all-day entry for date-only events and a two-hour entry otherwise. All text is escaped and control characters are stripped, so titles cannot inject calendar fields. Lines are folded at 75 octets without splitting characters. Joined and waitlisted events show an Add to calendar link. (3) `GET /api/events/:id/analytics` (organizer or admin) reports seats filled, waitlist size, check-in rate and arrivals per hour, counting participant-role attendees only. It is shown in the Check-in panel. Registration-over-time is not offered because registrations are not timestamped. (4) Accessibility: an axe-core Playwright spec (`e2e/a11y.spec.js`, WCAG 2.0/2.1 A and AA) scans the landing, login, home, dashboard with the check-in panel, Event Prep, chat groups and create pages. It found three contrast failures: the pulsing landing badge faded its text to 50% opacity, and the green dashboard button was too light. Both are fixed, and the OS reduced-motion setting is now respected. The scan now reports zero serious, critical or lesser findings. Automated scanning does not replace a keyboard and screen-reader pass. Verified 19 backend tests, 15 frontend tests, 5 Playwright tests, the production build and `npm audit --omit=dev` with 0 findings.

## Dashboard refresh (December 29, 2026)

Home and Dashboard reload events on entry, including after event creation. All 16 frontend tests passed, including a mocked creation and redirect. Verified the saved event on the live Core dashboard in Edge. No new live event was created. Other open tabs still need to revisit the dashboard or refresh. Next, consider notifying open dashboards of event changes.

## Core group creation (December 29, 2026)

Chatbox fields now use contrasting text in both themes. Successful submissions show the returned group immediately. All 17 frontend tests passed. Verified typing, creation, reload and an unsent message draft in Edge on port 3002, then removed the temporary group. Other tabs still need to reload the group list.

## Event teams (December 29, 2026)

- Core dashboards now have My Events, Explore Events, My Collaborations and My Requests. Core users request team access instead of joining directly. Owners and admins review requests and grant editing separately. Collaborators can read tasks and analytics. Deleting, check-in, roster access and approvals stay with the owner or admin.
- The latest private request per user lives in Event.teamRequests. Conditional writes prevent duplicate approvals. Approval itself represents membership. No migration or attendance change was made. Old Core attendance records confer no team permissions.
- Live Socket.IO alerts reach owners and applicants. Staff dashboards receive public event changes. Request status reloads on reconnect. There is no historical notification inbox. Overview queries load all events and should be paginated at scale.
- Local Core accounts for Rahul and Priya are in ignored creds.txt. Both logins verified on port 3002. Asha sees Manage team on coding competition and Rahul sees Request to join. No live request submitted. See README for the two-profile test. Restart the standalone demo to use new seed accounts.
- Verified 20 backend and 17 frontend tests, production build and all 6 Playwright tests, including two Core sessions editing and revoking access. Initial permission checkbox timing failure was fixed with explicit buttons. Browser tests used the isolated test database. Existing Mongoose deprecation warnings remain.
- Verified and pushed checkpoint 31a36bd to fix/socket-auth before phases 6 through 8.

## Phase 6

Private channels use current event membership. Team and Core chat, participant announcements, pins and unread counts added. 21 backend and 17 frontend tests passed. Private chat test covers automatic channels, closed joins, announcement write restrictions, pins, unread counts, socket eviction and denied history. Video admission still depends on Jitsi.

## Phase 7

Volunteer review and task APIs implemented. Work board uses a version check on every write. Verified assigned tasks, feedback, resubmission, verified hours, privacy and stale versions. Fixed an ambiguous positional update when a delegated coordinator reviewed a volunteer. The original advice test exhausted the owner AI quota, so local advice is tested as the approved coordinator. Assignments and departments live under Event.work. Existing AI plan suggestions supply task titles. Gemini matching was not tested live.

## Phase 8

Added ownership offer, acceptance, cancellation and admin recovery endpoints, activity storage, overdue reminders and inbox routes. 22 backend tests and 17 frontend tests pass. Production build compiles. The Core permissions and volunteer flow passed in Edge, from application to team channel access and verified hours. Browser ownership acceptance and notification history passed. Implemented independent canCoordinate permission to keep application contact information separate from ordinary editing access. Final production build passed. All 22 backend tests, 17 frontend tests and 7 browser tests passed, including permission separation, reminder deduplication, ownership acceptance and notification history. Verified JSON download from Admin on port 3001. The extra Edge session closed early after the download. Separate reruns verified the work board on 3002, application form on 3003 and participant dashboard on 3004. No development event was changed by these checks.

## Phase 9

Certificate eligibility is evaluated on Profile after event end. Verified the rendered PDF layout and embedded URL. Initial variable WOFF2 font subsetting failed, so the generator uses static Poppins fonts. 23 backend tests passed, including private download, repeat issuance, verification and all certificate types.

## Phase 10

Added post-event feedback with hidden names by default, rating distribution, optional Gemini analysis and a local rating summary. 24 backend tests passed, including duplicate prevention and anonymous reports.

## Phase 11

Implemented multiple registrations with per-account schedule leases, atomic event roster and seat updates, legacy participantEvent compatibility, duration-aware calendar exports, and waitlist conflict checks. Added My calendar, Saved, History, and inbox reminders within 24 hours of start. New events default to 120 minutes. Legacy midnight UTC events default to all day. Production build, 25 backend tests, 17 frontend tests and all 8 Edge browser tests passed. The participant browser test covers two adjacent bookings, saved events after reload, check-in history, anonymous feedback, PDF bytes and verification. The native Edge download produced a valid PDF but caused TargetClosedError at teardown. The regression test now inspects the generated download link and blob before the native handler opens.

## Phase 12A - Admin foundation, changes 1-10

1. Lazy Admin workspace shared by the production app and port 3001 in frontend/src/admin.
2. Admin login redirect and server role revalidation.
3. Collapsible sidebar with links to existing tools.
4. Mobile navigation drawer.
5. Locally bundled Inter and Lucide icon styling.
6. Persistent light and dark themes.
7. User and event search with Ctrl K and direct links.
8. Notification menu with read and unread controls.
9. Profile menu and sign-out.
10. Edge regression test including mobile layout and a stale Admin role with a Core token.

Production build, 17 frontend tests and the Admin browser test passed. Existing event controls remain under Events. Users is a read-only directory pending 12C. Push each verified group of ten changes to fix/socket-auth.

## Phase 12B - Admin overview, changes 11-20

11. Admin-only overview endpoint with legacy roster deduplication.
12. Daily UTC registration counters updated atomically with successful admissions.
13. Six clickable metrics with attendance based on completed events.
14. Registration area chart with 7, 30 and 90 day filters.
15. User distribution ring and role totals.
16. Event category bars.
17. Upcoming event table with metric filters and links to event controls.
18. Recent platform activity with a link to the existing log.
19. Manual, socket and minute refresh, loading, retry and empty states.
20. API and Edge regression coverage for permissions, admission counts, trends and filtering.

The production build, 26 backend tests, 17 frontend tests and 9 Edge tests passed. Verified the signed-out dashboard redirect on port 3001. Older registrations have no booking timestamps. See README for count definitions. The overview reads projected records in memory. Consider database aggregation for larger deployments.

## Phase 12C - User management, changes 21-30

21. Server-side name and email search in the directory and global search.
22. Role and account status filters.
23. Pagination and sorting with responsive account rows.
24. Profile drawer with event participation, verified contributions and activity.
25. Filtered CSV export across all pages.
26. Role changes with confirmation and ownership and active booking checks.
27. Suspension and reactivation with confirmation.
28. Session invalidation for API access and Socket.IO with a fresh login after reactivation.
29. Serialized access changes, protection against self-modification and audit records.
30. Integration and browser tests covering simultaneous suspensions, CSV, filters, login and session revocation.

The user table uses native HTML controls and MongoDB pagination. Suspended accounts keep their current seats and cannot take a waitlist seat. Account updates and audit records remain separate writes. A browser test initially used a seed password containing a hyphen, which the signup form disallows. Updated only the fixture. The native CSV download closed headless Edge during teardown. The test now checks the generated file name and filtered blob before the native download. The production build, 28 backend tests, 17 frontend tests and all 10 Edge tests passed on the final run.

## Phase 12D - Event management, changes 31-40

31. Admin event table using the overview data.
32. Search, category and local date filters, sorting and ten-row pages.
33. Upcoming, live, completed, cancelled and archived status filters.
34. Event drawer with direct links from global search, overview and user history.
35. Event details editor preserving original timestamps when unchanged.
36. Owner, Core and volunteer views with existing team controls.
37. Ticket check-in, attendance, registration removal and ordered waitlist management.
38. Ownership offers, withdrawal and existing Core acceptance flow.
39. Confirmation for cancellation and archiving, inbox notices, closed-event guards and schedule release.
40. Private CSV reports and end-to-end coverage for the Admin workflow.

The directory filters and paginates the overview records in the browser. Move event queries to server-side pagination if volume grows. Cancellation and archive are final. The test selects the new owner by the accessible combobox name after an exact label lookup timed out. Reports are checked as generated CSV blobs to avoid the known Edge download issue. The Core notification test now checks its specific event, since two transfers can appear in the inbox. Production build, 29 API tests, 17 frontend tests and all 11 Edge tests passed.

## Phase 12E - Teams and approvals, changes 41-50

41. Admin team directory with per-event rosters, search and paging.
42. Pending Core and volunteer applications with role filters.
43. Applicant escalation with a private note and inbox notification.
44. Escalation queue and approval or rejection confirmation.
45. Decision history with reviewer, date, outcome and note recorded atomically on the event.
46. Ownership offer monitoring and withdrawal.
47. Inactive owner detection and recovery through the existing ownership API.
48. Confirmed member removal, including revocation of team channel access.
49. Read-only closed events, unavailable account checks and stale decision protection.
50. API and two-session Edge tests including mobile decision history.

The team directory fetches records for all events and filters locally. It reloads on relevant socket notifications and every 30 seconds while visible. Legacy records only show the latest available state. Existing event-level Admin permissions remain intact. The queue reserves routine decisions for the organizer. Keep decision history private in all future event projections. Production build, 30 API tests, 17 frontend tests and all 12 Edge tests passed.

## Phase 12F - Analytics and reports, changes 51-60

51. Admin-only analytics endpoint and navigation.
52. UTC presets, custom ranges and event selection.
53. Equal-length previous period comparisons.
54. Growth chart for users, events and dated bookings.
55. Completed event registrations and unique attendance.
56. Scheduled event categories and completion rate.
57. Volunteer hours by verification date.
58. Aggregate star ratings by event date without comments or author details.
59. CSV with trend data and spreadsheet formula protection.
60. Printable PDF summary with comparison and feedback distribution.

Reports query current records on demand. Event scope hides platform signup totals. Undated historical bookings are absent from growth charts. Event outcomes use current rosters and start dates, including archived records. Completion divides finished events by all scheduled events in range. Feedback has no submission timestamp. For larger datasets, replace in-memory aggregation with indexed database queries. The production build, 31 API tests, 17 frontend tests and all 13 Edge tests passed. Visually checked a rendered one-page PDF.

## Phase 12G - Admin feedback and certificates, changes 61-70

61. Admin feedback directory with paginated comments.
62. Completed event selector, including archived events.
63. Average score and rating distribution.
64. Star filters that keep the overall average visible.
65. On-demand event analysis with the existing Gemini or local summary.
66. Certificate register with immutable issue details.
67. Search by recipient, event title or verification code.
68. Certificate type and download status filters.
69. Recipient PDF request count and most recent request time.
70. Verification links to the original public certificate record.

Anonymous feedback excludes identifying fields and receipts. Only an explicit analysis request can send comment excerpts to Gemini. Eligible users still issue certificates by opening Profile. Admins can verify other users' records but cannot download their PDFs. Tracking starts with this release and counts generated PDFs, without confirming a file save. Production build, 32 API tests, 17 frontend tests and all 13 Edge tests passed. Rebuilt and reran frontend tests and the participant-to-admin Edge scenario after final label and chart styling changes.

## Phase 12H - Activity and settings, changes 71-80

71. Server-side activity pagination in groups of 20.
72. Title, action and actor search.
73. Category and inclusive UTC date filters.
74. Actor role snapshots for new records and an admin action filter.
75. JSON export of the visible activity page.
76. Account-specific settings stored separately from public profile data.
77. Default registration chart range.
78. Overview refresh interval including a manual option.
79. Unread badge and unread-only inbox preferences.
80. Shared participant reminder window with logged changes.

The admin action filter includes older account changes. Other historical actions have no role snapshot. The activity log covers actions that call record(), and writes are separate from the underlying changes. Reminder intervals are 1, 6, 12 or 24 hours with 24 as the default. Changing the window preserves existing reminders. Personal settings affect display only. The older full activity API remains available for compatibility. Production build, 34 API tests and 17 frontend tests passed. Fixed the initial activity loading crash. An earlier browser run overlapped a rebuild and timed out during participant login. All 14 Edge tests passed on the clean rerun.

## Phase 12I - Admin testing and polish, changes 81-90

81. Fixed overlapping icons and search text across Users, Events and Teams.
82. Shortened the global search hint on narrow screens and stopped scanning after five matches.
83. Added Skip to content and moved focus to dashboard sections and filtered events.
84. Isolated mobile navigation from background controls and restored focus on dismissal.
85. Returned focus to account and notification buttons after Escape.
86. Named scrollable analytics regions and made them keyboard accessible.
87. Removed low-contrast filter color transitions and matched progress bars to the theme.
88. Added overview loading cards with reduced-motion support and improved empty states.
89. Deferred loading Analytics, Feedback and Certificates until opened.
90. Added layout, accessibility, keyboard and error recovery checks. The existing overview chart test now books a seat to exercise a populated chart.

The initial automated scan flagged ratings panel keyboard access and transient Activity filter contrast. The focused rerun passed after fixes. The production build, 34 API tests, 17 frontend tests and all 16 Edge tests passed. Coverage includes nine dashboard sections at 1280px light and 320px dark in Edge. Automated checks cover serious and critical axe findings and horizontal overflow. Manual screen-reader and physical device testing remain outstanding.

## Next work and known gaps

- Next plan the Core Member dashboard redesign around owned events, approved collaborations and requests for other teams. Preserve existing authorization rules. Set CERTIFICATE_PUBLIC_ORIGIN to a reachable API origin before testing QR scans from another device. Certificate PDFs currently bundle Latin and Devanagari fonts. Feedback analysis was tested with the local fallback. Simultaneous rescheduling across separate events and bookings is not transactional.

- Read README Event operations for the walkthrough. Volunteers apply through Explore Events. Owners enable coordination independently of editing. Only verified work counts toward hours. The inbox and board display the latest 100 entries. Activity stores earlier entries for admin JSON export. Existing event channels are provisioned on Chatbox access.
- Next harden retention and reliability. Deleted events leave inaccessible channel records and attachments. Activity writes are separate from the event write. Add a cleanup policy, transactional delivery where supported, and pagination for large activity exports. Live provider checks for Jitsi and Gemini remain outstanding.

1. Deployment is on hold at the user's request. When requested, use an authorized Render service or preview and verify the intended revision, configuration, Gemini if enabled, and Jitsi. Socket.IO room eviction does not enforce membership at the meeting provider.

The phase plan tracks work to do. Verify behavior in the current code before marking an item complete.
