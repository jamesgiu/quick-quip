import React, { useEffect, useReducer, useRef, useState } from 'react';
import { Answer, DEFAULT_CHALLENGE_SECONDS, MAX_CHALLENGE_SECONDS, MIN_CHALLENGE_SECONDS, gameReducer, initialGame, useChallengeExpiry } from './game';
import { randomAvatar } from './avatars';
import { extractAnswers, validateWithGemini } from './validation';
import { useSound } from './sound';
import './App.css';

type SpeechResult = { isFinal: boolean; 0: { transcript: string } };
type SpeechEvent = { resultIndex: number; results: ArrayLike<SpeechResult> };
type SpeechRecognitionInstance = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type SpeechWindow = Window & { SpeechRecognition?: new () => SpeechRecognitionInstance; webkitSpeechRecognition?: new () => SpeechRecognitionInstance };

const colors = ['peach', 'lavender', 'mint', 'yellow', 'blue', 'pink'];

type Theme = 'light' | 'dark';
const THEME_KEY = 'quick-quip-theme';

function initialTheme(): Theme {
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch { /* Storage can be unavailable in private browsing. */ }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function Hourglass({ remaining, duration }: { remaining: number; duration: number }) {
  const fraction = Math.max(0, Math.min(1, remaining / duration));
  const topHeight = 37 * fraction;
  const bottomHeight = 37 * (1 - fraction);
  return <div className={`timer ${remaining <= 10 ? 'urgent' : ''}`} role="timer" aria-label={`${remaining} seconds remaining`}>
    <div className="hourglass-wrap" aria-hidden="true"><svg className="hourglass" viewBox="0 0 84 120" fill="none">
      <defs><clipPath id="hourglass-top"><path d="M16 12H68C68 33 56 46 42 57C28 46 16 33 16 12Z" /></clipPath><clipPath id="hourglass-bottom"><path d="M42 63C56 74 68 87 68 108H16C16 87 28 74 42 63Z" /></clipPath></defs>
      <path d="M16 12H68C68 33 56 46 42 60C28 46 16 33 16 12ZM42 60C56 74 68 87 68 108H16C16 87 28 74 42 60Z" fill="#fff9ff" stroke="#4233a4" strokeWidth="4" strokeLinejoin="round" />
      <rect x="16" y={49 - topHeight} width="52" height={topHeight + 8} fill="#ffb442" clipPath="url(#hourglass-top)" />
      <rect x="16" y={108 - bottomHeight} width="52" height={bottomHeight} fill="#ffb442" clipPath="url(#hourglass-bottom)" />
      {fraction > 0 && <path className="sand-stream" d="M42 60V98" stroke="#ffb442" strokeWidth="2" strokeDasharray="3 4" />}
      <path d="M12 10H72M12 110H72" stroke="#4233a4" strokeWidth="7" strokeLinecap="round" />
      <path d="M23 18V25" stroke="white" strokeWidth="3" strokeLinecap="round" opacity=".8" />
    </svg><span className="timer-spark timer-spark-one">✦</span><span className="timer-spark timer-spark-two">✧</span></div>
    <div className="timer-copy"><span>TIME LEFT</span><strong>{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</strong><small>YOU’VE GOT THIS!</small></div>
  </div>;
}

function Confetti() {
  return <div className="confetti" aria-hidden="true">{Array.from({ length: 36 }, (_, index) => <i key={index} style={{ left: `${(index * 37 + 7) % 100}%`, animationDelay: `${(index % 9) * 0.1}s`, backgroundColor: ['#ff6fc8', '#ffca47', '#9d8aff', '#72e0d1', '#fff'][index % 5], transform: `rotate(${index * 37}deg)` }} />)}</div>;
}

function App() {
  const [game, dispatch] = useReducer(gameReducer, undefined, initialGame);
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [name, setName] = useState('');
  const [categoryMode, setCategoryMode] = useState<'built-in' | 'custom'>('built-in');
  const [customCategory, setCustomCategory] = useState('');
  const [customRules, setCustomRules] = useState('');
  const [customAliases, setCustomAliases] = useState('');
  const [duration, setDuration] = useState(String(DEFAULT_CHALLENGE_SECONDS));
  const [bid, setBid] = useState(1);
  const [input, setInput] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [mode, setMode] = useState<'manual' | 'ai'>('manual');
  const [apiKey, setApiKey] = useState('');
  const [validating, setValidating] = useState(false);
  const [listening, setListening] = useState(false);
  const [speechMessage, setSpeechMessage] = useState('');
  const [now, setNow] = useState(Date.now());
  const [countdownEnd, setCountdownEnd] = useState<number | null>(null);
  const recognition = useRef<SpeechRecognitionInstance | null>(null);
  const attempted = useRef(new Set<string>());
  const activePhase = useRef(game.phase);
  activePhase.current = game.phase;
  useChallengeExpiry(game, dispatch);

  const isSetup = game.phase === 'WAITING_FOR_PLAYERS' || game.phase === 'READY';
  const currentPlayer = game.players.find(player => player.id === game.currentTurnId);
  const leader = game.players.find(player => player.id === game.currentBidderId);
  const accepted = game.answers.filter(answer => answer.decision === 'ACCEPT').length;
  const remaining = game.challengeDeadline === null ? 0 : Math.max(0, Math.ceil((game.challengeDeadline - Date.now()) / 1000));
  const countdown = countdownEnd === null ? null : Math.max(1, Math.ceil((countdownEnd - now) / 1000));
  const sound = useSound(game.phase === 'BIDDING' || game.phase === 'CHALLENGE_READY' || game.phase === 'ANSWER_CHALLENGE');
  const playSound = sound.play;
  const previousAudio = useRef({ phase: game.phase, countdown, accepted: 0 });
  const Speech = (window as SpeechWindow).SpeechRecognition || (window as SpeechWindow).webkitSpeechRecognition;
  const durationSeconds = Number(duration);
  const validDuration = duration.trim() !== '' && Number.isSafeInteger(durationSeconds) && durationSeconds >= MIN_CHALLENGE_SECONDS && durationSeconds <= MAX_CHALLENGE_SECONDS;
  const aliases = customAliases.split(/[,\n]+/).map(alias => alias.trim()).filter(Boolean);
  const validCategory = categoryMode === 'built-in' || (customCategory.trim().length > 0 && aliases.length <= 20 && aliases.every(alias => alias.length <= 100));

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { window.localStorage.setItem(THEME_KEY, theme); } catch { /* Keep the toggle usable without storage. */ }
  }, [theme]);

  useEffect(() => {
    const previous = previousAudio.current;
    if (countdown !== null && countdown !== previous.countdown) playSound('tick');
    if (game.phase !== previous.phase) {
      if (game.phase === 'ANSWER_CHALLENGE') playSound('start');
      if (game.phase === 'ROUND_COMPLETE') playSound(game.result?.success ? 'success' : 'end');
    } else if (game.phase === 'ANSWER_CHALLENGE' && accepted > previous.accepted) playSound('tick');
    previousAudio.current = { phase: game.phase, countdown, accepted };
  }, [game.phase, game.result, countdown, accepted, playSound]);

  useEffect(() => { setBid(game.currentBid + 1); }, [game.currentBid, game.round]);
  useEffect(() => {
    if (game.phase !== 'CHALLENGE_READY' || countdownEnd === null) return;
    const update = window.setInterval(() => setNow(Date.now()), 100);
    const start = window.setTimeout(() => {
      setCountdownEnd(null);
      dispatch({ type: 'START_CHALLENGE' });
    }, Math.max(0, countdownEnd - Date.now()));
    return () => { window.clearInterval(update); window.clearTimeout(start); };
  }, [game.phase, countdownEnd]);
  useEffect(() => {
    if (game.phase !== 'ANSWER_CHALLENGE') return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [game.phase, game.challengeDeadline]);
  useEffect(() => {
    if (game.phase !== 'ANSWER_CHALLENGE' && recognition.current) {
      recognition.current.onend = null;
      recognition.current.stop();
      recognition.current = null;
      setListening(false);
    }
  }, [game.phase]);
  useEffect(() => () => { if (recognition.current) { recognition.current.onend = null; recognition.current.stop(); } }, []);

  useEffect(() => {
    if (game.phase !== 'ANSWER_CHALLENGE' || mode !== 'ai' || !apiKey.trim() || !game.category || validating) return;
    const next = game.answers.find(answer => answer.decision === 'REVIEW' && !attempted.current.has(answer.id));
    if (!next) return;
    attempted.current.add(next.id);
    setValidating(true);
    validateWithGemini(apiKey, game.category, next.text, game.answers).then(result => {
      dispatch({ type: 'VALIDATION_RESULT', id: next.id, ...result });
    }).finally(() => setValidating(false));
  }, [game, mode, apiKey, validating]);

  const addPlayer = (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    if (game.players.some(player => player.name.toLowerCase() === name.trim().replace(/\s+/g, ' ').toLowerCase())) return;
    dispatch({ type: 'ADD_PLAYER', name, avatar: randomAvatar(game.players.map(player => player.avatar)) });
    setName('');
  };
  const submitAnswers = (text: string) => {
    const answers = extractAnswers(text);
    if (answers.length) dispatch({ type: 'SUBMIT_ANSWERS', answers });
  };
  const toggleMic = () => {
    if (recognition.current) {
      recognition.current.stop();
      recognition.current = null;
      setListening(false);
      return;
    }
    if (!Speech) { setSpeechMessage('Voice input isn’t available in this browser. You can type answers instead.'); return; }
    const mic = new Speech();
    mic.continuous = true;
    mic.interimResults = false;
    mic.lang = 'en-US';
    mic.onresult = event => {
      if (activePhase.current !== 'ANSWER_CHALLENGE') return;
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) submitAnswers(event.results[i][0].transcript);
      }
    };
    mic.onerror = event => { setSpeechMessage(`Microphone: ${event.error}. You can still type answers.`); setListening(false); recognition.current = null; };
    mic.onend = () => { setListening(false); recognition.current = null; };
    try { mic.start(); recognition.current = mic; setListening(true); setSpeechMessage('Listening! Pause between answers or say them one at a time.'); }
    catch { setSpeechMessage('Couldn’t start the microphone. Check your browser permissions.'); }
  };
  const review = (answer: Answer, decision: 'ACCEPT' | 'REJECT') => dispatch({ type: 'REVIEW_ANSWER', id: answer.id, decision });

  return (
    <div className="app-shell">
      <header className="topbar wrap">
        <a className="brand" href="." aria-label="Quick Quip home"><img className="brand-icon" src={`${process.env.PUBLIC_URL}/icon.svg`} alt="" /><span className="brand-word">quick<span>quip</span><i>.</i></span></a>
        <nav className="hud" aria-label="Game information">
          <details className="hud-menu"><summary>✦ <span>How to play</span></summary><section className="side-card how-card"><div className="side-heading"><span>THE LOWDOWN</span><span>✳</span></div><h2>Big bids.<br /><em>Quick quips.</em></h2><p>One screen, all your friends, and a whole lot of confidence.</p><div className="how-step"><span>01</span><div><b>Get a category</b><small>Something everyone can have a go at.</small></div></div><div className="how-step"><span>02</span><div><b>Bid or pass</b><small>Keep raising the stakes until one player remains.</small></div></div><div className="how-step"><span>03</span><div><b>Prove it</b><small>Name your answers before time runs out.</small></div></div><div className="side-footer">SIMPLE, RIGHT? <span>↗</span></div></section></details>
          <details className="hud-menu"><summary>♛ <span>Scores</span> <b>{game.players.length}</b></summary><section className="side-card scoreboard"><div className="side-heading"><span>THE SCOREBOARD</span><span>✦</span></div><h2>Good company<span className="accent-dot">.</span></h2>{game.players.length ? <div className="score-list">{game.players.map((player, index) => <div className="score-row" key={player.id}><span className={`avatar ${colors[index % colors.length]}`} aria-hidden="true">{player.avatar}</span><div><b>{player.name}</b><small>{game.phase === 'BIDDING' && player.id === game.currentTurnId ? '● CURRENT TURN' : game.phase === 'BIDDING' && player.passed ? 'PASSED' : game.phase === 'BIDDING' && player.id === game.currentBidderId ? 'HIGH BIDDER' : 'PLAYER'}</small></div><strong>{player.score}</strong></div>)}</div> : <div className="score-empty"><span>✺</span><p>The gang’s all here...<br />almost.</p></div>}<div className="score-bottom"><span>POINTS MAKE BRAGGING RIGHTS</span><span>↗</span></div></section></details>
          <button type="button" className="theme-toggle sound-toggle" aria-label="Sound and music" aria-pressed={sound.enabled} title={sound.enabled ? 'Mute sound and music' : 'Enable sound and music'} onClick={sound.toggle}><span aria-hidden="true">{sound.enabled ? '🔊' : '🔇'}</span></button>
          <button type="button" className="theme-toggle" aria-label="Dark mode" aria-pressed={theme === 'dark'} title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} onClick={() => setTheme(current => current === 'light' ? 'dark' : 'light')}><span aria-hidden="true">{theme === 'dark' ? '☀' : '☾'}</span></button>
        </nav>
      </header>

      <main className="wrap main-layout">
        <div className="main-column">
          {isSetup && <>
            <section className="intro">
              <div><p>A little knowledge goes a long way. Gather your people, place your bids, and put your answers where your mouth is.</p></div>
              <div className="intro-art" aria-hidden="true"><img className="art-logo" src={`${process.env.PUBLIC_URL}/icon.svg`} alt="" /><div className="art-bubble bubble-one">I can name <b>5!</b></div><div className="art-bubble bubble-two">Make it <b>8.</b></div><div className="art-orbit">✦</div></div>
            </section>
            <section className="panel setup-panel">
              <div className="section-heading"><div><div className="overline">FIRST THINGS FIRST <span>✦</span></div><h2>Get the gang together<span className="accent-dot">.</span></h2><p>Add everyone playing around the table.</p></div><span className="step-badge">01 / 02</span></div>
              <form className="add-form" onSubmit={addPlayer}><label className="sr-only" htmlFor="player-name">Player name</label><input id="player-name" maxLength={24} placeholder="Enter a player name" value={name} onChange={event => setName(event.target.value)} /><button className="button button-dark" type="submit">Add player <span>↗</span></button></form>
              <div className="player-list">{game.players.length === 0 ? <div className="empty-players"><span>☺</span> Your players will show up here</div> : game.players.map((player, index) => <div className="player-pill" key={player.id}><span className={`avatar ${colors[index % colors.length]}`} aria-hidden="true">{player.avatar}</span><strong>{player.name}</strong><button className="remove-player" aria-label={`Remove ${player.name}`} onClick={() => dispatch({ type: 'REMOVE_PLAYER', id: player.id })}>×</button></div>)}</div>
              <div className="round-settings">
                <div className="round-settings-heading"><div><div className="overline">MAKE IT YOURS <span>✦</span></div><h3>Round settings</h3></div><span className="settings-hint">CHANGE BEFORE EACH ROUND</span></div>
                <fieldset className="category-choice"><legend>Category</legend><div className="category-options"><label><input type="radio" name="category-mode" checked={categoryMode === 'built-in'} onChange={() => setCategoryMode('built-in')} /> Random prompts</label><label><input type="radio" name="category-mode" checked={categoryMode === 'custom'} onChange={() => setCategoryMode('custom')} /> Make my own</label></div></fieldset>
                {categoryMode === 'custom' && <div className="custom-fields"><label htmlFor="custom-category">Category name <span>required</span></label><input id="custom-category" maxLength={100} value={customCategory} onChange={event => setCustomCategory(event.target.value)} placeholder="e.g. Countries in Europe" aria-describedby="category-help" /><p id="category-help">Add optional rules and aliases to help the referee or Gemini judge answers.</p><label htmlFor="custom-rules">Rules <span>optional</span></label><textarea id="custom-rules" maxLength={400} rows={2} value={customRules} onChange={event => setCustomRules(event.target.value)} placeholder="e.g. Sovereign countries only" /><label htmlFor="custom-aliases">Aliases <span>optional · comma-separated</span></label><input id="custom-aliases" maxLength={300} value={customAliases} onChange={event => setCustomAliases(event.target.value)} placeholder="e.g. UK = United Kingdom" />{!validCategory && customCategory.trim() && <p className="setting-error" role="alert">Use at most 20 aliases, each no longer than 100 characters.</p>}</div>}
                <div className="duration-setting"><div><label htmlFor="challenge-duration">Challenge time</label><p id="duration-help">Whole seconds, from {MIN_CHALLENGE_SECONDS} to {MAX_CHALLENGE_SECONDS}.</p></div><div className="duration-input"><input id="challenge-duration" type="number" min={MIN_CHALLENGE_SECONDS} max={MAX_CHALLENGE_SECONDS} step="1" inputMode="numeric" value={duration} onChange={event => setDuration(event.target.value)} aria-invalid={!validDuration} aria-describedby={validDuration ? 'duration-help' : 'duration-error'} /><span>SEC</span></div></div>
                {!validDuration && <p className="setting-error" id="duration-error" role="alert">Enter a whole number between {MIN_CHALLENGE_SECONDS} and {MAX_CHALLENGE_SECONDS} seconds.</p>}
                {categoryMode === 'custom' && !customCategory.trim() && <p className="setting-error" role="alert">Enter a category name to start.</p>}
              </div>
              <div className="setup-footer"><span><b>{game.players.length}</b> {game.players.length === 1 ? 'player' : 'players'} added · Need at least 2</span><button className="button button-primary" disabled={game.players.length < 2 || !validDuration || !validCategory} onClick={() => dispatch({ type: 'START_ROUND', durationSeconds, randomValue: Math.random(), category: categoryMode === 'custom' ? { name: customCategory, rules: customRules, aliases } : undefined })}>Let’s play <span>↗</span></button></div>
            </section>
            <details className="settings panel"><summary><span>⚙</span> Answer verification <small>{mode === 'manual' ? 'MANUAL' : 'GEMINI AI'}</small></summary><div className="settings-content"><p>Choose who checks answers during the challenge.</p><div className="mode-options"><button className={mode === 'manual' ? 'selected' : ''} onClick={() => setMode('manual')}>✋ &nbsp; Human referee</button><button className={mode === 'ai' ? 'selected' : ''} onClick={() => setMode('ai')}>✦ &nbsp; Gemini AI</button></div>{mode === 'ai' && <><label htmlFor="api-key">Gemini API key</label><input id="api-key" type="password" autoComplete="off" value={apiKey} onChange={event => setApiKey(event.target.value)} placeholder="Paste your API key" /><p className="privacy-note">Your key stays in this tab’s memory but is sent directly to Google and is visible in your browser. Use a restricted key. Unavailable or uncertain answers need human review.</p></>}</div></details>
          </>}

          {game.phase === 'BIDDING' && <>
            <div className="phase-title"><div><div className="overline">ROUND {String(game.round).padStart(2, '0')} <span>✦</span> THE BIDDING</div><h1>How many<br /><em>can you name?</em></h1></div><div className="round-stamp">ROUND<br /><b>{String(game.round).padStart(2, '0')}</b></div></div>
            <section className="category-card"><div className="category-top"><span>THE CATEGORY</span><span>✳</span></div><div aria-live="polite" aria-atomic="true"><h2>{game.category?.name}<span>.</span></h2><p>{game.category?.rules}</p></div><div className="category-bottom"><span>THINK FAST. BID BOLD.</span>{game.categorySource === 'built-in' && !game.biddingStarted && <button className="skip-category" onClick={() => dispatch({ type: 'SKIP_CATEGORY', randomValue: Math.random() })}>Skip prompt <span aria-hidden="true">↻</span></button>}</div></section>
            <div className="table-players" aria-label="Players at the table">{game.players.map((player, index) => <div key={player.id} className={`table-player ${player.id === game.currentTurnId ? 'is-turn' : ''} ${player.passed ? 'is-passed' : ''}`}><span className={`avatar ${colors[index % colors.length]}`} aria-hidden="true">{player.avatar}</span><span><b>{player.name}</b><small>{player.id === game.currentTurnId ? 'YOUR TURN' : player.passed ? 'PASSED' : player.id === game.currentBidderId ? 'HIGH BID' : 'IN THE GAME'}</small></span></div>)}</div>
            <section className="panel bid-panel"><div className="turn-row"><div><div className="overline">YOU’RE UP</div><h2>{currentPlayer?.name}’s turn <span className="wave">✳</span></h2></div><span className="turn-indicator"><span /> YOUR MOVE</span></div><div className="bid-content"><div className="current-bid"><span>CURRENT BID</span><strong>{game.currentBid || '—'}</strong><small>{leader ? `by ${leader.name}` : 'Be the first to bid'}</small></div><div className="bid-actions"><label htmlFor="bid-amount">I can name...</label><div className="stepper"><button aria-label="Decrease bid" onClick={() => setBid(Math.max(game.currentBid + 1, bid - 1))}>−</button><input id="bid-amount" type="number" min={game.currentBid + 1} step="1" value={bid} onChange={event => setBid(Number(event.target.value))} /><button aria-label="Increase bid" onClick={() => setBid(Math.max(game.currentBid + 1, bid + 1))}>+</button></div><div className="action-row"><button className="button button-outline" onClick={() => dispatch({ type: 'PASS' })}>Pass</button><button className="button button-primary" disabled={!Number.isSafeInteger(bid) || bid <= game.currentBid} onClick={() => dispatch({ type: 'BID', amount: bid })}>Place bid <span>↗</span></button></div></div></div></section>
          </>}

          {game.phase === 'CHALLENGE_READY' && <section className="panel ready-panel">
            <div className="overline">ROUND {String(game.round).padStart(2, '0')} <span>✦</span> THE CHALLENGE</div>
            <h1>Ready to<br /><em>back it up?</em></h1>
            <p>{leader?.name}, you’ve got {game.challengeDurationSeconds} seconds to name {game.currentBid}.</p>
            <div className="ready-category"><span>YOUR CATEGORY</span><strong>{game.category?.name}</strong><small>{game.category?.rules}</small></div>
            {countdown === null ? <button className="button button-primary" onClick={() => { const start = Date.now(); setNow(start); setCountdownEnd(start + 3000); }}>Start timer <span>↗</span></button> : <div className="countdown" role="status" aria-live="polite" aria-atomic="true"><span>GET READY</span><strong key={countdown}>{countdown}</strong><small>The timer starts after the countdown</small></div>}
          </section>}

          {game.phase === 'ANSWER_CHALLENGE' && <>
            <div className="phase-title challenge-heading"><div><div className="overline">ROUND {String(game.round).padStart(2, '0')} <span>✦</span> THE CHALLENGE</div><h1>Time to<br /><em>back it up.</em></h1><p>{leader?.name}, you said you could name {game.currentBid}. Let’s hear it.</p></div><Hourglass remaining={remaining} duration={game.challengeDurationSeconds} /></div>
            <section className="category-card compact"><div className="category-top"><span>NAME AS MANY AS YOU CAN</span><span>✳</span></div><h2>{game.category?.name}<span>.</span></h2><p>{game.category?.rules}</p></section>
            <section className="panel challenge-panel"><div className="challenge-top"><div><div className="overline">THE COUNT</div><div className="count"><strong>{accepted}</strong><span> / {game.currentBid}</span></div><p>accepted answers</p></div><button className={`mic-button ${listening ? 'recording' : ''}`} onClick={toggleMic}><span>{listening ? '■' : '🎙'}</span><b>{listening ? 'Stop listening' : 'Start speaking'}</b><small>{listening ? 'MICROPHONE ON' : 'TAP TO USE MIC'}</small></button></div><div className="progress"><span style={{ width: `${Math.min(100, accepted / game.currentBid * 100)}%` }} /></div><p className="mic-note" role="status">{speechMessage || (Speech ? 'Tap the mic, then say your answers one at a time. Your browser may send audio to its speech provider.' : 'Voice input is not supported here. Type answers below.')}</p><form className="answer-form" onSubmit={event => { event.preventDefault(); submitAnswers(input); setInput(''); }}><label className="sr-only" htmlFor="answer-input">Type answers</label><input id="answer-input" placeholder="Or type answers, separated by commas" value={input} onChange={event => setInput(event.target.value)} /><button className="button button-dark" type="submit">Add <span>↗</span></button></form>
              <div className="answers-header"><h3>On the board <span>{game.answers.length}</span></h3><span>{validating ? '✦ CHECKING...' : mode === 'manual' ? 'REFEREE DECIDES' : 'AI + REFEREE'}</span></div>
              {game.answers.length === 0 ? <div className="answers-empty">Your answers will appear here. Ready when you are ✦</div> : <div className="answer-list">{game.answers.map(answer => <div className="answer-item" key={answer.id}><div className="answer-main">{editing === answer.id ? <form className="edit-form" onSubmit={event => { event.preventDefault(); if (editText.trim()) { dispatch({ type: 'EDIT_ANSWER', id: answer.id, text: editText }); setEditing(null); } }}><input aria-label="Correct answer" value={editText} onChange={event => setEditText(event.target.value)} /><button type="submit">Save</button><button type="button" onClick={() => setEditing(null)}>Cancel</button></form> : <><strong>{answer.text}</strong><span className={`answer-status ${answer.decision.toLowerCase()}`}>{answer.decision === 'REVIEW' ? 'NEEDS REVIEW' : answer.decision}</span><small>{answer.explanation}{answer.normalised_answer.toLowerCase() !== answer.text.toLowerCase() ? ` · ${answer.normalised_answer}` : ''}</small></>}</div><div className="answer-actions">{answer.decision !== 'ACCEPT' && answer.decision !== 'DUPLICATE' && <button className="accept" onClick={() => review(answer, 'ACCEPT')} aria-label={`Accept ${answer.text}`}>✓</button>}{answer.decision !== 'REJECT' && <button onClick={() => review(answer, 'REJECT')} aria-label={`Reject ${answer.text}`}>×</button>}<button onClick={() => { setEditing(answer.id); setEditText(answer.text); }} aria-label={`Edit ${answer.text}`}>✎</button><button onClick={() => dispatch({ type: 'REMOVE_ANSWER', id: answer.id })} aria-label={`Remove ${answer.text}`}>⌫</button></div></div>)}</div>}
              <button className="end-challenge" onClick={() => dispatch({ type: 'FAIL_CHALLENGE' })}>End challenge early</button>
            </section>
          </>}

          {game.phase === 'ROUND_COMPLETE' && <section className="panel result-panel">{game.result?.success && <Confetti />}<div className="result-spark">✳</div><div className="overline">ROUND {String(game.round).padStart(2, '0')} COMPLETE</div><h1>{game.result?.reason === 'ALL_PASSED' ? <>No takers<br /><em>this time.</em></> : game.result?.success ? <>Well played<span className="accent-dot">.</span><br /><em>Big win.</em></> : <>Nice try<span className="accent-dot">.</span><br /><em>Next time.</em></>}</h1><p>{game.result?.reason === 'ALL_PASSED' ? 'Everyone passed before a bid was placed.' : game.result?.success ? `${leader?.name} backed up their bid and earned a point!` : `${leader?.name} ${game.result?.reason === 'TIME_EXPIRED' ? 'ran out of time' : 'ended the challenge'} with ${accepted} of ${game.currentBid} answers.`}</p><button className="button button-primary" onClick={() => dispatch({ type: 'NEXT_ROUND' })}>Next round <span>↗</span></button></section>}
        </div>
      </main>
      <footer className="footer wrap"><span>© QUICK QUIP CLUB</span></footer>
    </div>
  );
}

export default App;
