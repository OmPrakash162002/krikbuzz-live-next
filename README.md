# Krikbuzz Live 🏏

A real-time cricket match centre: live ball-by-ball scores, over predictions, a leaderboard, fan chat and "Ask the match".

**Live demo:** https://your-app.onrender.com
The free server may take about a minute to wake up.

## Features
- Email/password auth with `fan` and `admin` roles, enforced on the server
- A simulated match (id `demo`) with a ball every 2 seconds, looping forever
- Live updates over WebSocket, with replay of missed balls on reconnect
- Over predictions (`0-5`, `6-10`, `11+`): 10 points if right, 3 if one bucket off
- Fan chat with a limit of 5 messages per 10 seconds and moderation (HTTP 422)
- AI commentary and "Ask the match" using Groq
- Mobile-first UI that also works on large screens

## How to test
1. Open the live link. The score updates without refreshing.
2. Sign up, then open **Predict** and pick a bucket for the next over.
3. After that over ends, check **Leaders**.
4. Send a chat message. Sending more than 5 in 10 seconds is rejected.
5. Ask "Who is the top scorer?" and "Who will win?". The second should be refused.
6. Turn your network off for a few seconds, then on. Missed balls are replayed.

## Tech stack
Next.js (static export), Express, `ws`, MongoDB, Groq. Express serves the UI, API and WebSocket from one service.

## API
| Method | Path | Notes |
|---|---|---|
| GET | `/api/health` | `{ "status": "ok" }` |
| POST | `/api/auth/signup` | `{ email, password, name }`, password 6+ characters |
| POST | `/api/auth/login` | `{ email, password }` |
| GET | `/api/matches` | Match list and score |
| GET | `/api/matches/demo` | Score and the `next` over open for prediction |
| GET | `/api/matches/demo/balls?since=<seq>` | Balls after `seq` |
| POST | `/api/matches/demo/predictions` | `{ innings, over, bucket }`, login required |
| GET | `/api/matches/demo/leaderboard` | Top 10 |
| GET, POST | `/api/matches/demo/chat` | POST `{ text }` needs login |
| POST | `/api/matches/demo/ask` | `{ question }`, login required |
| POST | `/api/matches/demo/simulate` | Admin only, bowls one ball |
| WS | `/ws?matchId=demo&since=<seq>` | Ball messages with increasing `seq` |

Send the token as `Authorization: Bearer <token>`. Over numbers start at 1, and only the `next` over accepts predictions.

## Test accounts
**Admin**
- Email: `om@example.com`
- Password: `Omkrick`

**Fan:** click **New here? Sign up** and create any account.

The admin can bowl a ball manually:

```bash
# 1. Log in and copy the token from the response
curl -X POST https://your-app.onrender.com/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"om@example.com","password":"Omkrick"}'

# 2. Bowl one ball
curl -X POST https://your-app.onrender.com/api/matches/demo/simulate \
  -H "Authorization: Bearer <token>"
```

These commands are for Git Bash, macOS or Linux.

## Run on your system
**You need:** Node.js 22.9+, Git, and MongoDB (local or a free Atlas cluster). A Groq API key is optional.

**1. Clone the project**
```bash
git clone <your-repo-url>
cd <repo-folder>
```

**2. Set up the backend**
```bash
cd server
npm install
cp .env.example .env    # Windows Command Prompt: copy .env.example .env
```

Fill in `server/.env`:
```
MONGO_URI=mongodb://127.0.0.1:27017/krikbuzz
JWT_SECRET=any_long_random_string
ADMIN_EMAIL=om@example.com
ADMIN_PASSWORD=Omkrick
GROQ_API_KEY=
GROQ_MODEL=openai/gpt-oss-20b
PORT=4000
CLIENT_ORIGIN=http://localhost:3000
```
For Atlas, use your connection string as `MONGO_URI`.

```bash
npm start
```

**3. Start the frontend** (in a second terminal, from the project root)
```bash
cd client
npm install
npm run dev
```

Open http://localhost:3000.

**4. Run the tests** (from `server`)
```bash
npm test            # unit tests
npm run contract    # end-to-end checks, server must be running
```

## Design decisions
- **Missed balls:** the client sends its last `seq`. The server holds new balls while it replays the missed ones, then sends them in order.
- **No invented stats:** for questions, the AI only picks the question type. The numbers come from the database.
- **Commentary never blocks the feed:** a template line is sent first and replaced if the AI replies.

## Known limitations
- Groq's free limits mean many balls keep the template commentary.
- The app runs as one server instance. At large scale it would need Redis pub/sub and several WebSocket servers.
- No innings summary, push notifications, offline mode or voice input yet.