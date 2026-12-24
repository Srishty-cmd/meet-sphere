# MeetSphere

A community event platform with event registration, real-time group chat, and AI-assisted planning. The repository contains a React frontend and an Express API backed by MongoDB.

## Run locally

Use Node.js 24.x and run `npm ci` from the repository root. The root lockfile installs both workspaces.

1. Copy `backend/.env.example` to `backend/.env`. Set `JWT_SECRET` to a private value and set `MONGO_URI` if you use a MongoDB instance other than the local default. If the connection fails in development, the API tries an in-memory MongoDB instance. Its data is cleared on restart and its first run may download a MongoDB binary.
2. Run `npm run dev` from the root. Wait for `http://127.0.0.1:5000/api/health` to report `ok: true`. The frontend connects to this backend address directly in development. If you use another port, set `REACT_APP_API_BASE` in `frontend/.env.local` before starting the frontend.
3. In a second terminal, run `npm run dev:frontend` from the root and open `http://localhost:3000`.

Run `npm test` from the root for the frontend smoke test and `npm run build` to create the production frontend in `frontend/build`. Set `REACT_APP_API_BASE` before building if you deploy to a different backend URL. This variable is public and should only contain the backend URL.

## Gemini and demo mode

Event Prep and group chat `@ai` use Gemini. To enable live responses, set `GEMINI_API_KEY` in `backend/.env` and restart the API. `GEMINI_MODEL` defaults to `gemini-2.5-flash`. Keep the API key on the backend.

With the key unset, Event Prep generates a template-based blueprint and group chat returns a demo reply. You can try both features without a Gemini account.
