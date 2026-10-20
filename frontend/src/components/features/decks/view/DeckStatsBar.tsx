import { levelBarHeights, levelCounts, typeCounts, type Card } from '@drasil/shared';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { faChild, faDragon, faEgg, faMicrochip } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useMediaQuery } from '../../../../state/useMediaQuery';
import { LevelChart } from '../../../molecules/LevelChart';

const number = 'translate-y-[2px] font-awsum text-[14px] leading-none whitespace-nowrap';

function Stat({
  icon,
  label,
  children,
}: {
  icon: IconDefinition;
  label: string;
  children: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      data-testid={`stat-${label.toLowerCase()}`}
      className="flex shrink-0 flex-row items-center gap-1 max-md:gap-[3px]"
    >
      <FontAwesomeIcon aria-hidden icon={icon} className="h-4! w-4! text-[ghostwhite]" />
      <span className={number}>{children}</span>
    </div>
  );
}

/**
 * Deck stats (old DeckSelection `Stats`) in the deck window's title bar (divergence #13): main deck
 * size of 50, level chart (from md, scaled to 2/3 so its tallest bar is 12px), egg count of 5,
 * Option / Tamer / Digimon counts of the main deck. Font Awesome type icons at 16px (divergence #2),
 * AwsumSans 14px. Below md the level chart is not rendered (divergence #11).
 */
// NOTE: stats bar will be fully refactored later (human note 2026-10-18)
export function DeckStatsBar({ main, egg }: { main: readonly Card[]; egg: readonly Card[] }) {
  const types = typeCounts(main);
  // Below md the level chart is not rendered at all (not just hidden).
  const wide = useMediaQuery('(min-width: 768px)');
  return (
    <div
      data-testid="deck-stats"
      className="flex w-full flex-row items-center gap-[14px] whitespace-nowrap text-[ghostwhite] [text-shadow:0_0_3px_rgba(0,0,0,0.45)] max-md:gap-[7px]"
    >
      <span data-testid="stat-main" className={number}>
        {`${main.length} / 50`}
      </span>
      {wide && (
        <div className="relative h-[24px] w-[34px] shrink-0">
          <div className="absolute top-0 left-0 origin-top-left scale-[0.667]">
            <LevelChart
              heights={levelBarHeights(levelCounts(main))}
              className="h-[36px] w-[50px]"
            />
          </div>
        </div>
      )}
      <Stat icon={faEgg} label="Egg">{`${egg.length} / 5`}</Stat>
      <Stat icon={faMicrochip} label="Option">
        {String(types.option)}
      </Stat>
      <Stat icon={faChild} label="Tamer">
        {String(types.tamer)}
      </Stat>
      <Stat icon={faDragon} label="Digimon">
        {String(types.digimon)}
      </Stat>
    </div>
  );
}
