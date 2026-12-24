'use client';
import { useEffect, useState } from 'react';

const BASE = process.env.NEXT_PUBLIC_API_URL || '';
const M = '/api/matches/demo';
async function api(path, body) {
  const token = localStorage.getItem('token');
  const r = await fetch(BASE + path, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) } });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error);
  return data;
}

function useLive() {
  const [balls, setBalls] = useState([]), [chat, setChat] = useState([]), [board, setBoard] = useState([]), [status, setStatus] = useState('Connecting');
  useEffect(() => {
    let ws, timer, dog, seq = null, stopped = false;
    const loadBoard = () => api(`${M}/leaderboard`).then(d => setBoard(d.leaderboard)).catch(() => {});
    const retry = () => {
      clearTimeout(dog); clearTimeout(timer);
      if (ws) { ws.onclose = ws.onmessage = null; ws.close(); }
      if (!stopped) { setStatus('Reconnecting'); timer = setTimeout(connect, 1000 + Math.random() * 1000); }
    };
    const watch = () => { clearTimeout(dog); dog = setTimeout(retry, 8000); }; // catches silent network loss
    async function connect() {
      try {
        if (seq === null) seq = Math.max(0, (await api(M)).lastSeq - 30);
        api(`${M}/chat`).then(d => setChat(d.messages)).catch(() => {});
        loadBoard();
        if (stopped) return;
        ws = new WebSocket(`${(BASE || location.origin).replace(/^http/, 'ws')}/ws?matchId=demo&since=${seq}`);
        ws.onopen = () => setStatus('Live');
        ws.onclose = retry;
        ws.onmessage = e => {
          const m = JSON.parse(e.data); watch();
          if (m.type === 'ball' && m.seq > seq) { seq = m.seq; setBalls(b => [m, ...b].slice(0, 60)); }
          if (m.type === 'commentary') setBalls(b => b.map(x => x.seq === m.seq ? { ...x, commentary: m.text } : x));
          if (m.type === 'chat') setChat(c => [...c, m].slice(-30));
          if (m.type === 'leaderboard') loadBoard();
        };
        watch();
      } catch { retry(); }
    }
    connect();
    return () => { stopped = true; retry(); };
  }, []);
  return { balls, chat, board, status };
}

export default function App() {
  const [user, setUser] = useState(null);
  const [note, setNote] = useState(''), [answer, setAnswer] = useState(''), [signup, setSignup] = useState(false);
  const { balls, chat, board, status } = useLive();
  useEffect(() => { setUser(JSON.parse(localStorage.getItem('user') || 'null')); }, []); // browser only
  const b = balls[0];
  const next = !b ? null : b.end || b.over >= 20 ? { innings: b.innings + 1, over: 1 } : { innings: b.innings, over: b.over + 1 };
  const run = async fn => { setNote(''); try { await fn(); } catch (e) { setNote(e.message); } };
  const submit = (e, fn) => { e.preventDefault(); const form = e.target; run(async () => { await fn(Object.fromEntries(new FormData(form))); form.reset(); }); };
  const mark = x => x.wicket ? 'W' : x.extra ? (x.extra === 'wide' ? 'Wd' : 'Nb') : x.offBat;

  return <main>
    <header className="board" aria-label="Scoreboard">
      <h1>Indore Falcons vs Bilaspur Tigers</h1>
      <p role="status">{status}</p>
      {b ? <>
        <p className="score">{b.score}/{b.wickets}</p>
        <p>Innings {b.innings}, {Math.floor(b.legal / 6)}.{b.legal % 6} overs, run rate {b.legal ? (b.score * 6 / b.legal).toFixed(2) : '0.00'}</p>
        <ol className="over" aria-label="This over">{balls.filter(x => x.innings === b.innings && x.over === b.over).reverse().map(x => <li key={x.seq}>{mark(x)}</li>)}</ol>
      </> : <p>Loading the match…</p>}
    </header>
    <p role="alert">{note}</p>

    {!user ? <form onSubmit={e => submit(e, async f => {
      const d = await api(`/api/auth/${signup ? 'signup' : 'login'}`, f);
      localStorage.setItem('token', d.token); localStorage.setItem('user', JSON.stringify(d.user)); setUser(d.user);
    })}>
      <h2>{signup ? 'Sign up' : 'Log in'} to play and chat</h2>
      {signup && <input name="name" aria-label="Name" placeholder="Name" required />}
      <input name="email" type="email" aria-label="Email" placeholder="Email" required />
      <input name="password" type="password" aria-label="Password" placeholder="Password" minLength="6" required />
      <button>{signup ? 'Sign up' : 'Log in'}</button>
      <button type="button" onClick={() => setSignup(!signup)}>{signup ? 'I have an account' : 'Create account'}</button>
    </form> : <>
      <section>
        <h2>Predict over {next?.over} (innings {next?.innings})</h2>
        {['0-5', '6-10', '11+'].map(bucket => <button key={bucket} disabled={!next}
          onClick={() => run(async () => { await api(`${M}/predictions`, { ...next, bucket }); setNote(`Saved: ${bucket} runs`); })}>{bucket} runs</button>)}
        <button onClick={() => { localStorage.clear(); setUser(null); }}>Log out</button>
      </section>
      <form onSubmit={e => submit(e, async f => setAnswer((await api(`${M}/ask`, f)).answer))}>
        <h2>Ask the match</h2>
        <input name="question" aria-label="Question" placeholder="Who is the top scorer?" required />
        <button>Ask</button><p aria-live="polite">{answer}</p>
      </form>
    </>}

    <section><h2>Ball by ball</h2>
      {!b && <p>Waiting for the first ball.</p>}
      <ul>{balls.slice(0, 12).map(x => <li key={x.seq}><b>{x.over}.{x.ballNo} [{mark(x)}]</b> {x.commentary}</li>)}</ul></section>
    <section><h2>Leaderboard</h2>
      {!board.length && <p>No points yet. Predict the next over.</p>}
      <ol>{board.map(r => <li key={r.userId}>{r.name}: {r.points}</li>)}</ol></section>
    <section><h2>Fan chat</h2>
      {!chat.length && <p>No messages yet.</p>}
      <ul aria-live="polite">{chat.map(m => <li key={m._id}><b>{m.name}:</b> {m.text}</li>)}</ul>
      {user && <form onSubmit={e => submit(e, f => api(`${M}/chat`, f))}>
        <input name="text" aria-label="Message" maxLength="200" required /><button>Send</button></form>}
    </section>
  </main>;
}
