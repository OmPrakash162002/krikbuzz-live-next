# Krikbuzz Live (Next.js + Express + MongoDB)

## Run locally
1. Install Node 22.9 or newer and Git.
2. Create a free MongoDB Atlas cluster, add a database user, allow your IP, copy the connection string.
3. Create a Groq API key (optional: without it, template commentary and keyword rules are used). Check the model name in the Groq console.
4. `cd server`, `cp .env.example .env`, fill it in, `npm install`, `npm test`, `npm start`
5. In a second terminal: `cd client`, `npm install`, `npm run dev`, open http://localhost:3000
6. Realtime check: in `server`, `npm run load` (or `npm run load -- wss://your-app.onrender.com`).

## Deploy (one Render web service)
Push to GitHub, create a Web Service from the repo:
- Build: `npm install --prefix server && npm install --prefix client && npm run build --prefix client`
- Start: `npm start --prefix server`
- Add the variables from `.env.example`, except `CLIENT_ORIGIN`. Allow Render's access in Atlas (0.0.0.0/0 is the simple, less strict option).
- Run ONE instance. A sleeping free instance breaks "always live": check the plan's idle rules.

## Architecture
Next.js client (static export) -> Express REST + ws hub (one process) -> MongoDB; Groq for commentary, intent and moderation.

## Walkthrough answers
- **Missed balls:** client keeps the last seq and reconnects with `since`. Server queues live balls while it reads the missed ones from MongoDB, sends those first, then the queue, skipping duplicates.
- **Invented stats:** the LLM only picks an intent for questions; code computes every number. Commentary receives one ball's facts only, but free text can still be wrong, so it is told to avoid numbers and history.
- **100,000 fans:** the single Node process breaks first (fan-out, memory, one instance). Then reconnect storms hitting MongoDB. Fix: Redis pub/sub, a separate simulator worker, several hub instances behind a load balancer, a recent-balls cache, jittered reconnects, batched chat.

## Design assumptions
"3 points for the next one" means an adjacent bucket. Only the next over is open for predictions. Over numbers start at 1.

## Not built yet
Redis scaling (G1), innings summary (G2), push, PWA, voice, API contract tests.
