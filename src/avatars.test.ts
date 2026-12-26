import { expect, test } from '@jest/globals';
import { AVATARS, randomAvatar } from './avatars';

test('selects randomly from unused avatars', () => {
  expect(randomAvatar([], () => 0)).toBe(AVATARS[0]);
  expect(randomAvatar([], () => 0.999)).toBe(AVATARS[AVATARS.length - 1]);
  expect(randomAvatar([AVATARS[0]], () => 0)).toBe(AVATARS[1]);
});

test('reuses the pool when all avatars are taken', () => {
  expect(randomAvatar(AVATARS, () => 0)).toBe(AVATARS[0]);
});
