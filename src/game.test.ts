import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Action, categories, Game, gameReducer, initialGame, useChallengeExpiry } from './game';

const apply = (game: Game, ...actions: Action[]): Game => actions.reduce(gameReducer, game);
const ready = (names = ['Ada', 'Bea']): Game => names.reduce((game, name) => gameReducer(game, { type: 'ADD_PLAYER', name, avatar: '🦊' }), initialGame());
const bidding = (names?: string[]): Game => gameReducer(ready(names), { type: 'START_ROUND' });
const challenge = (amount = 2): Game => apply(bidding(), { type: 'BID', amount }, { type: 'PASS' }, { type: 'START_CHALLENGE' });
const validation = (id: string, decision: 'ACCEPT' | 'REJECT' | 'DUPLICATE' | 'REVIEW', normalised_answer = 'answer'): Action => ({
  type: 'VALIDATION_RESULT', id, decision, normalised_answer, explanation: 'Checked', confidence: 0.9,
});

test('expiry hook dispatches at the deadline and cancels timers on unmount', () => {
  jest.useFakeTimers();
  jest.setSystemTime(1000);
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const previous = environment.IS_REACT_ACT_ENVIRONMENT;
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  const root = createRoot(container);
  const dispatch = jest.fn<void, [Action]>();
  const active = challenge();
  function Timer({ game }: { game: Game }) {
    useChallengeExpiry(game, dispatch);
    return null;
  }
  try {
    act(() => { root.render(React.createElement(Timer, { game: active })); });
    act(() => { jest.advanceTimersByTime(59999); });
    expect(dispatch).not.toHaveBeenCalled();
    act(() => { jest.advanceTimersByTime(1); });
    expect(dispatch).toHaveBeenCalledWith({ type: 'EXPIRE_CHALLENGE' });
    expect(dispatch).toHaveBeenCalledTimes(1);
    const another = challenge();
    act(() => { root.render(React.createElement(Timer, { game: another })); });
    act(() => { root.unmount(); });
    act(() => { jest.advanceTimersByTime(60000); });
    expect(dispatch).toHaveBeenCalledTimes(1);
  } finally {
    environment.IS_REACT_ACT_ENVIRONMENT = previous;
    jest.useRealTimers();
  }
});

describe('Quick-Quip game reducer', () => {
  let now: { mockReturnValue(value: number): unknown; mockRestore(): void };
  beforeEach(() => { now = jest.spyOn(Date, 'now').mockReturnValue(1000); });
  afterEach(() => { now.mockRestore(); });

  test('starts empty; players can join and leave only before a round', () => {
    const empty = initialGame();
    expect(empty.players).toEqual([]);
    expect(empty.phase).toBe('WAITING_FOR_PLAYERS');
    expect(gameReducer(empty, { type: 'START_ROUND' })).toBe(empty);
    const one = gameReducer(empty, { type: 'ADD_PLAYER', name: ' Ada ', avatar: '🦊' });
    expect(one.phase).toBe('WAITING_FOR_PLAYERS');
    expect(gameReducer(one, { type: 'ADD_PLAYER', name: 'ADA', avatar: '🐸' })).toBe(one);
    expect(gameReducer(one, { type: 'ADD_PLAYER', name: '  ', avatar: '🐸' })).toBe(one);
    const two = gameReducer(one, { type: 'ADD_PLAYER', name: 'Bea', avatar: '🐸' });
    expect(two.phase).toBe('READY');
    expect(gameReducer(two, { type: 'REMOVE_PLAYER', id: one.players[0].id }).phase).toBe('WAITING_FOR_PLAYERS');
    expect(gameReducer(two, { type: 'REMOVE_PLAYER', id: 'missing' })).toBe(two);
    const started = gameReducer(two, { type: 'START_ROUND' });
    expect(gameReducer(started, { type: 'REMOVE_PLAYER', id: one.players[0].id })).toBe(started);
    expect(empty.players).toEqual([]);
    expect(one.players).toHaveLength(1);
  });

  test('rotates bidding turns, skipping passed players and the high bidder', () => {
    const start = bidding(['Ada', 'Bea', 'Cy', 'Dee']);
    const [ada, bea, cy, dee] = start.players;
    expect(start.currentTurnId).toBe(ada.id);
    const first = gameReducer(start, { type: 'BID', amount: 2 });
    expect(first.currentTurnId).toBe(bea.id);
    expect(gameReducer(first, { type: 'BID', amount: 2 })).toBe(first);
    expect(gameReducer(first, { type: 'BID', amount: 2.5 })).toBe(first);
    const second = apply(first, { type: 'PASS' }, { type: 'BID', amount: 3 });
    expect(second.currentBidderId).toBe(cy.id);
    expect(second.currentTurnId).toBe(dee.id);
    const third = gameReducer(second, { type: 'PASS' });
    expect(third.currentTurnId).toBe(ada.id);
    const end = gameReducer(third, { type: 'PASS' });
    expect(end.phase).toBe('CHALLENGE_READY');
    expect(end.currentTurnId).toBe(cy.id);
    expect(end.challengeDeadline).toBeNull();
    expect(gameReducer(end, { type: 'SUBMIT_ANSWERS', answers: ['x'] })).toBe(end);
    now.mockReturnValue(20000);
    const active = gameReducer(end, { type: 'START_CHALLENGE' });
    expect(active.phase).toBe('ANSWER_CHALLENGE');
    expect(active.challengeDeadline).toBe(80000);
    expect(gameReducer(active, { type: 'START_CHALLENGE' })).toBe(active);
    expect(start.players.every(player => !player.passed)).toBe(true);
  });

  test('uses a custom category and duration for the entire challenge', () => {
    const category = { name: '  European countries  ', rules: '  Sovereign states only ', aliases: [' UK = United Kingdom '] };
    const start = gameReducer(ready(), { type: 'START_ROUND', category, durationSeconds: 90 });
    expect(start.category).toEqual({ name: 'European countries', rules: 'Sovereign states only', aliases: ['UK = United Kingdom'] });
    expect(start.challengeDurationSeconds).toBe(90);
    const active = apply(start, { type: 'BID', amount: 1 }, { type: 'PASS' }, { type: 'START_CHALLENGE' });
    expect(active.challengeDeadline).toBe(91000);
    now.mockReturnValue(90999);
    expect(gameReducer(active, { type: 'EXPIRE_CHALLENGE' })).toBe(active);
    now.mockReturnValue(91000);
    expect(gameReducer(active, { type: 'EXPIRE_CHALLENGE' }).result?.reason).toBe('TIME_EXPIRED');
  });

  test('rejects invalid round settings and allows a different category next round', () => {
    const setup = ready();
    for (const durationSeconds of [0, 9, 601, 1.5, NaN, Infinity]) {
      expect(gameReducer(setup, { type: 'START_ROUND', durationSeconds })).toBe(setup);
    }
    expect(gameReducer(setup, { type: 'START_ROUND', category: { name: '  ', rules: '', aliases: [] } })).toBe(setup);
    expect(gameReducer(setup, { type: 'START_ROUND', category: { name: 'x', rules: '', aliases: ['x'.repeat(101)] } })).toBe(setup);
    const custom = gameReducer(setup, { type: 'START_ROUND', durationSeconds: 10, category: { name: 'Animals', rules: '', aliases: [] } });
    expect(custom.category?.rules).toBe('Name distinct answers that fit the category.');
    expect(gameReducer(custom, { type: 'START_ROUND', durationSeconds: 600 })).toBe(custom);
    const complete = apply(custom, { type: 'BID', amount: 1 }, { type: 'PASS' }, { type: 'START_CHALLENGE' }, { type: 'FAIL_CHALLENGE' }, { type: 'NEXT_ROUND' });
    const next = gameReducer(complete, { type: 'START_ROUND', durationSeconds: 600 });
    expect(next.category).toEqual(categories[0]);
    expect(next.challengeDurationSeconds).toBe(600);
  });

  test('all passing without a bid ends a no-bid round', () => {
    const result = apply(bidding(['A', 'B', 'C']), { type: 'PASS' }, { type: 'PASS' }, { type: 'PASS' });
    expect(result.phase).toBe('ROUND_COMPLETE');
    expect(result.result).toEqual({ success: false, reason: 'ALL_PASSED', playerId: null });
    expect(result.players.map(player => player.score)).toEqual([0, 0, 0]);
  });

  test('randomly selects a prompt and skips without changing the turn or round', () => {
    const setup = ready();
    const start = gameReducer(setup, { type: 'START_ROUND', randomValue: 0.5 });
    expect(start.category).toEqual(categories[Math.floor(categories.length / 2)]);
    const skipped = gameReducer(start, { type: 'SKIP_CATEGORY', randomValue: 0 });
    expect(skipped.category).toEqual(categories[0]);
    expect(skipped.category).not.toEqual(start.category);
    expect(skipped.currentTurnId).toBe(start.currentTurnId);
    expect(skipped.players).toEqual(start.players);
    expect(skipped.round).toBe(start.round);
    expect(skipped.seenCategoryIndexes).toHaveLength(2);
    expect(gameReducer(skipped, { type: 'SKIP_CATEGORY', randomValue: 1 })).toBe(skipped);
    const afterPass = gameReducer(skipped, { type: 'PASS' });
    expect(gameReducer(afterPass, { type: 'SKIP_CATEGORY' })).toBe(afterPass);
    const afterBid = gameReducer(skipped, { type: 'BID', amount: 1 });
    expect(gameReducer(afterBid, { type: 'SKIP_CATEGORY' })).toBe(afterBid);
    expect(gameReducer(setup, { type: 'SKIP_CATEGORY' })).toBe(setup);
    const custom = gameReducer(setup, { type: 'START_ROUND', category: { name: 'Custom', rules: '', aliases: [] } });
    expect(gameReducer(custom, { type: 'SKIP_CATEGORY' })).toBe(custom);
  });

  test('does not repeat prompts until the pool is exhausted', () => {
    let active = gameReducer(ready(), { type: 'START_ROUND', randomValue: 0 });
    const seen = new Set([active.category!.name]);
    for (let i = 1; i < categories.length; i++) {
      active = gameReducer(active, { type: 'SKIP_CATEGORY', randomValue: 0 });
      expect(seen.has(active.category!.name)).toBe(false);
      seen.add(active.category!.name);
    }
    expect(seen.size).toBe(categories.length);
    const previous = active.category;
    active = gameReducer(active, { type: 'SKIP_CATEGORY', randomValue: 0.999 });
    expect(active.category).not.toBe(previous);
    expect(active.seenCategoryIndexes).toHaveLength(1);
  });

  test('accepting enough distinct answers scores once and resets for the next round', () => {
    const active = apply(challenge(), { type: 'SUBMIT_ANSWERS', answers: [' Piano ', 'Violin'] });
    const [first, second] = active.answers;
    expect(active.answers.map(answer => answer.decision)).toEqual(['REVIEW', 'REVIEW']);
    const partial = gameReducer(active, { type: 'REVIEW_ANSWER', id: first.id, decision: 'ACCEPT' });
    expect(active.answers[0].decision).toBe('REVIEW');
    expect(partial.phase).toBe('ANSWER_CHALLENGE');
    const done = gameReducer(partial, { type: 'REVIEW_ANSWER', id: second.id, decision: 'ACCEPT' });
    expect(done.result).toEqual({ success: true, reason: 'BID_MET', playerId: active.currentBidderId });
    expect(done.players.map(player => player.score)).toEqual([1, 0]);
    expect(gameReducer(done, { type: 'REVIEW_ANSWER', id: second.id, decision: 'ACCEPT' })).toBe(done);
    const next = gameReducer(done, { type: 'NEXT_ROUND' });
    expect(next.phase).toBe('READY');
    expect(next.answers).toEqual([]);
    expect(next.result).toBeNull();
    const started = gameReducer(next, { type: 'START_ROUND' });
    expect(started.round).toBe(2);
    expect(started.players.map(player => player.avatar)).toEqual(active.players.map(player => player.avatar));
    expect(started.category).toEqual(categories[1]);
    expect(started.currentTurnId).toBe(started.players[1].id);
    expect(started.players[0].score).toBe(1);
  });

  test('marks exact normalized duplicates, refuses acceptance, and rechecks after removal', () => {
    const active = apply(challenge(3), { type: 'SUBMIT_ANSWERS', answers: ['  Snow   LEOPARD ', 'snow leopard', 'Tiger'] });
    const [first, duplicate] = active.answers;
    expect(duplicate.decision).toBe('DUPLICATE');
    expect(gameReducer(active, { type: 'REVIEW_ANSWER', id: duplicate.id, decision: 'ACCEPT' })).toBe(active);
    const accepted = gameReducer(active, { type: 'REVIEW_ANSWER', id: first.id, decision: 'ACCEPT' });
    expect(accepted.answers.filter(answer => answer.decision === 'ACCEPT')).toHaveLength(1);
    const removed = gameReducer(accepted, { type: 'REMOVE_ANSWER', id: first.id });
    expect(removed.answers[0].decision).toBe('REVIEW');
    expect(removed.answers[0].duplicateOf).toBeNull();
    expect(gameReducer(removed, { type: 'REMOVE_ANSWER', id: 'missing' })).toBe(removed);
  });

  test('editing changes the id, resets review and ignores stale validation', () => {
    const active = apply(challenge(3), { type: 'SUBMIT_ANSWERS', answers: ['piano', 'Piano'] });
    const original = active.answers[0];
    const edited = gameReducer(active, { type: 'EDIT_ANSWER', id: original.id, text: ' guitar ' });
    expect(edited.answers[0]).toMatchObject({ text: 'guitar', normalised_answer: 'guitar', decision: 'REVIEW' });
    expect(edited.answers[0].id).not.toBe(original.id);
    expect(edited.answers[1].decision).toBe('REVIEW');
    expect(gameReducer(edited, validation(original.id, 'ACCEPT', 'piano'))).toBe(edited);
    expect(gameReducer(edited, { type: 'EDIT_ANSWER', id: edited.answers[0].id, text: '  ' })).toBe(edited);
    const accepted = gameReducer(edited, { type: 'REVIEW_ANSWER', id: edited.answers[0].id, decision: 'ACCEPT' });
    const corrected = gameReducer(accepted, { type: 'EDIT_ANSWER', id: accepted.answers[0].id, text: 'harp' });
    expect(corrected.answers[0].decision).toBe('REVIEW');
  });

  test('applies AI verdicts and canonical names, but never accepts canonical duplicates', () => {
    const active = apply(challenge(3), { type: 'SUBMIT_ANSWERS', answers: ['JS', 'JavaScript', 'Python', 'Ruby'] });
    const [js, javascript, python, ruby] = active.answers;
    const first = gameReducer(active, validation(js.id, 'ACCEPT', 'JavaScript'));
    expect(first.answers[0]).toMatchObject({ decision: 'ACCEPT', normalised_answer: 'JavaScript', explanation: 'Checked', confidence: 0.9 });
    expect(first.answers[1].decision).toBe('DUPLICATE');
    expect(gameReducer(first, validation(javascript.id, 'ACCEPT', 'JavaScript'))).toBe(first);
    const second = gameReducer(first, validation(python.id, 'REJECT', 'Python'));
    const third = gameReducer(second, validation(ruby.id, 'DUPLICATE', 'Ruby'));
    expect(third.answers.map(answer => answer.decision)).toEqual(['ACCEPT', 'DUPLICATE', 'REJECT', 'DUPLICATE']);
    expect(gameReducer(third, validation(python.id, 'ACCEPT', 'Python'))).toBe(third);
  });

  test('AI normalization collisions with existing answers cannot count twice', () => {
    const active = apply(challenge(2), { type: 'SUBMIT_ANSWERS', answers: ['fiddle', 'violin'] });
    const first = gameReducer(active, validation(active.answers[0].id, 'ACCEPT', 'violin'));
    expect(first.phase).toBe('ANSWER_CHALLENGE');
    expect(first.answers.map(answer => answer.decision)).toEqual(['ACCEPT', 'DUPLICATE']);
  });

  test('refuses malformed submissions and ignores invalid-phase actions', () => {
    const active = challenge();
    expect(gameReducer(active, { type: 'SUBMIT_ANSWERS', answers: [] })).toBe(active);
    expect(gameReducer(active, { type: 'SUBMIT_ANSWERS', answers: ['good', ' '] })).toBe(active);
    expect(gameReducer(active, { type: 'BID', amount: 5 })).toBe(active);
    expect(gameReducer(active, { type: 'NEXT_ROUND' })).toBe(active);
    expect(gameReducer(active, { type: 'REVIEW_ANSWER', id: 'missing', decision: 'ACCEPT' })).toBe(active);
    const failed = gameReducer(active, { type: 'FAIL_CHALLENGE' });
    expect(failed.result).toEqual({ success: false, reason: 'HOST_ENDED', playerId: active.currentBidderId });
  });

  test('enforces the deadline on every challenge action, including late validation', () => {
    const active = apply(challenge(1), { type: 'SUBMIT_ANSWERS', answers: ['piano'] });
    expect(gameReducer(active, { type: 'EXPIRE_CHALLENGE' })).toBe(active);
    now.mockReturnValue(active.challengeDeadline! - 1);
    expect(gameReducer(active, { type: 'REVIEW_ANSWER', id: active.answers[0].id, decision: 'ACCEPT' }).result?.success).toBe(true);
    now.mockReturnValue(active.challengeDeadline!);
    const actions: Action[] = [
      { type: 'EXPIRE_CHALLENGE' }, { type: 'FAIL_CHALLENGE' }, { type: 'SUBMIT_ANSWERS', answers: ['x'] },
      { type: 'REVIEW_ANSWER', id: active.answers[0].id, decision: 'ACCEPT' },
      { type: 'EDIT_ANSWER', id: active.answers[0].id, text: 'x' }, { type: 'REMOVE_ANSWER', id: active.answers[0].id },
      validation(active.answers[0].id, 'ACCEPT', 'piano'),
    ];
    for (const action of actions) {
      const expired = gameReducer(active, action);
      expect(expired.result).toEqual({ success: false, reason: 'TIME_EXPIRED', playerId: active.currentBidderId });
      expect(expired.players[0].score).toBe(0);
    }
  });

  test('provides categories with rules and aliases', () => {
    expect(categories.length).toBeGreaterThanOrEqual(50);
    expect(categories.every(category => category.name && category.rules && Array.isArray(category.aliases))).toBe(true);
    expect(new Set(categories.map(category => category.name.toLowerCase())).size).toBe(categories.length);
  });
});