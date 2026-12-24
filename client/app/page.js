'use client';
import { useEffect, useRef, useState } from 'react';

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

const TABS = [['live', 'Live'], ['predict', 'Predict'], ['chat', 'Chat'], ['table', 'Leaders']];
const mark = x => x.wicket ? 'W' : x.extra ? (x.extra === 'wide' ? 'Wd' : 'Nb') : x.offBat;
const Chip = ({ x }) => <span className={`chip ${x.wicket ? 'w' : x.offBat === 6 ? 'six' : x.offBat === 4 ? 'four' : ''}`}>{mark(x)}</span>;

export default function App() {
  const [user, setUser] = useState(null), [tab, setTab] = useState('live');
  const [note, setNote] = useState(''), [answer, setAnswer] = useState(''), [signup, setSignup] = useState(false);
  const { balls, chat, board, status } = useLive();
  const list = useRef(null);
  useEffect(() => { setUser(JSON.parse(localStorage.getItem('user') || 'null')); }, []);
  useEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight; }, [chat, tab]);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(''), 4000); return () => clearTimeout(t); }, [note]);
  const b = balls[0];
  const next = !b ? null : b.end || b.over >= 20 ? { innings: b.innings + 1, over: 1 } : { innings: b.innings, over: b.over + 1 };
  const thisOver = b ? balls.filter(x => x.innings === b.innings && x.over === b.over).reverse() : [];
  const team = b && b.innings % 2 === 0 ? 'Bilaspur Tigers' : 'Indore Falcons';
  const run = async fn => { setNote(''); try { await fn(); } catch (e) { setNote(e.message); } };
  const submit = (e, fn) => { e.preventDefault(); const form = e.target; run(async () => { await fn(Object.fromEntries(new FormData(form))); form.reset(); }); };

  const auth = <form className="card" onSubmit={e => submit(e, async f => {
    const d = await api(`/api/auth/${signup ? 'signup' : 'login'}`, f);
    localStorage.setItem('token', d.token); localStorage.setItem('user', JSON.stringify(d.user)); setUser(d.user);
  })}>
    <h2>{signup ? 'Create your account' : 'Log in to join'}</h2>
    {signup && <input name="name" aria-label="Name" placeholder="Name" required />}
    <input name="email" type="email" aria-label="Email" placeholder="Email" required />
    <input name="password" type="password" aria-label="Password" placeholder="Password" minLength="6" required />
    <button>{signup ? 'Sign up' : 'Log in'}</button>
    <button type="button" className="link" onClick={() => setSignup(!signup)}>{signup ? 'I already have an account' : 'New here? Sign up'}</button>
  </form>;

  return <main data-tab={tab}>
    <nav className="top"><strong>Krik<em>buzz</em></strong>
      <span role="status" className={`pill ${status === 'Live' ? 'on' : ''}`}>{status}</span>
      {user && <button className="link" onClick={() => { localStorage.clear(); setUser(null); }}>Log out</button>}</nav>

    <header className="hero" aria-label="Scoreboard">
      {b ? <>
        <p className="muted">Innings {b.innings} · {team} batting</p>
        <div className="row"><p className="score">{b.score}<span>/{b.wickets}</span></p>
          <dl><div><dt>Overs</dt><dd>{Math.floor(b.legal / 6)}.{b.legal % 6}</dd></div>
            <div><dt>Run rate</dt><dd>{b.legal ? (b.score * 6 / b.legal).toFixed(2) : '0.00'}</dd></div></dl></div>
        <div className="over" aria-label="This over">{thisOver.map(x => <Chip key={x.seq} x={x} />)}</div>
      </> : <p className="muted">Loading the match…</p>}
    </header>

    <div className="tabs" role="group" aria-label="Sections">
      {TABS.map(([id, label]) => <button key={id} className={`tab-${id}`} aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>)}
    </div>

    <div className="grid">
      <section className="p-live"><h2>Ball by ball</h2>
        {!b && <p className="muted">Waiting for the first ball.</p>}
        <ul>{balls.slice(0, 20).map(x => <li key={x.seq} className="ball"><Chip x={x} />
          <p><small>{x.over - 1}.{x.ballNo} · {x.batter}</small>{x.commentary}</p></li>)}</ul></section>

      <div>
        <section className="p-predict">
          {!user ? auth : <>
            <div className="card"><h2>Predict over {next?.over}</h2>
              <p className="muted">10 points if right, 3 if one bucket off.</p>
              <div className="buckets">{['0-5', '6-10', '11+'].map(bucket => <button key={bucket} disabled={!next}
                onClick={() => run(async () => { await api(`${M}/predictions`, { ...next, bucket }); setNote(`Prediction saved: ${bucket} runs`); })}>{bucket}<small>runs</small></button>)}</div></div>
            <form className="card" onSubmit={e => submit(e, async f => setAnswer((await api(`${M}/ask`, f)).answer))}>
              <h2>Ask the match</h2>
              <div className="send"><input name="question" aria-label="Question" placeholder="Who is the top scorer?" required /><button>Ask</button></div>
              <p aria-live="polite">{answer}</p></form>
          </>}
        </section>

        <section className="p-chat"><div className="card"><h2>Fan chat</h2>
          <ul className="chat" ref={list} aria-live="polite">
            {!chat.length && <li className="muted">No messages yet. Say hello.</li>}
            {chat.map(m => <li key={m._id} className={m.name === user?.name ? 'mine' : ''}><small>{m.name}</small>{m.text}</li>)}</ul>
          {user && <form className="send" onSubmit={e => submit(e, f => api(`${M}/chat`, f))}>
            <input name="text" aria-label="Message" placeholder="Cheer your team" maxLength="200" required /><button>Send</button></form>}
        </div>{!user && tab === 'chat' && auth}</section>

        <section className="p-table"><div className="card"><h2>Leaderboard</h2>
          {!board.length && <p className="muted">No points yet. Predict the next over.</p>}
          <ol>{board.map((r, i) => <li key={r.userId} className="rank"><b>{i + 1}</b><span>{r.name}</span><strong>{r.points}</strong></li>)}</ol></div></section>
      </div>
    </div>
    {note && <div className="toast" role="alert">{note}</div>}
  </main>;
}
