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
  phase: 'WAITING_FOR_PLAYERS' | 'READY' | 'BIDDING' | 'CHALLENGE_READY' | 'ANSWER_CHALLENGE' | 'ROUND_COMPLETE';
  players: Player[];
  round: number;
  category: Category | null;
  categorySource: 'built-in' | 'custom' | null;
  seenCategoryIndexes: number[];
  biddingStarted: boolean;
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
  | { type: 'START_ROUND'; category?: Category; durationSeconds?: number; randomValue?: number }
  | { type: 'SKIP_CATEGORY'; randomValue?: number }
  | { type: 'BID'; amount: number }
  | { type: 'PASS' }
  | { type: 'START_CHALLENGE' }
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
  { name: 'Countries in Europe', rules: 'Name sovereign countries classified in Europe by the UN M49 geographic scheme; territories do not count.', aliases: ['UK = United Kingdom', 'Czech Republic = Czechia'] },
  { name: 'Countries of South America', rules: 'Name sovereign countries located wholly or partly in South America; territories do not count.', aliases: [] },
  { name: 'Countries of Asia', rules: 'Name sovereign countries classified in Asia by the UN M49 geographic scheme; territories do not count.', aliases: ['South Korea = Republic of Korea', 'Vietnam = Viet Nam'] },
  { name: 'US states', rules: 'Name the 50 states of the United States; territories and Washington, D.C. do not count.', aliases: ['CA = California', 'NY = New York'] },
  { name: 'Canadian provinces and territories', rules: 'Name the 10 provinces or three territories of Canada; cities do not count.', aliases: ['BC = British Columbia', 'NWT = Northwest Territories'] },
  { name: 'Continents', rules: 'Name continents in the seven-continent model: Africa, Antarctica, Asia, Europe, North America, South America and Australia.', aliases: [] },
  { name: 'Oceans', rules: 'Name one of the five oceans: Arctic, Atlantic, Indian, Pacific or Southern.', aliases: ['Antarctic Ocean = Southern Ocean'] },
  { name: 'Major world rivers', rules: 'Name distinct naturally flowing rivers; canals, lakes and seas do not count.', aliases: ['River Nile = Nile'] },
  { name: 'Countries bordering the Mediterranean', rules: 'Name sovereign countries with a coastline on the Mediterranean Sea, including its connected seas; territories do not count.', aliases: ['Türkiye = Turkey'] },

  { name: 'Pizza toppings', rules: 'Name individual ingredients commonly placed on pizza; sauces, crust types and complete pizzas do not count.', aliases: ['bell pepper = capsicum'] },
  { name: 'Pasta shapes', rules: 'Name distinct shapes or types of pasta; sauces and complete dishes do not count.', aliases: [] },
  { name: 'Cheeses', rules: 'Name distinct varieties of cheese; brands and dishes containing cheese do not count.', aliases: [] },
  { name: 'Bread varieties', rules: 'Name distinct varieties of bread; pastries, brands and sandwiches do not count.', aliases: [] },
  { name: 'Ice cream flavors', rules: 'Name distinct ice cream flavors, not brands, toppings or frozen desserts without ice cream.', aliases: [] },
  { name: 'Citrus fruits', rules: 'Name distinct citrus fruits; juices, flavors and non-citrus fruits do not count.', aliases: ['mandarin orange = mandarin'] },
  { name: 'Breakfast cereals', rules: 'Name distinct commercially sold breakfast cereal products; cereal grains and breakfast dishes do not count.', aliases: [] },
  { name: 'Sandwiches', rules: 'Name distinct types of sandwich made with a filling between or inside bread; brands and individual ingredients do not count.', aliases: ['BLT = bacon, lettuce and tomato sandwich'] },
  { name: 'Soups', rules: 'Name distinct soups; stews, sauces and individual ingredients do not count.', aliases: [] },

  { name: 'Bird species', rules: 'Name living species of birds; fictional birds and broad groups such as eagle do not count.', aliases: ['common ostrich = ostrich'] },
  { name: 'Dog breeds', rules: 'Name recognized domestic dog breeds; mixed breeds and individual dogs do not count.', aliases: ['Alsatian = German shepherd'] },
  { name: 'Cat breeds', rules: 'Name recognized domestic cat breeds; wild cats and individual cats do not count.', aliases: [] },
  { name: 'Butterfly species', rules: 'Name living butterfly species; moths and broad groups such as swallowtail do not count.', aliases: ['monarch = monarch butterfly'] },
  { name: 'Shark species', rules: 'Name living shark species; rays and broad groups such as hammerhead do not count.', aliases: ['great white = great white shark'] },
  { name: 'Types of trees', rules: 'Name distinct kinds of trees by common or scientific name; shrubs, individual trees and wood products do not count.', aliases: ['quaking aspen = trembling aspen'] },
  { name: 'Garden flowers', rules: 'Name distinct kinds of flowering plants commonly grown in gardens; colors and individual varieties of the same kind do not count separately.', aliases: [] },
  { name: 'Animal habitats', rules: 'Name distinct natural habitats where animals live; individual countries and human-made enclosures do not count.', aliases: ['tropical rainforest = tropical rain forest'] },
  { name: 'Weather phenomena', rules: 'Name distinct natural atmospheric weather phenomena; seasons and climate zones do not count.', aliases: ['twister = tornado'] },

  { name: 'Disney animated feature films', rules: 'Name feature films produced by Walt Disney Animation Studios; Pixar films, shorts and live-action remakes do not count.', aliases: ['Zootropolis = Zootopia'] },
  { name: 'Pixar feature films', rules: 'Name feature films produced by Pixar Animation Studios; shorts and films made by other studios do not count.', aliases: [] },
  { name: 'Super Mario characters', rules: 'Name named characters appearing in a Super Mario video game; games, items and generic enemy types do not count.', aliases: ['Princess Toadstool = Princess Peach'] },
  { name: 'Pokémon species', rules: 'Name distinct Pokémon species from the official games; individual nicknames and alternate forms of the same species do not count separately.', aliases: ['Mr. Mime = Mr Mime'] },
  { name: 'Harry Potter books', rules: 'Name the seven main Harry Potter novels by J. K. Rowling; films and companion books do not count.', aliases: ['Harry Potter and the Sorcerer’s Stone = Harry Potter and the Philosopher’s Stone'] },
  { name: 'Star Wars films', rules: 'Name theatrical live-action Star Wars feature films; television series and animated films do not count.', aliases: ['A New Hope = Star Wars: Episode IV – A New Hope'] },
  { name: 'Beatles songs', rules: 'Name songs officially released by the Beatles; solo releases by individual members do not count.', aliases: [] },
  { name: 'Board games', rules: 'Name distinct commercially published board games; card-only games, sports and individual editions do not count.', aliases: [] },
  { name: 'Video game consoles', rules: 'Name distinct video game console models, including handheld consoles; games and computers not marketed as consoles do not count.', aliases: ['PS2 = PlayStation 2', 'NES = Nintendo Entertainment System'] },

  { name: 'Sports played with a racket', rules: 'Name distinct sports played using a racket or paddle to strike a ball or shuttlecock; individual events do not count.', aliases: ['table tennis = ping-pong'] },
  { name: 'Team ball sports', rules: 'Name distinct sports in which teams compete using a ball; individual events and variations of the same sport do not count separately.', aliases: ['soccer = association football'] },
  { name: 'Winter sports', rules: 'Name distinct sports normally played on snow or ice; individual events do not count.', aliases: [] },
  { name: 'Athletics track events', rules: 'Name standard track running or walking events contested at the Summer Olympics; field events and road races do not count.', aliases: ['100m = 100 metres'] },
  { name: 'Swimming strokes', rules: 'Name the four common competitive swimming strokes: butterfly, backstroke, breaststroke and front crawl.', aliases: ['crawl = front crawl'] },
  { name: 'Chess pieces', rules: 'Name the six types of chess piece: king, queen, rook, bishop, knight and pawn; colors do not count separately.', aliases: ['castle = rook'] },
  { name: 'Football World Cup winners', rules: 'Name national teams that have won the FIFA men’s or women’s senior World Cup; clubs and youth tournaments do not count.', aliases: ['USA = United States'] },
  { name: 'Basketball positions', rules: 'Name the five traditional basketball positions; players and jersey numbers do not count.', aliases: ['point = point guard'] },
  { name: 'Martial arts', rules: 'Name distinct martial arts practiced as fighting disciplines; individual moves and fictional styles do not count.', aliases: ['tae kwon do = taekwondo'] },

  { name: 'Kitchen utensils', rules: 'Name distinct handheld tools used to prepare, cook or serve food; appliances and ingredients do not count.', aliases: [] },
  { name: 'Hand tools', rules: 'Name distinct tools operated primarily by hand; power tools, machines and individual brands do not count.', aliases: [] },
  { name: 'Items of clothing', rules: 'Name distinct garments worn on the body; jewelry, footwear and materials do not count.', aliases: ['trousers = pants'] },
  { name: 'Types of footwear', rules: 'Name distinct kinds of footwear; brands, socks and individual sizes do not count.', aliases: ['trainers = sneakers'] },
  { name: 'Furniture', rules: 'Name distinct types of movable furniture; appliances, buildings and individual brands do not count.', aliases: ['couch = sofa'] },
  { name: 'School supplies', rules: 'Name distinct portable items commonly used by students for schoolwork; subjects and furniture do not count.', aliases: ['eraser = rubber'] },
  { name: 'Household appliances', rules: 'Name distinct powered household appliances; handheld utensils and individual brands do not count.', aliases: ['fridge = refrigerator'] },
  { name: 'Modes of transport', rules: 'Name distinct types of vehicle or conveyance used to transport people or goods; brands and routes do not count.', aliases: ['aeroplane = airplane'] },
  { name: 'Things found in a bathroom', rules: 'Name distinct objects or fixtures commonly found in a bathroom; rooms, actions and brands do not count.', aliases: ['washbasin = bathroom sink'] },
];

export const MIN_CHALLENGE_SECONDS = 10;
export const MAX_CHALLENGE_SECONDS = 600;
export const DEFAULT_CHALLENGE_SECONDS = 60;

export function initialGame(): Game {
  return {
    phase: 'WAITING_FOR_PLAYERS', players: [], round: 0, category: null,
    categorySource: null, seenCategoryIndexes: [], biddingStarted: false,
    currentBid: 0, currentBidderId: null, currentTurnId: null, answers: [],
    challengeDeadline: null, challengeDurationSeconds: DEFAULT_CHALLENGE_SECONDS, result: null, nextId: 1,
  };
}

const clean = (text: string): string => text.trim().replace(/\s+/g, ' ');
const key = (text: string): string => clean(text).normalize('NFKC').toLowerCase();

/** Use randomness supplied by the caller so reducer replays remain deterministic. */
function drawCategory(seen: number[], randomValue: number, current: Category | null): { category: Category; seen: number[] } | null {
  if (!Number.isFinite(randomValue) || randomValue < 0 || randomValue >= 1) return null;
  let available = categories.map((_, index) => index).filter(index => !seen.includes(index));
  let previous = seen;
  if (!available.length) {
    const lastIndex = current ? categories.indexOf(current) : seen[seen.length - 1];
    previous = [];
    available = categories.map((_, index) => index).filter(index => categories.length === 1 || index !== lastIndex);
  }
  const index = available[Math.floor(randomValue * available.length)];
  return { category: categories[index], seen: [...previous, index] };
}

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
  return { ...game, phase: 'CHALLENGE_READY', currentTurnId: game.currentBidderId, challengeDeadline: null };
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
      const drawn = custom ? null : drawCategory(game.seenCategoryIndexes, action.randomValue ?? 0, game.category);
      if (!custom && !drawn) return game;
      const category = custom ? { name: clean(custom.name), rules: clean(custom.rules) || 'Name distinct answers that fit the category.', aliases: custom.aliases.map(clean).filter(Boolean) } : drawn!.category;
      return { ...game, phase: 'BIDDING', round, category, categorySource: custom ? 'custom' : 'built-in',
        seenCategoryIndexes: drawn ? drawn.seen : game.seenCategoryIndexes, biddingStarted: false, challengeDurationSeconds: duration,
        players: game.players.map(player => ({ ...player, passed: false })), currentBid: 0, currentBidderId: null,
        currentTurnId: game.players[(round - 1) % game.players.length].id, answers: [], challengeDeadline: null, result: null };
    }
    case 'SKIP_CATEGORY': {
      if (game.phase !== 'BIDDING' || game.categorySource !== 'built-in' || game.biddingStarted) return game;
      const drawn = drawCategory(game.seenCategoryIndexes, action.randomValue ?? 0, game.category);
      return drawn ? { ...game, category: drawn.category, seenCategoryIndexes: drawn.seen } : game;
    }
    case 'BID':
      if (game.phase !== 'BIDDING' || !game.currentTurnId || !Number.isSafeInteger(action.amount) || action.amount <= game.currentBid) return game;
      return advance({ ...game, currentBid: action.amount, currentBidderId: game.currentTurnId, biddingStarted: true }, game.currentTurnId);
    case 'PASS':
      if (game.phase !== 'BIDDING' || !game.currentTurnId) return game;
      return advance({ ...game, biddingStarted: true, players: game.players.map(player => player.id === game.currentTurnId ? { ...player, passed: true } : player) }, game.currentTurnId);
    case 'START_CHALLENGE':
      if (game.phase !== 'CHALLENGE_READY') return game;
      return { ...game, phase: 'ANSWER_CHALLENGE', challengeDeadline: Date.now() + game.challengeDurationSeconds * 1000 };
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
      return { ...game, phase: game.players.length >= 2 ? 'READY' : 'WAITING_FOR_PLAYERS', players: game.players.map(player => ({ ...player, passed: false })), category: null, categorySource: null, biddingStarted: false, currentBid: 0, currentBidderId: null, currentTurnId: null, answers: [], challengeDeadline: null, result: null };
    default:
      return game;
  }
}