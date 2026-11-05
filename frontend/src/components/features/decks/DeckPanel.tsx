import {
  TOKEN_IMAGE_PATH,
  cardImageUrl,
  colorStripeFromCounts,
  colorStripeGradient,
  deckReadiness,
  levelBarHeights,
  statisticsColors,
  statisticsLevels,
  type DeckReadiness,
  type DeckStatistics,
} from '@drasil/shared';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import {
  faCheck,
  faChild,
  faDragon,
  faEgg,
  faExclamation,
  faMicrochip,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { ReactNode } from 'react';
import { LevelChart } from '../../molecules/LevelChart';
import { eggSleeveUrl, showCardBackOnError, sleeveUrl } from '../../../data/sleeves';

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
   * Corner action (open / use / view). Leave all three out for a panel without the button.
   */
  actionIcon?: IconDefinition;
  actionLabel?: string;
  onAction?: () => void;
}

const readyChip: Record<DeckReadiness, { bg: string; icon: IconDefinition; title: string }> = {
  incomplete: { bg: 'bg-[#7a2d2d]', icon: faXmark, title: '' },
  restricted: {
    bg: 'bg-[#9c8a2f]',
    icon: faExclamation,
    title: 'Ready to play but violates current bans / restrictions.',
  },
  ready: { bg: 'bg-[#30603e]', icon: faCheck, title: 'Ready to play.' },
};

/** Title band text: top-left above the grid. */
const DECK_PANEL_TITLE_TEXT =
  'text-left text-[16px] font-normal text-[ghostwhite] [text-shadow:1px_1px_2px_black]';
const TITLE = `absolute top-[2px] left-[10px] max-w-[240px] ${DECK_PANEL_TITLE_TEXT}`;

const PANEL_BOX =
  'relative box-content flex h-[180px] w-[280px] shrink-0 items-end justify-center p-[3px]';

/** The panel's frame surface (gradient, inset luminous edge, 12 px corners). */
export const DECK_PANEL_FRAME =
  'rounded-[12px] bg-[linear-gradient(20deg,rgba(87,171,255,0.12)_0%,rgba(93,159,236,0.12)_70%,rgba(94,187,245,0.22)_100%)] shadow-[inset_0_0_3px_0_rgba(148,224,255,0.4)]';

const hoverGlow = 'hover:drop-shadow-[0_0_2px_rgba(87,160,255,0.5)] hover:contrast-[1.1]';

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
 * Read-only deck panel (old DeckPanel): cover, sleeves, ready chip, level chart, type counts and
 * colour stripe. Sizes and colours are the old app's. Panel and grid are `box-content` like the old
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
  actionIcon,
  actionLabel,
  onAction,
}: DeckPanelProps) {
  const readiness = deckReadiness(main, egg);
  const chip = readyChip[readiness];
  const chipTitle =
    readiness === 'incomplete'
      ? `Main Deck only has ${main.length} / 50 cards. Must be full to play.`
      : chip.title;
  const cover = coverCardNumber ? cardImageUrl(coverCardNumber) : TOKEN_IMAGE_PATH;

  return (
    <article aria-label={name} className={framed ? `${PANEL_BOX} ${DECK_PANEL_FRAME}` : PANEL_BOX}>
      {title !== undefined ? (
        <div className={`${TITLE} z-[2] flex`}>{title}</div>
      ) : (
        <h2 className={`${TITLE} overflow-x-clip`}>{name}</h2>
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

        {actionIcon && onAction && (
          <button
            type="button"
            aria-label={actionLabel}
            title={actionLabel}
            // Plays its own sound (deck open → draw-card), not the UI click.
            data-sfx="own"
            onClick={onAction}
            className="z-[1] col-[7] row-[1/3] flex h-[80%] w-[92%] translate-x-[10px] -translate-y-[11px] cursor-pointer items-center justify-center rounded-[0_10px_0_3px] bg-[linear-gradient(135deg,rgba(87,171,255,0.125)_0%,rgba(93,159,236,0.125)_70%,rgba(94,187,245,0.125)_98%,rgba(94,187,245,0.1)_100%)] shadow-[inset_5px_5px_30px_5px_rgba(255,255,255,0.05)] drop-shadow-[0_0_1px_rgba(0,0,0,0.5)] hover:bg-[linear-gradient(135deg,rgba(87,171,255,0.14)_0%,rgba(93,159,236,0.13)_70%,rgba(94,187,245,0.125)_98%,rgba(94,187,245,0.1)_100%)] hover:text-[#508dd3] active:text-[#3184e3] [&:active_svg]:scale-95"
          >
            <FontAwesomeIcon icon={actionIcon} className="text-[20px]" />
          </button>
        )}

        <img
          src={sleeveUrl(mainSleeveId)}
          alt="Main deck sleeve"
          onError={showCardBackOnError}
          className={`col-[4/6] row-[1/4] h-[71px] w-[53px] -translate-x-[2px] rounded-[2px] object-cover ${hoverGlow}`}
        />
        <img
          src={eggSleeveUrl(eggSleeveId)}
          alt="Egg deck sleeve"
          onError={showCardBackOnError}
          className={`absolute top-0 left-0 col-[6] row-[1/3] h-[71px] w-[53px] -translate-x-[5px] rounded-[2px] object-cover ${hoverGlow}`}
        />

        <div
          role="img"
          aria-label={chipTitle}
          title={chipTitle}
          data-readiness={readiness}
          className={`absolute top-0 left-0 col-[7] row-[3] flex size-[28px] translate-x-[12px] -translate-y-[12px] items-center justify-center rounded-[5px] font-[bolder] shadow-[inset_0_0_3px_0_rgba(0,0,0,1)] ${chip.bg}`}
        >
          <FontAwesomeIcon icon={chip.icon} />
        </div>

        {main.length > 0 && (
          <img
            src={cover}
            alt={`${name} cover`}
            onError={showCardBackOnError}
            className="col-[1/4] row-[1/7] max-h-full rounded-[6px] hover:drop-shadow-[0_0_3px_rgba(87,160,255,0.6)] hover:contrast-[1.1]"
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
