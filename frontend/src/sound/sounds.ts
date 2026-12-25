/**
 * The game's sound effects: the legacy `useSound` SFX, copied verbatim to `public/sounds/` (the
 * radio is `radio.ts`, ADR-077). Volume and delay per sound are the legacy
 * `playSound(src, volume, delay)` arguments; the SFX slider scales them (`sfxGainFactor`, × 1 at
 * its 80 % default; legacy had no SFX volume).
 */
export const SOUNDS = {
  'draw-card': { volume: 0.25 },
  /** Not wired since 2026-10-29 (UI clicks → button-press-new, memory → memory-minus); file kept. */
  'button-click': { volume: 0.35 },
  'reveal-card': { volume: 0.25 },
  'card-to-hand': { volume: 0.125 },
  'place-card': { volume: 1 },
  'trash-card': { volume: 0.9 },
  attack: { volume: 0.25 },
  'coin-flip': { volume: 0.1 },
  'security-reveal': { volume: 0.5 },
  'shuffle-deck': { volume: 0.6 },
  suspend: { volume: 1 },
  unsuspend: { volume: 0.15 },
  /** Legacy plays it 100 ms late (`playSound(…, 0.7, 100)`). */
  'opponent-place-card': { volume: 0.7, delayMs: 100 },
  'next-phase': { volume: 0.25 },
  'pass-turn': { volume: 0.7 },
  'next-attack-phase': { volume: 1 },
  'effect-attack': { volume: 0.1 },
  'activate-effect': { volume: 0.55 },
  'effect-target': { volume: 0.25 },
  'modify-card': { volume: 1 },
  // Supplied by the human (2026-10-29), not legacy; volume of the button-click they replace.
  'button-press-new': { volume: 0.35 },
  // Human 2026-10-29: plus at half, minus 25 % quieter than that 0.35. Every memory change plays
  // memory-minus since 2026-12-25 (human); memory-plus is not wired any more, the file is kept.
  'memory-plus': { volume: 0.175 },
  // half of the former 0.2625 (human 2026-12-25)
  'memory-minus': { volume: 0.13125 },
  // Rematch restart (human 2026-11-07, ADR-063): the applied `resetGame` online, the /playground Rematch.
  rematch: { volume: 0.6 },
  // Lobby sounds: copied, not wired yet.
  'player-joined': { volume: 0.6 },
  countdown: { volume: 0.95 },
  kick: { volume: 0.9 },
} as const satisfies Record<string, { volume: number; delayMs?: number }>;

export type SoundId = keyof typeof SOUNDS;

export const SOUND_IDS = Object.keys(SOUNDS) as SoundId[];

export const soundUrl = (id: SoundId) => `/sounds/${id}.mp3`;
