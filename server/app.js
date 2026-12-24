import express from 'express';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User, Ball, Prediction, Chat } from './db.js';
import { BUCKETS, scorecard } from './logic.js';
import { MATCH, start, tick, lastBall, nextOver, broadcast } from './game.js';
import { ask, abusive } from './ai.js';

const { MONGO_URI, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD, PORT = 4000 } = process.env;
if (!MONGO_URI || !JWT_SECRET) throw new Error('Set MONGO_URI and JWT_SECRET');
const app = express();
app.use(express.json({ limit: '10kb' }));
if (process.env.CLIENT_ORIGIN) app.use((req, res, next) => { // only needed for local dev
  res.set({ 'Access-Control-Allow-Origin': process.env.CLIENT_ORIGIN, 'Access-Control-Allow-Headers': 'Content-Type, Authorization' });
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

const session = u => ({ token: jwt.sign({ id: u.id, name: u.name, role: u.role }, JWT_SECRET, { expiresIn: '1d' }),
  user: { id: u.id, email: u.email, name: u.name, role: u.role } });
const auth = (req, res, next) => {
  try { req.user = jwt.verify(req.headers.authorization?.split(' ')[1], JWT_SECRET); next(); }
  catch { res.status(401).json({ error: 'Log in first' }); }
};
const admin = (req, res, next) => req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Admin only' });
const text = (v, max = 200) => typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : null;
const bad = (res, error, code = 400) => res.status(code).json({ error });

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.post('/api/auth/signup', async (req, res) => {
  const email = text(req.body?.email)?.toLowerCase(), name = text(req.body?.name, 40), password = text(req.body?.password, 72);
  if (!email?.includes('@') || !name || !password || password.length < 6) return bad(res, 'Valid email, name and 6+ character password needed');
  const u = await User.create({ email, name, hash: await bcrypt.hash(password, 10) }); // role is never taken from the client
  res.status(201).json(session(u));
});
app.post('/api/auth/login', async (req, res) => {
  const u = await User.findOne({ email: text(req.body?.email)?.toLowerCase() || '' });
  if (!u || !(await bcrypt.compare(String(req.body?.password), u.hash))) return bad(res, 'Wrong email or password', 401);
  res.json(session(u));
});

app.param('id', (req, res, next, id) => id === MATCH.id ? next() : bad(res, 'Match not found', 404));
const view = () => ({ ...MATCH, ...scorecard(lastBall()), next: nextOver() });
app.get('/api/matches', (req, res) => res.json([view()]));
app.get('/api/matches/:id', (req, res) => res.json(view()));
app.get('/api/matches/:id/balls', async (req, res) => res.json({
  balls: await Ball.find({ matchId: MATCH.id, seq: { $gt: Number(req.query.since) || 0 } }).sort({ seq: 1 }).lean() }));

app.post('/api/matches/:id/predictions', auth, async (req, res) => {
  const { innings, over, bucket } = req.body || {}, n = nextOver();
  if (!BUCKETS.includes(bucket)) return bad(res, 'Bucket must be 0-5, 6-10 or 11+');
  if (innings !== n.innings || over !== n.over) return bad(res, `Locked. Open over is ${n.over} of innings ${n.innings}`, 409);
  await Prediction.create({ matchId: MATCH.id, user: req.user.id, innings, over, bucket });
  res.status(201).json({ innings, over, bucket });
});
app.get('/api/matches/:id/leaderboard', async (req, res) => {
  const rows = await Prediction.aggregate([
    { $match: { matchId: MATCH.id, points: { $ne: null } } },
    { $group: { _id: '$user', points: { $sum: '$points' } } },
    { $sort: { points: -1, _id: 1 } }, { $limit: 10 },
    { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'u' } }]);
  res.json({ leaderboard: rows.map(r => ({ userId: r._id, name: r.u[0]?.name, points: r.points })) });
});

const hits = new Map();
const limit = (req, res, next) => {
  const now = Date.now(), recent = (hits.get(req.user.id) || []).filter(t => now - t < 10000);
  if (recent.length >= 5) return bad(res, 'Slow down: 5 messages per 10 seconds', 429);
  hits.set(req.user.id, [...recent, now]);
  next();
};
app.get('/api/matches/:id/chat', async (req, res) => res.json({ messages: (await Chat.find({ matchId: MATCH.id }).sort({ at: -1 }).limit(30).lean()).reverse() }));
app.post('/api/matches/:id/chat', auth, limit, async (req, res) => {
  const t = text(req.body?.text);
  if (!t) return bad(res, 'Message must be 1-200 characters');
  if (await abusive(t)) return bad(res, 'Message blocked by moderation', 422);
  const m = await Chat.create({ matchId: MATCH.id, name: req.user.name, text: t, at: Date.now() });
  broadcast(MATCH.id, { type: 'chat', ...m.toObject() });
  res.status(201).json(m);
});
app.post('/api/matches/:id/ask', auth, limit, async (req, res) => {
  const q = text(req.body?.question);
  if (!q) return bad(res, 'Ask a question up to 200 characters');
  res.json({ answer: await ask(MATCH.id, q) });
});
app.post('/api/matches/:id/simulate', auth, admin, async (req, res) => res.json(await tick()));

app.use(express.static(new URL('../client/out', import.meta.url).pathname));
app.use((err, req, res, next) => {
  if (err.code === 11000) return bad(res, 'Already exists (email or prediction)', 409);
  console.error(err);
  bad(res, err.status === 400 ? 'Invalid JSON' : 'Server error', err.status || 500);
});

await mongoose.connect(MONGO_URI);
await Promise.all([User.init(), Ball.init(), Prediction.init()]);
if (ADMIN_EMAIL && ADMIN_PASSWORD) await User.updateOne({ email: ADMIN_EMAIL.toLowerCase() },
  { $set: { role: 'admin', hash: await bcrypt.hash(ADMIN_PASSWORD, 10) }, $setOnInsert: { name: 'Admin' } }, { upsert: true });
const server = app.listen(PORT, () => console.log(`http://localhost:${PORT}`));
await start(server);
