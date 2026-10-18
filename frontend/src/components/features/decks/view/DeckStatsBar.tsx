import { levelBarHeights, levelCounts, typeCounts, type Card } from '@drasil/shared';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { faChild, faDragon, faEgg, faMicrochip } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useMediaQuery } from '../../../../state/useMediaQuery';
import { LevelChart } from '../../../molecules/LevelChart';

const number =
  'translate-y-[4px] font-awsum text-[25px] max-md:translate-y-[3px] max-md:text-[18px]';

function Stat({
  icon,
  label,
  wide = false,
  children,
}: {
  icon: IconDefinition;
  label: string;
  /** The old Option icon was 50px instead of 45px (32px instead of 28px below md). */
  wide?: boolean;
  children: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      data-testid={`stat-${label.toLowerCase()}`}
      className="flex flex-row items-center justify-center"
    >
      <span
        aria-hidden
        className={`flex h-[45px] items-center justify-center max-md:h-[28px] ${wide ? 'w-[50px] translate-y-px max-md:w-[32px]' : 'w-[45px] max-md:w-[28px]'}`}
      >
        <FontAwesomeIcon icon={icon} className="h-[24px]! text-[ghostwhite] max-md:h-[15px]!" />
      </span>
      <span className={number}>{children}</span>
    </div>
  );
}

/**
 * Deck stats bar (old DeckSelection `Stats`): main deck size of 50, level chart, egg count of 5,
 * Option / Tamer / Digimon counts of the main deck. Type icons are Font Awesome (divergence #2); pale
 * pink surface instead of the old blue, same width as the stacks below (divergence #9). Below md:
 * full screen width, smaller numbers and icons, no level chart (divergence #11).
 */
// NOTE: stats bar will be fully refactored later (human note 2026-10-18)
export function DeckStatsBar({ main, egg }: { main: readonly Card[]; egg: readonly Card[] }) {
  const types = typeCounts(main);
  // Below md the level chart is not rendered at all (not just hidden).
  const wide = useMediaQuery('(min-width: 768px)');
  return (
    <div
      data-testid="deck-stats"
      className="flex w-full flex-row items-center justify-evenly rounded-t-[12px] bg-[rgba(255,214,231,0.24)] [text-shadow:0_0_3px_rgba(0,0,0,0.45)] max-md:rounded-none max-md:py-1"
    >
      <span data-testid="stat-main" className={number}>
        {`${main.length} / 50`}
      </span>
      {wide && (
        <div className="w-[50px] translate-y-[3px] scale-110">
          <LevelChart heights={levelBarHeights(levelCounts(main))} className="h-[36px] w-[50px]" />
        </div>
      )}
      <div className="flex flex-row gap-[24px] max-md:gap-[10px]">
        <Stat icon={faEgg} label="Egg">{`${egg.length} / 5`}</Stat>
        <Stat icon={faMicrochip} label="Option" wide>
          {String(types.option)}
        </Stat>
        <Stat icon={faChild} label="Tamer">
          {String(types.tamer)}
        </Stat>
        <Stat icon={faDragon} label="Digimon">
          {String(types.digimon)}
        </Stat>
      </div>
    </div>
  );
}
