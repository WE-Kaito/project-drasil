import {
  TOKEN_IMAGE_PATH,
  colorStripeFromCounts,
  deckHasCustomCards,
  colorStripeGradient,
  levelBarHeights,
  statisticsColors,
  statisticsLevels,
  type DeckFormat,
  type DeckStatistics,
} from '@drasil/shared';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { faChild, faDragon, faEgg, faMicrochip } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId, type ReactNode, type SyntheticEvent } from 'react';
import { cn } from '@/lib/utils';
import { GlassButton } from '../../atoms/GlassButton';
import { LevelChart } from '../../molecules/LevelChart';
import { eggSleeveUrl, showCardBackOnError, sleeveUrl } from '../../../data/sleeves';
import { coverImageUrl } from '../../../data/useCards';
import { CustomCardMark } from '../../atoms/CustomCardMark';
import { DeckFormatIcons } from './DeckFormatIcons';

export interface DeckPanelProps {
  name: string;
  main: readonly string[];
  egg: readonly string[];
  /** Card image code of the cover; `null` shows the token image. */
  coverCardNumber: string | null;
  mainSleeveId: string;
  eggSleeveId: string;
  /** Counts computed server-side on save (ADR-034); the panel needs no card data. */
  statistics: DeckStatistics;
  /**
   * Replaces the name heading in the title band (same place and text style); `null` leaves the
   * band empty (the game lobby lays its deck select bar over it). The article stays named by
   * `name`.
   */
  title?: ReactNode;
  /**
   * `false`: no frame surface of its own (no gradient, inset glow or rounding; size and padding
   * kept) — for a caller that draws one frame around the panel and something joined to it (the
   * game lobby's deck select). Default `true`.
   */
  framed?: boolean;
  /**
   * The deck's server-computed formats (ADR-080): the format icon column (top right of the grid).
   * Leave out for a panel without it (the Starter deck pick).
   */
  allowedFormats?: readonly DeckFormat[];
  /**
   * The panel's button (human 2026-11-12: one place everywhere): icon only, the dialogs' glass
   * button, filling the format column between the inner box's top rim and the format icons
   * (`/decks`: pen on own decks, scroll on Browse decks; `/starter-decks`: scroll; the game lobby tile's scroll
   * button). Leave out for a panel without a button.
   */
  action?: {
    /**
     * The button's look (human 2026-11-12): both a slight cornflower blue tint; `edit` (the pen)
     * also gives the icon a very thin toxic green neon outline, 1 px inside its edge. `list` (the scroll: view the
     * deck) is the default.
     */
    kind?: 'list' | 'edit';
    /** Unused visually (only `icon` shows); kept as the button's short name. */
    text: string;
    label: string;
    icon?: IconDefinition;
    onClick: () => void;
  };
  /**
   * A small control in the frame's top right corner, in the glass title band (human 2026-11-12):
   * the publish toggle on own decks, the vote button in Browse. Never starts the tile's drag.
   */
  corner?: ReactNode;
  /** The owner's display name, small beside the deck name in the title band (Browse tiles). */
  owner?: string;
}

/** The button never starts the tile's reorder drag (pointer or keyboard, `SortableDeckPanel`). */
const keepFromDrag = (event: SyntheticEvent) => event.stopPropagation();

/** Title band text: top-left above the grid. */
const DECK_PANEL_TITLE_TEXT =
  'text-left text-[16px] font-normal text-[ghostwhite] [text-shadow:1px_1px_2px_black]';
const TITLE = `absolute top-[2px] left-[10px] max-w-[240px] ${DECK_PANEL_TITLE_TEXT}`;
/** With a corner control the name stops before it. */
const TITLE_BESIDE_CORNER = 'max-w-[200px] truncate';
/**
 * The dialogs' glass button, filling the format column from the inner box's top rim (its 6 px
 * padding) down to the format icons (the column's 5 px gap); 30 px wide, centred over the icons,
 * so it keeps ~6 px from the right rim.
 */
const INNER_BUTTON = 'h-auto min-h-0 w-[30px] flex-1 px-0 max-sm:min-h-0';

/**
 * A slight cornflower blue wash over the glass surface (human 2026-11-12); `!` like the glass
 * variant's own gradient, which it replaces (tailwind-merge keeps the last background image).
 */
const INNER_TINT =
  'bg-[image:linear-gradient(rgba(100,149,237,0.2),rgba(100,149,237,0.2)),var(--glass-gradient)]! hover:bg-[image:linear-gradient(rgba(100,149,237,0.28),rgba(100,149,237,0.28)),var(--glass-gradient-hover)]!';

/** Icon size inside the panel's button. */
const INNER_ICON_PX = 12;

/**
 * The pen with a very thin toxic green neon outline (human 2026-11-12) set 1 px inside its edge:
 * the icon's path stroked 2 px wide and clipped to the icon's own shape, so only the inner half
 * shows, with a faint glow (clipped alike). Font Awesome's path data, so it scales with the icon.
 */
function NeonOutlineIcon({ icon }: { icon: IconDefinition }) {
  const clip = useId();
  const [width, height, , , path] = icon.icon;
  const d = Array.isArray(path) ? path.join(' ') : path;
  const unit = height / INNER_ICON_PX;
  return (
    <svg
      aria-hidden
      data-testid="neon-outline-icon"
      viewBox={`0 0 ${width} ${height}`}
      className="h-[12px] w-auto overflow-visible"
    >
      <defs>
        <clipPath id={clip}>
          <path d={d} />
        </clipPath>
      </defs>
      <path d={d} fill="currentColor" />
      <path
        d={d}
        fill="none"
        stroke="#39ff14"
        strokeWidth={2 * unit}
        clipPath={`url(#${clip})`}
        className="[filter:drop-shadow(0_0_1px_rgba(57,255,20,0.8))]"
      />
    </svg>
  );
}

const PANEL_BOX =
  'relative box-content flex h-[180px] w-[280px] shrink-0 items-end justify-center p-[3px]';

/** The panel's frame surface (gradient, inset luminous edge, 12 px corners). */
export const DECK_PANEL_FRAME =
  'rounded-[12px] bg-[linear-gradient(20deg,rgba(87,171,255,0.12)_0%,rgba(93,159,236,0.12)_70%,rgba(94,187,245,0.22)_100%)] shadow-[inset_0_0_3px_0_rgba(148,224,255,0.4)]';

function TypeCount({
  area,
  icon,
  label,
  count,
  iconClass,
  small = false,
}: {
  area: string;
  icon: IconDefinition;
  label: string;
  count: number;
  iconClass?: string;
  /** Glyph 2px smaller (20px) inside the same 22px box. */
  small?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`relative flex translate-y-[3px] items-center justify-between ${area}`}
      data-testid={`count-${label.toLowerCase()}`}
    >
      <FontAwesomeIcon
        icon={icon}
        aria-hidden
        className={`${small ? 'h-[20px]!' : 'h-[22px]!'} w-[22px] text-[ghostwhite] ${iconClass ?? ''}`}
      />
      <span className="absolute top-0 left-[25px] font-cousine text-[16px]">{count}</span>
    </div>
  );
}

/**
 * Read-only deck panel (old DeckPanel): cover, sleeves, format icons (ADR-080; they replace the
 * old ready chip, divergence #116), level chart, type counts and colour stripe. Sizes and colours
 * are the old app's; cover and sleeves have no hover effect any more (human 2026-11-09). Panel and grid are `box-content` like the old
 * app (no global border-box): outer 286×186, grid 280×158.7 (flex-shrunk from 292), so the grid
 * starts 24.3px below the panel's top edge. All counts come from the deck's `statistics`, so
 * `/decks` loads no card list; the old "n missing cards" label and Hackmon cover are gone
 * (divergence #16). Cover and sleeves are chosen in the deck editor.
 */
export function DeckPanel({
  name,
  main,
  egg,
  coverCardNumber,
  mainSleeveId,
  eggSleeveId,
  statistics,
  title,
  framed = true,
  allowedFormats,
  action,
  corner,
  owner,
}: DeckPanelProps) {
  const cover = coverCardNumber ? coverImageUrl(coverCardNumber) : TOKEN_IMAGE_PATH;
  // ADR-091: a dark-yellow © before the title of a deck with custom cards (from the lists alone,
  // so `/decks` still needs no card data).
  const mark = deckHasCustomCards({ main, egg }) ? (
    <CustomCardMark className="mr-[5px] text-[0.85em]" />
  ) : null;

  return (
    <article aria-label={name} className={framed ? `${PANEL_BOX} ${DECK_PANEL_FRAME}` : PANEL_BOX}>
      {title !== undefined ? (
        <div className={`${TITLE} z-[2] flex`}>{title}</div>
      ) : owner !== undefined ? (
        <h2 className={cn(TITLE, 'flex items-baseline gap-[6px]', corner && 'max-w-[200px]')}>
          <span className="min-w-0 truncate">
            {mark}
            {name}
          </span>
          <span
            data-testid="deck-owner"
            className="max-w-[45%] shrink-0 truncate text-[11px] text-sky-200/75 [text-shadow:none]"
          >
            <span className="sr-only">by </span>
            {owner}
          </span>
        </h2>
      ) : (
        <h2 className={cn(TITLE, 'overflow-x-clip', corner && TITLE_BESIDE_CORNER)}>
          {mark}
          {name}
        </h2>
      )}
      {corner && (
        <div
          data-testid="deck-corner"
          className="absolute top-0 right-0 z-[3] flex"
          onMouseDown={keepFromDrag}
          onTouchStart={keepFromDrag}
          onKeyDown={keepFromDrag}
        >
          {corner}
        </div>
      )}
      <div
        data-testid="deck-panel-grid"
        className="relative box-content grid h-[81.5%] w-full grid-cols-[1fr_1fr_1fr_0.8fr_0.8fr_1.2fr_1.2fr] grid-rows-6 items-center justify-center gap-[4px] rounded-[10px] bg-[#070707] p-[6px] shadow-[inset_0_0_3px_0_rgba(0,0,0,0.7)]"
      >
        <LevelChart
          heights={levelBarHeights(statisticsLevels(statistics))}
          className="col-[4/6] row-[4/6] -translate-x-[3px] -translate-y-[12px]"
        />

        <TypeCount
          area="col-[6] row-[4]"
          icon={faDragon}
          label="Digimon"
          count={statistics.digimon}
        />
        <TypeCount
          area="col-[7] row-[4]"
          icon={faChild}
          small
          label="Tamer"
          count={statistics.tamer}
        />
        <TypeCount
          area="col-[6] row-[5]"
          icon={faMicrochip}
          small
          label="Option"
          count={statistics.option}
          iconClass="translate-y-[1px]"
        />
        <TypeCount area="col-[7] row-[5]" icon={faEgg} small label="Egg" count={egg.length} />

        {(allowedFormats || action) && (
          <div
            data-testid="deck-format-column"
            className={cn(
              'z-[1] col-[7] row-[1/4] flex translate-x-[6px] flex-col items-center gap-[5px] self-stretch',
              // below a corner button (edge / inner) the icons sit at the bottom of the column
              action ? 'justify-end' : 'justify-center',
            )}
          >
            {action && (
              <GlassButton
                blur={false}
                size="sm"
                type="button"
                aria-label={action.label}
                title={action.label}
                // Plays its own sound (deck open → draw-card), not the UI click.
                data-sfx="own"
                data-testid="deck-inner-action"
                onClick={action.onClick}
                onMouseDown={keepFromDrag}
                onTouchStart={keepFromDrag}
                onKeyDown={keepFromDrag}
                data-kind={action.kind ?? 'list'}
                className={cn(INNER_BUTTON, INNER_TINT)}
              >
                {action.icon &&
                  (action.kind === 'edit' ? (
                    <NeonOutlineIcon icon={action.icon} />
                  ) : (
                    <FontAwesomeIcon icon={action.icon} className="text-[12px]" />
                  ))}
              </GlassButton>
            )}
            {allowedFormats && <DeckFormatIcons main={main} egg={egg} allowed={allowedFormats} />}
          </div>
        )}

        <img
          src={sleeveUrl(mainSleeveId)}
          alt="Main deck sleeve"
          onError={showCardBackOnError}
          className="col-[4/6] row-[1/4] h-[71px] w-[53px] -translate-x-[2px] rounded-[2px] object-cover"
        />
        <img
          src={eggSleeveUrl(eggSleeveId)}
          alt="Egg deck sleeve"
          onError={showCardBackOnError}
          className="absolute top-0 left-0 col-[6] row-[1/3] h-[71px] w-[53px] -translate-x-[5px] rounded-[2px] object-cover"
        />

        {main.length > 0 && (
          <img
            src={cover}
            alt={`${name} cover`}
            onError={showCardBackOnError}
            className="col-[1/4] row-[1/7] max-h-full rounded-[6px]"
          />
        )}

        <div
          data-testid="color-stripe"
          className="col-[4/8] row-[6] h-[15px] w-full -translate-x-[2px] translate-y-[1px] rounded-[3px] shadow-[inset_0_0_2px_0_rgba(219,236,243,0.4)]"
          style={{
            background: colorStripeGradient(colorStripeFromCounts(statisticsColors(statistics))),
          }}
        />
      </div>
    </article>
  );
}
