import { WebSocketServer, WebSocket } from "ws";
import { Ball, Prediction } from "./db.js";
import { bucketOf, points } from "./logic.js";
import { comment, template } from "./ai.js";

export const MATCH = { id: "demo", name: "Indore Falcons vs Bilaspur Tigers" };
const TEAMS = [
  "Aarav Sen,Kabir Rao,Vivaan Jain,Reyansh Das,Ishaan Roy,Arjun Nair,Dev Malik,Neel Bose,Yash Gill,Om Kurre,Tej Puri",
  "Rohan Sahu,Manav Dubey,Kunal Verma,Aditya Soni,Harsh Tiwari,Nikhil Patel,Sahil Khan,Ankit Yadav,Varun Shukla,Pranav Lal,Mohit Dewan",
].map((t) => t.split(","));
let last = null,
  wss,
  queue = Promise.resolve();

export const lastBall = () => last;
export const nextOver = () =>
  !last || last.end || last.over >= 20
    ? { innings: (last?.innings || 0) + 1, over: 1 }
    : { innings: last.innings, over: last.over + 1 };

export function broadcast(matchId, msg) {
  const data = JSON.stringify(msg);
  for (const c of wss.clients) {
    if (c.matchId !== matchId || c.readyState !== WebSocket.OPEN) continue;
    if (c.queue && msg.type === "ball") c.queue.push(msg);
    else c.send(data);
  }
}

async function bowl() {
  const prev = last,
    fresh = !prev || prev.end;
  const innings = fresh ? (prev?.innings || 0) + 1 : prev.innings;
  const legalBefore = fresh ? 0 : prev.legal;
  let [s, ns, nextIn] = fresh ? [0, 1, 2] : prev.crease;
  const bat = TEAMS[(innings - 1) % 2],
    field = TEAMS[innings % 2];
  const over = Math.floor(legalBefore / 6) + 1;
  const r = Math.random();
  const extra = r < 0.03 ? "wide" : r < 0.05 ? "noball" : null;
  const wicket = !extra && Math.random() < 0.05;
  const offBat =
    extra || wicket
      ? 0
      : [0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 4, 4, 6][Math.floor(Math.random() * 13)];
  const b = {
    matchId: MATCH.id,
    seq: (prev?.seq || 0) + 1,
    innings,
    over,
    ballNo: (legalBefore % 6) + 1,
    batter: bat[s],
    bowler: field[6 + ((over - 1) % 5)],
    runs: offBat + (extra ? 1 : 0),
    offBat,
    extra,
    wicket,
    score: (fresh ? 0 : prev.score) + offBat + (extra ? 1 : 0),
    wickets: (fresh ? 0 : prev.wickets) + (wicket ? 1 : 0),
    legal: legalBefore + (extra ? 0 : 1),
    at: Date.now(),
  };
  if (wicket) s = nextIn++;
  if (offBat % 2) [s, ns] = [ns, s];
  const overDone = !extra && b.legal % 6 === 0;
  if (overDone) [s, ns] = [ns, s];
  b.crease = [s, ns, nextIn];
  b.end = b.wickets >= 10 || b.legal >= 120;
  b.commentary = template(b);
  last = b; // locks predictions for this over before any await
  try {
    await Ball.create(b);
  } catch (e) {
    last = prev;
    throw e;
  }
  broadcast(MATCH.id, { type: "ball", ...b });

  if (wss.clients.size) comment(b)
    .then(async (text) => {
      if (!text) return;
      await Ball.updateOne(
        { matchId: b.matchId, seq: b.seq },
        { commentary: text },
      );
      broadcast(b.matchId, { type: "commentary", seq: b.seq, text });
    })
    .catch(console.error);
  if (overDone || b.end) await settle(b).catch(console.error);
  return b;
}

async function settle({ matchId, innings, over }) {
  const balls = await Ball.find({ matchId, innings, over }).lean();
  const actual = bucketOf(balls.reduce((t, x) => t + x.runs, 0));
  for (const bucket of ["0-5", "6-10", "11+"])
    await Prediction.updateMany(
      { matchId, innings, over, bucket, points: null },
      { points: points(bucket, actual) },
    );
  broadcast(matchId, { type: "leaderboard" });
}

// serialised so the timer and the admin endpoint can't create the same seq
export const tick = () => {
  const p = queue.then(bowl);
  queue = p.catch(() => {});
  return p;
};

export async function start(server) {
  last = await Ball.findOne({ matchId: MATCH.id }).sort({ seq: -1 }).lean();
  wss = new WebSocketServer({ server, path: "/ws" });
  wss.on("connection", async (ws, req) => {
    const q = new URL(req.url, "http://x").searchParams;
    ws.on("error", console.error);
    ws.matchId = q.get("matchId");
    ws.queue = []; // hold live balls while replaying
    try {
      let sent = Number(q.get("since")) || 0;
      const missed = await Ball.find({
        matchId: ws.matchId,
        seq: { $gt: sent },
      })
        .sort({ seq: 1 })
        .lean();
      for (const b of [...missed, ...ws.queue]) {
        if (b.seq <= sent) continue;
        ws.send(JSON.stringify({ type: "ball", ...b }));
        sent = b.seq;
      }
      ws.queue = null;
    } catch {
      ws.close();
    }
  });
  setInterval(() => tick().catch(console.error), 2000);
}
