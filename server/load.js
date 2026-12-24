import WebSocket from 'ws';
const base = process.argv[2] || 'ws://localhost:4000';
const api = base.replace(/^ws/, 'http');
const { lastSeq } = await (await fetch(`${api}/api/matches/demo`)).json();
let count = 0, worst = 0;
for (let i = 0; i < 50; i++) new WebSocket(`${base}/ws?matchId=demo&since=${lastSeq}`).on('message', d => {
  const m = JSON.parse(d);
  if (m.type === 'ball') { count++; worst = Math.max(worst, Date.now() - m.at); }
});
setTimeout(() => { console.log({ received: count, worstMs: worst }); process.exit(); }, 15000);
