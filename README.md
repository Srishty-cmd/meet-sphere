# MeetSphere

MeetSphere gives campus clubs and community organizers one place to publish events, track registrations, and coordinate with volunteers. Organizers can save an event blueprint, attendees can register, and group members can chat and share private attachments.

## Try the local demo

With Node.js 24.x and a local MongoDB service running, run this from the repository root:

```sh
npm ci
npm run build
npm run demo:local
```

Open the URL printed in the terminal, normally `http://127.0.0.1:5055/login`. The launcher prints six accounts with generated passwords unless configured through DEMO_PASSWORD or individual DEMO_<ROLE>_PASSWORD entries in backend/.env.demo.local (ADMIN, CORE, CORE_RAHUL, CORE_PRIYA, VOLUNTEER, PARTICIPANT). It binds to loopback, uses a fresh local database, and enables template-based Event Prep without a Gemini key. Stop it with Ctrl+C to clean up the session. Use `DEMO_PORT` if port 5055 is occupied or `DEMO_MONGO_PORT` if local MongoDB uses another port.

| Sign in as | Try this |
| --- | --- |
| `admin@example.test` | View the roster for an event owned by another organizer. |
| `organizer@example.test` | Open **Campus Tech Talk** on the dashboard, generate or open a linked plan in Event Prep, and check the attendee roster. |
| `rahul@example.test` or `priya@example.test` | Request access to Campus Tech Talk from Explore Events. |
| `attendee@example.test` | Join **Campus Tech Talk** from the dashboard, then join **Tech Talk planning** and send the organizer a message. |
| `volunteer@example.test` | Read the shared Event Prep plan and coordinate in the planning group. |

Use separate browser profiles or a normal and private window to see chat update for two signed-in users. The [walkthrough and interview notes](docs/demo.md) cover the flow in about 90 seconds. The demo runs locally.

## Screenshots

| Landing | Event catalog |
| --- | --- |
| ![Landing page](docs/assets/landing.jpg) | ![Event catalog](docs/assets/event-catalog.jpg) |

| Group chat | Saved Event Prep |
| --- | --- |
| ![Group chat](docs/assets/group-chat.jpg) | ![Saved Event Prep](docs/assets/saved-event-prep.jpg) |

## Architecture

```mermaid
flowchart LR
  Browser[React browser client] -->|REST| API[Express API]
  Browser <-->|Socket.IO| Chat[Authenticated group rooms]
  API --> Mongo[(MongoDB)]
  Chat --> Mongo
  API --> GridFS[Private GridFS attachments]
  GridFS --- Mongo
  API --> Gemini[Optional Gemini provider]
  Browser -. Video meeting .-> Jitsi[Jitsi]
```

- **Admin overview.** Open the Admin portal on port 3001 and sign in. Use Ctrl+K to search users and events. The overview refreshes every minute while visible by default. The six totals reflect all current records. Attendance counts checked-in participants divided by registered participants at completed events. Pending requests include Core and volunteer applications. Select a statistic to open the directory or filter the event table.
- **Keyboard navigation.** Tab to Skip to content to bypass the Admin sidebar. Use Ctrl+K or Command+K to search users and events. Escape closes the mobile menu or account panel and returns focus to its button. Selecting a dashboard event statistic moves focus to the filtered event list. The overview loading cards respect reduced motion.
- **Admin settings.** Save your default registration range, overview refresh interval, bell badge and unread-only inbox under Settings. These preferences follow your account. Update platform reminders separately to change the lead time for everyone with a registered or saved event. The default is 24 hours. Shortening the window leaves existing notifications intact.
- **Activity log.** Search titles, actions and actor names, then filter by category and inclusive UTC dates. Apply filters to refresh the list. Export page downloads up to 20 visible records as JSON. Admin actions includes account changes and new records with the admin role captured at the time of the action. Older event actions lack role history.
- **Admin analytics.** Open Analytics and choose a rolling period or inclusive custom UTC dates, then optionally select one event. Comparisons cover the preceding period of equal length. New users appear only for all events. Bookings count dated admissions and promotions even if someone later leaves. Older undated registrations still count on completed event rosters. Completion, categories and ratings use event start dates. Hours use verification dates. The CSV includes trends and volunteer names. The PDF summarizes totals and ratings. Keep downloads private.
- **Teams and approvals.** In Admin, open Teams & approvals to search events and people, filter applications by role, review escalations, monitor ownership offers, and find teams with missing, suspended or ineligible owners. The Pending count includes escalations. Select a row to review that team. Owner issues lets an administrator take ownership with a recorded reason. Under Decisions, filter approvals, rejections and removals. Earlier records may contain only the last known membership state.
- **Requesting help.** A Core Member or Volunteer with a pending application can open Ask an admin for help on the event card and submit one note. Only the applicant and admins can read that note. The owner can still review the application. Escalating never grants membership. The new Admin queue directs routine decisions to organizers and lets an admin intervene for an escalation or unavailable owner. Existing event-level admin controls remain available.
- **Admin events.** Open Events to search by event, organizer or venue. Category, local start dates and status narrow the table. Select the title to edit details. Under Team, offer ownership to an approved Core Member. The current organizer stays in control until the recipient accepts. Under Attendance, check tickets and review or remove registrations and waitlist entries. Report downloads a CSV with attendee names, emails and check-in status. Keep these files private.
- **Cancellation and archiving.** Admins can cancel upcoming or live events with a reason shared through the inbox with affected attendees and team members. Cancellation closes registration and releases schedule conflicts. The Admin overview excludes cancelled bookings from current registration totals. The original roster and historical daily counts remain available. Completed and cancelled events can be archived. Archived event details, team and roster are read-only. Completed events retain feedback and certificate eligibility. Neither action has an undo control.
- **User management.** In Admin, open Users to search, filter by role or status, and sort by name, signup date or role. Export CSV includes all matching pages. Choose a name to review event participation, verified volunteer hours and recent activity. Confirm changes to another account's role or suspension status in the profile drawer. Access changes end sessions and require a new login. Suspension preserves existing bookings. A suspended account cannot take an open waitlist seat. Transfer owned events before removing organizer access and resolve ongoing or upcoming bookings and waitlist entries before moving a participant to another role. Admins cannot change their own access.
- **Registration trends.** The 7, 30 and 90 day ranges apply to the trend chart. UTC daily counts start with the overview release. They count successful new participant registrations and promotions once, excluding retries and waitlist entries. Departures leave the historical count intact. Deleting an event deletes its daily counts. Existing bookings without a timestamp appear only in the current roster totals.
- **Registration.** Participants can join multiple events. Start times use the browser's local time and are stored in UTC. Duration defaults to 120 minutes. Legacy events at midnight UTC without a duration count as all-day events. Back-to-back events are allowed. Overlapping registrations are blocked, including when a waitlist seat opens. A conflicting waitlist entry expires with a notice and the next person is considered. Existing single-event registrations remain valid.
- **Participant Dashboard.** My calendar shows upcoming and ongoing registrations and waitlist places in start order. Add to calendar downloads an ICS file. Save event bookmarks an event without reserving a seat. The API checks every minute for registered or saved events starting within the configured reminder window and adds one reminder per event start to the inbox. History shows completed registrations and check-in status.
- **Feedback.** After an event ends, checked-in participants can submit one rating with an optional comment from History. Names are hidden by default. Event owners and admins can view results on Dashboard. With Gemini enabled, requesting analysis sends up to 50 ratings and comment excerpts without account names. Otherwise a local summary counts positive, neutral and negative ratings.
- **Admin feedback.** Open Feedback to browse completed events. Pick an event to analyze its responses. Click a star row to filter the comments and click it again to clear. The average, distribution and analysis cover all ratings for that event.
- **Admin certificate register.** Open Certificates and search by recipient, event or verification code. Filter by type or download status and use Verify to check the original issue details. Only recipients can download their PDF. The register counts successful PDF generation requests from this release onward. Earlier downloads and whether someone saved a file are unknown.
- **Certificates.** Open Profile after an event ends to issue and download your PDF. Participants need check-in, volunteers need completed work with verified hours, and organizers need ownership or approved Core membership. Each certificate records the name and event at issue time. Anyone with the verification link can see the recipient name, event, date, type and code. For phone scans set CERTIFICATE_PUBLIC_ORIGIN on the backend to the reachable origin serving /api, then download the PDF again. By default verification uses RENDER_EXTERNAL_URL or localhost. EVENT_TIMEZONE defaults to Asia/Kolkata for the printed date.
- **Chat.** REST loads persisted history and Socket.IO delivers updates. On reconnect, the client merges both streams by message ID and applies deletions. The server checks membership before serving chat history or attachments.
- **Planning.** Staff can generate and save plans. Volunteers can read shared plans. Gemini requests stay on the backend, and local templates make the planning flow reproducible offline aside from application dependencies.

## Run locally

Use Node.js 24.x and run `npm ci` from the repository root. The root lockfile installs both workspaces.

1. Copy `backend/.env.example` to `backend/.env`. Set `JWT_SECRET` to a private value and set `MONGO_URI` if you use a MongoDB instance other than the local default. If the connection fails in development, the API tries an in-memory MongoDB instance. Its data is cleared on restart and its first run may download a MongoDB binary.
2. Run `npm run dev` from the root. Wait for `http://127.0.0.1:5000/api/health` to report `ok: true`. The frontend connects to this backend address directly in development. If you use another port, set `REACT_APP_API_BASE` in `frontend/.env.local` before starting the frontend.
3. In a second terminal, run `npm run dev:frontend` from the root and open `http://localhost:3000`.

Run `npm test` from the root for the frontend tests and `npm run build` to create the production frontend in `frontend/build`. Use `npm test --workspace backend` for backend integration tests. If the bundled test MongoDB cannot run, set `TEST_MONGO_URI` to a local test database server before running the suite.

## Run four role frontends locally

With Node.js 24, run `npm ci` once at the repository root. Start MongoDB and run `npm run dev` once at the root for the shared API on port 5000. Keep that terminal open. Start any combination of these frontends, one per additional terminal, from the repository root.

| Role | Command | Login |
| --- | --- | --- |
| Admin | `npm --prefix admin start` | http://localhost:3001/login |
| Core Member | `npm --prefix core start` | http://localhost:3002/login |
| Volunteer | `npm --prefix volunteer start` | http://localhost:3003/login |
| Participant | `npm --prefix participant start` | http://localhost:3004/login |

You can also run `npm start` inside each folder. Use localhost as shown. Separate ports keep sessions independent in the same browser. Press Ctrl+C in a terminal to stop that frontend. Port 3000 is optional.

Each folder has its own entry point and launcher. The apps share React components in `frontend/src` and proxy API and Socket.IO traffic to the same local backend. The login form checks the account role and the server enforces permissions. Only volunteers and participants can sign up. Use accounts from the development database. The standalone demo on port 5055 uses a separate database.

## Try event team approvals

Use two independent browser profiles on port 3002 with two Core accounts, or two profiles in the demo on port 5055. Stay on the same server for both sessions.

1. Create an event as the organizer. Open **My Events** and expand **Manage team**.
2. In the other session select **Explore Events**, choose **Request to join**, describe how you can help and send the request. Follow it in **My Requests**.
3. The owner can approve or decline with an optional reason. An admin can also review requests. Approved collaborators see the team, tasks and analytics in **My Collaborations**. The owner or admin can separately enable editing of event details or remove a collaborator.
4. Applicants can cancel, leave or reapply. Only the latest request per person is retained. Live alerts reach the owner and applicant while connected. The dashboard reloads status on reconnect.

Team approval never consumes a participant seat. Existing Core registrations remain attendance records only. Event deletion, check-in, roster access and approving Core requests remain limited to the owner and admins. Existing public chat groups are independent of event teams.

## Event operations

### Chatbox

New events get three channels. Opening Chatbox provisions missing channels for older events. Community groups remain independent. Team channels derive access from the current event, so no extra group signup is needed.

| Channel | Readers | Publishers |
| --- | --- | --- |
| Event team | Owner, admins, approved Core and volunteers | All readers |
| Core team | Owner, admins and approved Core | All readers |
| Announcements | Event team and registered participants | Owner, admins and approved Core |

Owners and admins can pin messages. Open the channel to mark messages as read. Use Refresh to update unread counts on the group list. The existing video and AI controls are available in team chats. Jitsi has its own admission controls.

### Volunteer workflow

1. On port 3003, open **Explore Events**, apply and check **My Applications**. Contact details are shared with the owner, admins and authorized coordinators.
2. On port 3002, use **Manage team** to review applications. Grant **Allow coordination** to an approved Core Member for volunteer review, departments and tasks. **Allow editing** separately grants event detail changes.
3. Open **Open work board** and expand **Departments and new tasks**. Add departments, set a deadline and priority, and assign a task. Leave it unassigned if recruitment is still open. Accepted Event Prep suggestions can supply task titles.
4. Volunteers open **Approved Events** and **My tasks and hours**. Start the task and submit work with hours. A coordinator can verify completion or request changes. Only verified hours count. Reassigning unfinished work clears the previous submission.
5. The server checks overdue tasks every minute. Use the board for progress and skill suggestions. Without Gemini this uses local matching. When configured, Gemini receives task metadata and volunteer skills. It does not receive contact details through this feature. Suggestions never change assignments.

### Transfers, history and notifications

The owner or admin offers ownership from the work board to an approved Core Member. The recipient opens **Review ownership offer** from My Collaborations and accepts or declines. Until acceptance, the current owner stays in control. A former Core owner becomes a read-only collaborator. Admin recovery takes immediate ownership with a recorded reason, then the admin can offer ownership to a new organizer.

Open Dashboard **Notifications** for the latest 100 personal updates and read status. Event activity is on the work board. Admins can view and export the platform activity log as JSON. Only activity since this feature was installed is recorded.

## Deploy on Render

The [Render Blueprint](render.yaml) builds the frontend from the root workspace and serves it from the same Node service as the API and Socket.IO. `REACT_APP_API_BASE` can be left unset for this layout. For a separate static frontend, set `REACT_APP_API_BASE` to the HTTPS API origin before building, and add the frontend URL to the API's `FRONTEND_ORIGINS`.

1. Point the Render service or a preview at the branch you intend to deploy. If updating an existing service manually, use the build command, start command, and health path from `render.yaml`. Run the commands from the repository root.
2. Configure `MONGO_URI` for a persistent MongoDB database and set a private, randomly generated `JWT_SECRET` in the Render dashboard. Set `SERVE_FRONTEND=true` for the same-origin layout. Optionally set `GEMINI_API_KEY` on the backend.
3. Render's public service URL is allowed automatically. Set `FRONTEND_ORIGINS` to a comma-separated list of extra browser origins for custom domains or split hosting. Set `TRUST_PROXY_HOPS` only after verifying the fixed trusted proxy path in your service.
4. After deployment, set `SMOKE_URL` to the frontend URL and run `npm run smoke:deploy`. Set `SMOKE_API_URL` if the API is on a different origin, and `SMOKE_REVISION` to the full commit SHA to check that the endpoint is serving the intended revision. This check uses no user credentials and writes no application data.

Production attachments use MongoDB GridFS by default. The local filesystem stages files during validation, while authenticated downloads read persisted files from MongoDB. Existing disk-backed attachments still work on a server that has those files. Copy or migrate old files before retiring their storage. `GROUP_UPLOAD_STORAGE=disk` requires a persistent private filesystem in production.

The CI workflow builds the frontend, prunes development dependencies, and runs a production-mode smoke test against a temporary database. It verifies that an uploaded attachment remains downloadable after the API restarts. To repeat it locally, run `npm run build` and then `npm run smoke:production` with `TEST_MONGO_URI` set to a test MongoDB server.

## Gemini and demo mode

Event Prep and group chat `@ai` use Gemini. To enable live responses, set `GEMINI_API_KEY` in `backend/.env` and restart the API. `GEMINI_MODEL` defaults to `gemini-2.5-flash`. Keep the API key on the backend.

With the key unset, Event Prep generates a template-based blueprint and group chat returns a demo reply. You can try both features without a Gemini account.

## Verification and limitations

GitHub Actions runs the backend and frontend test suites, builds the frontend, checks runtime dependencies, and verifies attachment downloads after a production-mode API restart. `npm audit` also includes the older Create React App development toolchain. Chat reconnects currently reload the full history, and rate-limit counts are local to one API process. Jitsi meeting admission is handled separately from MeetSphere group membership.
