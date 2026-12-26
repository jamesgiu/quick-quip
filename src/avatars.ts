export const AVATARS = [
  '🦊', '🐸', '🐙', '🦄', '🐼', '🦁', '🐨', '🐯',
  '🐵', '🐧', '🦋', '🐝', '🐬', '🦩', '🐲', '🦦',
  '🐻', '🐰', '🐱', '🐶', '🦉', '🐢', '🦖', '🐳',
];

/** Pick an unused avatar when possible; reuse the full pool if all are taken. */
export function randomAvatar(used: string[], random: () => number = Math.random): string {
  const available = AVATARS.filter(avatar => !used.includes(avatar));
  const choices = available.length ? available : AVATARS;
  return choices[Math.floor(random() * choices.length)];
}
