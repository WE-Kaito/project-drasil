import { GLASS_RING } from '../../../atoms/avatarRing';

/**
 * Board avatars with the player's name (human 2026-11-07, divergence #102).
 *
 * - Outside compact the badge is a flex column filling its cell: the name in the normal flow at
 *   the cell's end (opponent: first, at the top; own: last, at the bottom), one truncated line;
 *   the avatar area takes the rest (`flex-1 min-h-0`, a size container) and the sprite is a square
 *   of at most 128 px centred in that area, between the name and the opposite edge.
 * - Compact (the avatar stands in the board's right side column, beside the trash: own
 *   top-aligned with it, opponent mirrored) the sprite fills its small cell as before and the name
 *   leaves the flow: sideways (vertical text) in that column next to the avatar along the trash,
 *   own downwards from the avatar's bottom edge, opponent upwards from its top edge (rotated 180°),
 *   at most as long as the trash minus the avatar, truncated.
 * - The name's font is the page bar's matchup (`PLAYER_NAME_FONT`), so the two cannot drift apart.
 * - A seat with the Discord avatar option (ADR-065) shows that image instead of the sprite: the
 *   same box, perfectly round (compact: the largest circle in the cell) with a 5 px glass ring,
 *   never mirrored.
 */

/** Font of a player's name: the game page bar's "A vs B" and the board avatars. */
export const PLAYER_NAME_FONT = 'text-sm font-normal';

export const BADGE = 'absolute inset-0 flex flex-col compact:overflow-visible';

/** The avatar area: the cell minus the name (compact: the whole cell). */
export const AVATAR_AREA = 'relative min-h-0 flex-1 [container-type:size]';

export const AVATAR_SPRITE =
  'absolute inset-0 m-auto block size-[min(128px,100cqw,100cqh)] -scale-x-100 compact:size-full compact:scale-none';

export const AVATAR_ROUND = `absolute inset-0 m-auto block size-[min(128px,100cqw,100cqh)] compact:size-[min(100cqw,100cqh)] ${GLASS_RING}`;

const NAME = `${PLAYER_NAME_FONT} pointer-events-none block shrink-0 truncate text-center text-white/80 [text-shadow:0_1px_2px_rgb(0_0_0/0.8)] compact:absolute compact:left-1/2 compact:-translate-x-1/2 compact:h-[calc(var(--trash-cell-h)-100%-4px)] compact:[writing-mode:vertical-rl] compact:text-start`;

export const NAME_OWN = `${NAME} compact:top-[calc(100%+2px)]`;

export const NAME_OPP = `${NAME} compact:bottom-[calc(100%+2px)] compact:rotate-180`;
