/**
 * The 5 px glassy ring of a round Discord avatar (ADR-065): only the game board, the end screen
 * and the profile preview use it; everywhere else the Discord avatar is round without a ring.
 */
export const GLASS_RING =
  'border-[5px] border-solid border-(--glass-border-glow) bg-(image:--glass-gradient) shadow-[0_0_10px_var(--glass-glow),0_4px_12px_-4px_rgb(0_0_0/0.6)]';
