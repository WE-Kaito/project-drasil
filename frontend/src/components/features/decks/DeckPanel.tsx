import {
  CHART_LEVELS,
  TOKEN_IMAGE_PATH,
  cardImageUrl,
  colorStripe,
  colorStripeGradient,
  deckReadiness,
  levelBarHeights,
  levelCounts,
  missingCount,
  resolveCard,
  typeCounts,
  type Card,
  type CardIndex,
  type DeckReadiness,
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
import { HACKMON_URL, eggSleeveUrl, showCardBackOnError, sleeveUrl } from '../../../data/sleeves';

export interface DeckPanelProps {
  name: string;
  main: readonly string[];
  egg: readonly string[];
  /** Card image code of the cover; `null` shows the token image. */
  coverCardNumber: string | null;
  mainSleeveId: string;
  eggSleeveId: string;
  /** Card lookup; `undefined` while the card list loads. */
  cards: CardIndex | undefined;
  actionIcon: IconDefinition;
  actionLabel: string;
  onAction: (resolved: { main: Card[]; egg: Card[] }) => void;
}

const EMPTY_INDEX: CardIndex = { byId: new Map(), byNumber: new Map() };

const readyChip: Record<DeckReadiness, { bg: string; icon: IconDefinition; title: string }> = {
  incomplete: { bg: 'bg-[#7a2d2d]', icon: faXmark, title: '' },
  restricted: {
    bg: 'bg-[#9c8a2f]',
    icon: faExclamation,
    title: 'Ready to play but violates current bans / restrictions.',
  },
  ready: { bg: 'bg-[#30603e]', icon: faCheck, title: 'Ready to play.' },
};

const hoverGlow = 'hover:drop-shadow-[0_0_2px_rgba(87,160,255,0.5)] hover:contrast-[1.1]';

/** Level 3–7 bars of the main deck's Digimon (old LevelDistribution). */
function LevelChart({ heights }: { heights: number[] }) {
  return (
    <div className="relative col-[4/6] row-[4/6] -translate-x-[3px] -translate-y-[12px]">
      <svg
        className="absolute left-[2px] h-[20px] w-[50px]"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="Level distribution"
        role="img"
      >
        {heights.map((height, i) => (
          <line
            key={CHART_LEVELS[i]}
            x1={5 + i * 11}
            y1={20}
            x2={5 + i * 11}
            y2={20 - height}
            stroke="white"
            strokeWidth="3"
          />
        ))}
      </svg>
      <div className="absolute top-[22px] left-[4px] flex w-[50px] justify-between text-[12px] text-white">
        {CHART_LEVELS.map((level) => (
          <span key={level}>{level}</span>
        ))}
      </div>
    </div>
  );
}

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
 * starts 24.3px below the panel's top edge. Sleeve/cover pickers, edit navigation and
 * drag-sort come with the deck editor.
 */
export function DeckPanel({
  name,
  main,
  egg,
  coverCardNumber,
  mainSleeveId,
  eggSleeveId,
  cards,
  actionIcon,
  actionLabel,
  onAction,
}: DeckPanelProps) {
  const index = cards ?? EMPTY_INDEX;
  const mainCards = main.map((id) => resolveCard(index, id));
  const eggCards = egg.map((id) => resolveCard(index, id));
  const types = typeCounts(mainCards);
  const missing = missingCount(mainCards) + missingCount(eggCards);
  const readiness = deckReadiness(main, egg);
  const chip = readyChip[readiness];
  const chipTitle =
    readiness === 'incomplete'
      ? `Main Deck only has ${main.length} / 50 cards. Must be full to play.`
      : chip.title;
  const cover = missing
    ? HACKMON_URL
    : coverCardNumber
      ? cardImageUrl(coverCardNumber)
      : TOKEN_IMAGE_PATH;

  return (
    <article
      aria-label={name}
      className="relative box-content flex h-[180px] w-[280px] shrink-0 items-end justify-center rounded-[12px] bg-[linear-gradient(20deg,rgba(87,171,255,0.12)_0%,rgba(93,159,236,0.12)_70%,rgba(94,187,245,0.22)_100%)] p-[3px] shadow-[inset_0_0_3px_0_rgba(148,224,255,0.4)]"
    >
      {missing > 0 && cards && (
        <span className="absolute bottom-[3px] left-[10px] z-[6] text-[16px] font-medium text-[crimson]">
          {`${missing} missing cards`}
        </span>
      )}
      <h2 className="absolute top-[2px] left-[10px] max-w-[240px] overflow-x-clip text-left text-[16px] font-normal text-[ghostwhite] [text-shadow:1px_1px_2px_black]">
        {name}
      </h2>
      <div className="relative box-content grid h-[81.5%] w-full grid-cols-[1fr_1fr_1fr_0.8fr_0.8fr_1.2fr_1.2fr] grid-rows-6 items-center justify-center gap-[4px] rounded-[10px] bg-[#070707] p-[6px] shadow-[inset_0_0_3px_0_rgba(0,0,0,0.7)]">
        <LevelChart heights={levelBarHeights(levelCounts(mainCards))} />

        <TypeCount area="col-[6] row-[4]" icon={faDragon} label="Digimon" count={types.digimon} />
        <TypeCount area="col-[7] row-[4]" icon={faChild} small label="Tamer" count={types.tamer} />
        <TypeCount
          area="col-[6] row-[5]"
          icon={faMicrochip}
          small
          label="Option"
          count={types.option}
          iconClass="translate-y-[1px]"
        />
        <TypeCount area="col-[7] row-[5]" icon={faEgg} small label="Egg" count={egg.length} />

        <button
          type="button"
          aria-label={actionLabel}
          title={actionLabel}
          onClick={() => onAction({ main: mainCards, egg: eggCards })}
          className="z-[1] col-[7] row-[1/3] flex h-[80%] w-[92%] translate-x-[10px] -translate-y-[11px] cursor-pointer items-center justify-center rounded-[0_10px_0_3px] bg-[linear-gradient(135deg,rgba(87,171,255,0.125)_0%,rgba(93,159,236,0.125)_70%,rgba(94,187,245,0.125)_98%,rgba(94,187,245,0.1)_100%)] shadow-[inset_5px_5px_30px_5px_rgba(255,255,255,0.05)] drop-shadow-[0_0_1px_rgba(0,0,0,0.5)] hover:bg-[linear-gradient(135deg,rgba(87,171,255,0.14)_0%,rgba(93,159,236,0.13)_70%,rgba(94,187,245,0.125)_98%,rgba(94,187,245,0.1)_100%)] hover:text-[#508dd3] active:text-[#3184e3] [&:active_svg]:scale-95"
        >
          <FontAwesomeIcon icon={actionIcon} className="text-[20px]" />
        </button>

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

        {cards && mainCards.length > 0 && (
          <img
            src={cover}
            alt={`${name} cover`}
            onError={showCardBackOnError}
            className={`col-[1/4] row-[1/7] max-h-full rounded-[6px] ${
              missing
                ? 'pointer-events-none -translate-x-[5px] -translate-y-[7px]'
                : 'hover:drop-shadow-[0_0_3px_rgba(87,160,255,0.6)] hover:contrast-[1.1]'
            }`}
          />
        )}

        <div
          data-testid="color-stripe"
          className="col-[4/8] row-[6] h-[15px] w-full -translate-x-[2px] translate-y-[1px] rounded-[3px] shadow-[inset_0_0_2px_0_rgba(219,236,243,0.4)]"
          style={{ background: colorStripeGradient(colorStripe([...mainCards, ...eggCards])) }}
        />
      </div>
    </article>
  );
}
