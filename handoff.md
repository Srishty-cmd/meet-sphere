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

## Phase 2 progress

| Capability | Access |
| --- | --- |
| Read the event catalog | Public event details and participant counts |
| Create events | Core and admins |
| Edit or delete an event, view its roster, or remove attendees | Core organizer of that event or admin |
| Read or send group messages, upload or download attachments | Current group member |
| Create groups | Core and admins |
| Remove group members or delete group messages | Core organizer of that group or admin |

Verified HTTP permissions, authenticated attachment download and deletion, and Socket.IO access revocation against the local MongoDB service using `TEST_MONGO_URI`. The frontend smoke test and production build also passed. The bundled MongoDB binary failed to start on this Windows machine, so that fallback was not verified.

Attachments use the authenticated message attachment route. The public `/uploads` endpoint is retired. Legacy files are supported when their stored filename resolves safely within the upload directory. Use `GROUP_UPLOAD_DIR` to set a different private storage directory. Cloud persistence remains deployment work. Group membership is open to signed-in users, so removal ends the current access and a subsequent join restores it.

## Next phase and known gaps

1. Finish request validation and rate limits for authentication and AI usage. Add integration coverage for the new boundaries.
2. Phase 3 covers event joins, chat history synchronization after reconnects, and saved prep behavior. Phase 4 covers CI, persistent storage, deployment, and a live smoke check. Phase 5 covers recruiter documentation and the demo walkthrough.

The phase plan tracks work to do. Verify behavior in the current code before marking an item complete.
