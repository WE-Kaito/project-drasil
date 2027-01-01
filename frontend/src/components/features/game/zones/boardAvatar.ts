import { GLASS_RING } from '../../../atoms/avatarRing';

/**
 * Board avatars with the player's name (human 2026-11-07, divergence #102).
 *
 * - Outside compact the badge is a flex column filling its cell: the name in the normal flow at
 *   the cell's end (opponent: first, at the top; own: last, at the bottom), one truncated line;
 *   the avatar area takes the rest (`flex-1 min-h-0`, a size container) and the sprite is a square
 *   of at most 128 px centred in that area, between the name and the opposite edge.
 * - Compact (human 2026-11-15, #139: the avatar stands in the right side column, in the corner
 *   between the egg deck and the board edge, beside the deck; the opponent's mirrored) the sprite
 *   fills its cell; the own name is not shown (#138, the sprite's alt text keeps it), the top
 *   seat's name leaves the flow: sideways (vertical text, first letter on top) in the side
 *   column's outer strip (`--name-col`) right of the avatar and the egg deck, from the board edge
 *   down, never truncated (before: sideways beside the avatar, read upwards, truncated).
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

const NAME_SHADOW =
  'loose-label text-white/80 nature:text-white [text-shadow:0_1px_2px_rgb(0_0_0/0.8)]';

const NAME = `${PLAYER_NAME_FONT} pointer-events-none block shrink-0 truncate text-center ${NAME_SHADOW}`;

/** The own / bottom seat's name: not shown in compact (#138). */
export const NAME_OWN = `${NAME} compact:hidden`;

/**
 * The top seat's name. Compact (#138, #139): out of the flow, in the `--name-col` strip at the
 * side column's outer edge, right of the avatar and the egg deck, from the avatar's top edge (the board edge) downwards; vertical, first letter on
 * top, whole (no ellipsis): a name longer than avatar + egg deck runs on down the strip towards
 * the PASS TURN / UNSUSPEND ALL button.
 */
export const NAME_OPP = `${NAME} compact:absolute compact:top-0 compact:left-[calc(100%+1px)] compact:h-[calc(var(--trash-cell-h)*1.5+2px)] compact:w-(--name-col) compact:overflow-visible compact:text-clip compact:leading-(--name-col) compact:whitespace-nowrap compact:[writing-mode:vertical-rl] compact:text-start`;
