import {
  TOKEN_IMAGE_PATH,
  cardImageUrl,
  colorStripeFromCounts,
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
import type { ReactNode, SyntheticEvent } from 'react';
import { cn } from '@/lib/utils';
import { GlossButton } from '../../atoms/GlossButton';
import { LevelChart } from '../../molecules/LevelChart';
import { eggSleeveUrl, showCardBackOnError, sleeveUrl } from '../../../data/sleeves';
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
   * The panel's button (human 2026-11-09). `edge`: a glossy liquid-glass button overlapping the
   * tile's top edge (half outside), top right (`/decks`: edit / use); `inside`: a small one above
   * the format icons (the lobby tile's SHOW). Leave out for a panel without a button.
   */
  action?: {
    placement: 'edge' | 'inside';
    text: string;
    label: string;
    icon: IconDefinition;
    onClick: () => void;
  };
}

/** The button never starts the tile's reorder drag (pointer or keyboard, `SortableDeckPanel`). */
const keepFromDrag = (event: SyntheticEvent) => event.stopPropagation();

/** Title band text: top-left above the grid. */
const DECK_PANEL_TITLE_TEXT =
  'text-left text-[16px] font-normal text-[ghostwhite] [text-shadow:1px_1px_2px_black]';
const TITLE = `absolute top-[2px] left-[10px] max-w-[240px] ${DECK_PANEL_TITLE_TEXT}`;
/** With the edge button the name stops before it. */
const TITLE_BESIDE_EDGE = 'max-w-[178px] truncate';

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
}: DeckPanelProps) {
  const edge = action?.placement === 'edge';
  const cover = coverCardNumber ? cardImageUrl(coverCardNumber) : TOKEN_IMAGE_PATH;

  return (
    <article aria-label={name} className={framed ? `${PANEL_BOX} ${DECK_PANEL_FRAME}` : PANEL_BOX}>
      {title !== undefined ? (
        <div className={`${TITLE} z-[2] flex`}>{title}</div>
      ) : (
        <h2 className={cn(TITLE, 'overflow-x-clip', edge && TITLE_BESIDE_EDGE)}>{name}</h2>
      )}
      {action && edge && (
        <GlossButton
          type="button"
          aria-label={action.label}
          title={action.label}
          // Plays its own sound (deck open → draw-card), not the UI click.
          data-sfx="own"
          data-testid="deck-edge-action"
          icon={<FontAwesomeIcon icon={action.icon} className="text-[11px]" />}
          onClick={action.onClick}
          onMouseDown={keepFromDrag}
          onTouchStart={keepFromDrag}
          onKeyDown={keepFromDrag}
          className="absolute top-0 right-[12px] z-[3] h-[24px] -translate-y-1/2 gap-1 px-3 text-[11px] tracking-[2px] max-sm:min-h-0"
        >
          {action.text}
        </GlossButton>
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

        {(allowedFormats || (action && !edge)) && (
          <div className="z-[1] col-[7] row-[1/4] flex translate-x-[6px] flex-col items-center justify-center gap-[4px] self-stretch">
            {action && !edge && (
              <GlossButton
                type="button"
                aria-label={action.label}
                title={action.label}
                data-sfx="own"
                data-testid="deck-inside-action"
                icon={<FontAwesomeIcon icon={action.icon} className="text-[7px]" />}
                onClick={action.onClick}
                className="h-[13px] gap-[3px] rounded-[3px] px-[5px] text-[8px] leading-none tracking-[1px] max-sm:min-h-0"
              >
                {action.text}
              </GlossButton>
            )}
            {allowedFormats && (
              <DeckFormatIcons
                main={main}
                egg={egg}
                allowed={allowedFormats}
                className={action && !edge ? 'gap-[2px]' : 'gap-[4px]'}
                iconClassName={action && !edge ? 'size-[11px]' : 'size-[14px]'}
              />
            )}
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
