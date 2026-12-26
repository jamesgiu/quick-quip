import { Dispatch, useEffect } from 'react';

export type Category = { name: string; rules: string; aliases: string[] };
export type Player = { id: string; name: string; avatar: string; score: number; passed: boolean };
export type Answer = {
  id: string;
  text: string;
  decision: 'ACCEPT' | 'REJECT' | 'DUPLICATE' | 'REVIEW';
  normalised_answer: string;
  explanation: string;
  confidence: number | null;
  // Set only for locally detected exact duplicates, so they can be reconsidered.
  duplicateOf: string | null;
};

export type Game = {
  phase: 'WAITING_FOR_PLAYERS' | 'READY' | 'BIDDING' | 'ANSWER_CHALLENGE' | 'ROUND_COMPLETE';
  players: Player[];
  round: number;
  category: Category | null;
  currentBid: number;
  currentBidderId: string | null;
  currentTurnId: string | null;
  answers: Answer[];
  challengeDeadline: number | null;
  challengeDurationSeconds: number;
  result: { success: boolean; reason: string; playerId: string | null } | null;
  nextId: number;
};

export type Action =
  | { type: 'ADD_PLAYER'; name: string; avatar: string }
  | { type: 'REMOVE_PLAYER'; id: string }
  | { type: 'START_ROUND'; category?: Category; durationSeconds?: number }
  | { type: 'BID'; amount: number }
  | { type: 'PASS' }
  | { type: 'SUBMIT_ANSWERS'; answers: string[] }
  | { type: 'REVIEW_ANSWER'; id: string; decision: 'ACCEPT' | 'REJECT' }
  | { type: 'REMOVE_ANSWER'; id: string }
  | { type: 'EDIT_ANSWER'; id: string; text: string }
  | { type: 'VALIDATION_RESULT'; id: string; decision: Answer['decision']; normalised_answer: string; explanation: string; confidence: number }
  | { type: 'FAIL_CHALLENGE' }
  | { type: 'EXPIRE_CHALLENGE' }
  | { type: 'NEXT_ROUND' };

export const categories: Category[] = [
  { name: 'Countries of Africa', rules: 'Name sovereign countries located wholly or partly in Africa; territories do not count.', aliases: ['Ivory Coast = Côte d’Ivoire', 'DR Congo = Democratic Republic of the Congo'] },
  { name: 'Musical instruments', rules: 'Name distinct musical instruments, not musicians, brands, or broad families.', aliases: ['fiddle = violin'] },
  { name: 'World capitals', rules: 'Name national capitals of sovereign countries; each city counts once.', aliases: ['Washington DC = Washington, D.C.'] },
  { name: 'Periodic table', rules: 'Name chemical elements, not compounds or isotopes.', aliases: ['aluminum = aluminium', 'sulfur = sulphur'] },
  { name: 'Olympic sports', rules: 'Name distinct Summer or Winter Olympic sports, not individual events.', aliases: ['football = soccer'] },
  { name: 'Wonderful mammals', rules: 'Name living mammal species, not fictional animals or broad groups.', aliases: ['cougar = puma'] },
  { name: 'Programming languages', rules: 'Name programming languages, not libraries, frameworks, or markup languages.', aliases: ['JavaScript = JS'] },
  { name: 'Space explorers', rules: 'Name spacecraft that have actually launched, including probes and space telescopes.', aliases: ['ISS = International Space Station'] },
  { name: 'Herbs and spices', rules: 'Name culinary herbs or spices, not dishes or spice blends.', aliases: ['cilantro = coriander leaf'] },
  { name: 'Shakespeare plays', rules: 'Name plays commonly attributed to Shakespeare, not poems or characters.', aliases: ['The Scottish Play = Macbeth'] },
];

export const MIN_CHALLENGE_SECONDS = 10;
export const MAX_CHALLENGE_SECONDS = 600;
export const DEFAULT_CHALLENGE_SECONDS = 60;

export function initialGame(): Game {
  return {
    phase: 'WAITING_FOR_PLAYERS', players: [], round: 0, category: null,
    currentBid: 0, currentBidderId: null, currentTurnId: null, answers: [],
    challengeDeadline: null, challengeDurationSeconds: DEFAULT_CHALLENGE_SECONDS, result: null, nextId: 1,
  };
}

const clean = (text: string): string => text.trim().replace(/\s+/g, ' ');
const key = (text: string): string => clean(text).normalize('NFKC').toLowerCase();

function finish(game: Game, success: boolean, reason: string, playerId: string | null): Game {
  return {
    ...game, phase: 'ROUND_COMPLETE', challengeDeadline: null, currentTurnId: null,
    result: { success, reason, playerId },
    players: success ? game.players.map(player => player.id === playerId ? { ...player, score: player.score + 1 } : player) : game.players,
  };
}

function advance(game: Game, afterId: string): Game {
  const start = game.players.findIndex(player => player.id === afterId);
  for (let offset = 1; offset <= game.players.length; offset++) {
    const player = game.players[(start + offset) % game.players.length];
    if (!player.passed && player.id !== game.currentBidderId) return { ...game, currentTurnId: player.id };
  }
  if (!game.currentBidderId) return finish(game, false, 'ALL_PASSED', null);
  return { ...game, phase: 'ANSWER_CHALLENGE', currentTurnId: game.currentBidderId, challengeDeadline: Date.now() + game.challengeDurationSeconds * 1000 };
}

// Recompute exact duplicates after edits/removals/normalisation. Accepted answers
// take precedence, so a late canonicalisation cannot revoke an earlier score.
function markDuplicates(answers: Answer[]): Answer[] {
  const seen = new Map<string, string>();
  const marked = new Map<string, Answer>();
  const ordered = [...answers.filter(a => a.decision === 'ACCEPT'), ...answers.filter(a => a.decision !== 'ACCEPT')];
  for (const answer of ordered) {
    const keys = [key(answer.text), key(answer.normalised_answer)].filter(Boolean);
    const duplicateOf = keys.map(k => seen.get(k)).find(Boolean) || null;
    if (duplicateOf) {
      keys.forEach(k => { if (!seen.has(k)) seen.set(k, duplicateOf); });
      marked.set(answer.id, { ...answer, decision: 'DUPLICATE', explanation: 'Duplicate answer.', confidence: null, duplicateOf });
    } else {
      keys.forEach(k => seen.set(k, answer.id));
      marked.set(answer.id, answer.duplicateOf
        ? { ...answer, decision: 'REVIEW', explanation: 'Awaiting review.', confidence: null, duplicateOf: null }
        : answer);
    }
  }
  return answers.map(answer => marked.get(answer.id)!);
}

function checkSuccess(game: Game): Game {
  return game.answers.filter(answer => answer.decision === 'ACCEPT').length >= game.currentBid
    ? finish(game, true, 'BID_MET', game.currentBidderId)
    : game;
}

/** Use alongside the reducer in a component; timers are cleaned up on phase changes. */
export function useChallengeExpiry(game: Game, dispatch: Dispatch<Action>): void {
  const { phase, challengeDeadline } = game;
  useEffect(() => {
    if (phase !== 'ANSWER_CHALLENGE' || challengeDeadline === null) return;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const remaining = challengeDeadline - Date.now();
      if (remaining <= 0) dispatch({ type: 'EXPIRE_CHALLENGE' });
      else timer = setTimeout(schedule, remaining);
    };
    schedule();
    return () => clearTimeout(timer);
  }, [phase, challengeDeadline, dispatch]);
}

/** The reducer also checks the deadline on every action during the challenge. */
export function gameReducer(game: Game, action: Action): Game {
  if (game.phase === 'ANSWER_CHALLENGE' && game.challengeDeadline !== null && Date.now() >= game.challengeDeadline) {
    return finish(game, false, 'TIME_EXPIRED', game.currentBidderId);
  }
  switch (action.type) {
    case 'ADD_PLAYER': {
      if (!['WAITING_FOR_PLAYERS', 'READY'].includes(game.phase) || typeof action.name !== 'string' || typeof action.avatar !== 'string' || !action.avatar.trim()) return game;
      const name = clean(action.name);
      if (!name || game.players.some(player => key(player.name) === key(name))) return game;
      const players = [...game.players, { id: `player-${game.nextId}`, name, avatar: action.avatar, score: 0, passed: false }];
      return { ...game, players, nextId: game.nextId + 1, phase: players.length >= 2 ? 'READY' : 'WAITING_FOR_PLAYERS' };
    }
    case 'REMOVE_PLAYER': {
      if (!['WAITING_FOR_PLAYERS', 'READY'].includes(game.phase) || !game.players.some(player => player.id === action.id)) return game;
      const players = game.players.filter(player => player.id !== action.id);
      return { ...game, players, phase: players.length >= 2 ? 'READY' : 'WAITING_FOR_PLAYERS' };
    }
    case 'START_ROUND': {
      if (game.phase !== 'READY' || game.players.length < 2) return game;
      const duration = action.durationSeconds ?? DEFAULT_CHALLENGE_SECONDS;
      if (!Number.isSafeInteger(duration) || duration < MIN_CHALLENGE_SECONDS || duration > MAX_CHALLENGE_SECONDS) return game;
      const custom = action.category;
      if (custom !== undefined && (!custom || typeof custom.name !== 'string' || !clean(custom.name) || clean(custom.name).length > 100 ||
        typeof custom.rules !== 'string' || custom.rules.length > 400 || !Array.isArray(custom.aliases) ||
        custom.aliases.length > 20 || custom.aliases.some(alias => typeof alias !== 'string' || alias.length > 100))) return game;
      const round = game.round + 1;
      const category = custom ? { name: clean(custom.name), rules: clean(custom.rules) || 'Name distinct answers that fit the category.', aliases: custom.aliases.map(clean).filter(Boolean) } : categories[(round - 1) % categories.length];
      return { ...game, phase: 'BIDDING', round, category, challengeDurationSeconds: duration,
        players: game.players.map(player => ({ ...player, passed: false })), currentBid: 0, currentBidderId: null,
        currentTurnId: game.players[(round - 1) % game.players.length].id, answers: [], challengeDeadline: null, result: null };
    }
    case 'BID':
      if (game.phase !== 'BIDDING' || !game.currentTurnId || !Number.isSafeInteger(action.amount) || action.amount <= game.currentBid) return game;
      return advance({ ...game, currentBid: action.amount, currentBidderId: game.currentTurnId }, game.currentTurnId);
    case 'PASS':
      if (game.phase !== 'BIDDING' || !game.currentTurnId) return game;
      return advance({ ...game, players: game.players.map(player => player.id === game.currentTurnId ? { ...player, passed: true } : player) }, game.currentTurnId);
    case 'SUBMIT_ANSWERS': {
      if (game.phase !== 'ANSWER_CHALLENGE' || !Array.isArray(action.answers) || action.answers.length === 0 || action.answers.some(text => typeof text !== 'string' || !clean(text))) return game;
      const added: Answer[] = action.answers.map((text, index) => ({ id: `answer-${game.nextId + index}`, text: clean(text), decision: 'REVIEW', normalised_answer: clean(text), explanation: 'Awaiting review.', confidence: null, duplicateOf: null }));
      return { ...game, answers: markDuplicates([...game.answers, ...added]), nextId: game.nextId + added.length };
    }
    case 'REVIEW_ANSWER': {
      if (game.phase !== 'ANSWER_CHALLENGE' || !['ACCEPT', 'REJECT'].includes(action.decision)) return game;
      const answer = game.answers.find(item => item.id === action.id);
      if (!answer || (action.decision === 'ACCEPT' && answer.decision === 'DUPLICATE')) return game;
      const answers = markDuplicates(game.answers.map(item => item.id === action.id ? { ...item, decision: action.decision, explanation: action.decision === 'ACCEPT' ? 'Accepted by host.' : 'Rejected by host.', confidence: null } : item));
      return checkSuccess({ ...game, answers });
    }
    case 'REMOVE_ANSWER':
      if (game.phase !== 'ANSWER_CHALLENGE' || !game.answers.some(answer => answer.id === action.id)) return game;
      return { ...game, answers: markDuplicates(game.answers.filter(answer => answer.id !== action.id)) };
    case 'EDIT_ANSWER': {
      if (game.phase !== 'ANSWER_CHALLENGE' || typeof action.text !== 'string' || !clean(action.text) || !game.answers.some(answer => answer.id === action.id)) return game;
      const text = clean(action.text);
      const answers = game.answers.map(answer => answer.id === action.id ? { ...answer, id: `answer-${game.nextId}`, text, normalised_answer: text, decision: 'REVIEW' as const, explanation: 'Awaiting review.', confidence: null, duplicateOf: null } : answer);
      return { ...game, answers: markDuplicates(answers), nextId: game.nextId + 1 };
    }
    case 'VALIDATION_RESULT': {
      if (game.phase !== 'ANSWER_CHALLENGE' || !['ACCEPT', 'REJECT', 'DUPLICATE', 'REVIEW'].includes(action.decision) || typeof action.normalised_answer !== 'string' || !clean(action.normalised_answer) || typeof action.explanation !== 'string' || typeof action.confidence !== 'number' || !Number.isFinite(action.confidence)) return game;
      const answer = game.answers.find(item => item.id === action.id);
      // Manual decisions and removed or edited answers cannot be overwritten by late jobs.
      if (!answer || answer.decision !== 'REVIEW') return game;
      const updated = game.answers.map(item => item.id === action.id ? { ...item, normalised_answer: clean(action.normalised_answer), explanation: action.explanation, confidence: action.confidence } : item);
      const checked = markDuplicates(updated);
      const answers = checked.map(item => item.id === action.id && item.decision !== 'DUPLICATE' ? { ...item, decision: action.decision } : item);
      return checkSuccess({ ...game, answers });
    }
    case 'FAIL_CHALLENGE':
      return game.phase === 'ANSWER_CHALLENGE' ? finish(game, false, 'HOST_ENDED', game.currentBidderId) : game;
    case 'EXPIRE_CHALLENGE':
      return game; // A premature timer must not end the challenge.
    case 'NEXT_ROUND':
      if (game.phase !== 'ROUND_COMPLETE') return game;
      return { ...game, phase: game.players.length >= 2 ? 'READY' : 'WAITING_FOR_PLAYERS', players: game.players.map(player => ({ ...player, passed: false })), category: null, currentBid: 0, currentBidderId: null, currentTurnId: null, answers: [], challengeDeadline: null, result: null };
    default:
      return game;
  }
}