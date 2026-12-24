# MeetSphere

A community event platform with event registration, real-time group chat, and AI-assisted planning. The repository contains a React frontend and an Express API backed by MongoDB.

## Run locally

Use Node.js 24.x and run `npm ci` from the repository root. The root lockfile installs both workspaces.

1. Copy `backend/.env.example` to `backend/.env`. Set `JWT_SECRET` to a private value and set `MONGO_URI` if you use a MongoDB instance other than the local default. If the connection fails in development, the API tries an in-memory MongoDB instance. Its data is cleared on restart and its first run may download a MongoDB binary.
2. Run `npm run dev` from the root. Wait for `http://127.0.0.1:5000/api/health` to report `ok: true`. The frontend connects to this backend address directly in development. If you use another port, set `REACT_APP_API_BASE` in `frontend/.env.local` before starting the frontend.
3. In a second terminal, run `npm run dev:frontend` from the root and open `http://localhost:3000`.

Run `npm test` from the root for the frontend tests and `npm run build` to create the production frontend in `frontend/build`. Use `npm test --workspace backend` for backend integration tests. If the bundled test MongoDB cannot run, set `TEST_MONGO_URI` to a local test database server before running the suite.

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
