import {
  levelBarHeights,
  levelCounts,
  typeCounts,
  type Card,
  type DeckFormat,
} from '@drasil/shared';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { faChild, faDragon, faEgg, faMicrochip } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useMediaQuery } from '../../../../state/useMediaQuery';
import { LevelChart } from '../../../molecules/LevelChart';
import { MarqueeStrip } from '../../../molecules/MarqueeStrip';
import { DeckFormatIcons } from '../DeckFormatIcons';

const number = 'translate-y-[2px] font-awsum text-[14px] leading-none whitespace-nowrap';

function Stat({
  icon,
  label,
  copy,
  children,
}: {
  icon: IconDefinition;
  label: string;
  copy: boolean;
  children: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      data-testid={copy ? undefined : `stat-${label.toLowerCase()}`}
      className="flex shrink-0 flex-row items-center gap-1 max-md:gap-[3px]"
    >
      <FontAwesomeIcon aria-hidden icon={icon} className="h-4! w-4! text-[ghostwhite]" />
      <span className={number}>{children}</span>
    </div>
  );
}

interface StatsProps {
  main: readonly Card[];
  egg: readonly Card[];
  /** The deck's two id lists and its allowed formats, for the format icons. */
  formats: { main: readonly string[]; egg: readonly string[]; allowed: readonly DeckFormat[] };
}

/** One run of the stats; `copy` (the marquee repeat) carries no test ids. */
function StatsRow({
  main,
  egg,
  formats,
  wide,
  copy,
}: StatsProps & { wide: boolean; copy: boolean }) {
  const types = typeCounts(main);
  return (
    <div
      data-testid={copy ? undefined : 'deck-stats-row'}
      className="flex flex-row items-center gap-[14px] whitespace-nowrap text-[ghostwhite] [text-shadow:0_0_3px_rgba(0,0,0,0.45)] max-md:gap-[7px]"
    >
      <span data-testid={copy ? undefined : 'stat-main'} className={number}>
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
      <Stat icon={faEgg} label="Egg" copy={copy}>{`${egg.length} / 5`}</Stat>
      <Stat icon={faMicrochip} label="Option" copy={copy}>
        {String(types.option)}
      </Stat>
      <Stat icon={faChild} label="Tamer" copy={copy}>
        {String(types.tamer)}
      </Stat>
      <Stat icon={faDragon} label="Digimon" copy={copy}>
        {String(types.digimon)}
      </Stat>
      <DeckFormatIcons
        layout="row"
        copy={copy}
        main={formats.main}
        egg={formats.egg}
        allowed={formats.allowed}
      />
    </div>
  );
}

/**
 * Deck stats (old DeckSelection `Stats`) in the deck window's title bar (divergence #13): main deck
 * size of 50, level chart (from md, scaled to 2/3 so its tallest bar is 12px), egg count of 5,
 * Option / Tamer / Digimon counts of the main deck, then the four format icons (divergence #118;
 * one wrench for a deck with custom cards, ADR-096).
 * Font Awesome type icons at 16px (divergence #2), AwsumSans 14px. Below md the level chart is not
 * rendered (divergence #11). Where the sort buttons would cover the stats, the strip clips them
 * with a fade towards the buttons and loops them (`MarqueeStrip`, divergence #118).
 */
// NOTE: stats bar will be fully refactored later (human note 2026-10-18)
export function DeckStatsBar(props: StatsProps) {
  // Below md the level chart is not rendered at all (not just hidden).
  const wide = useMediaQuery('(min-width: 768px)');
  return (
    <MarqueeStrip
      data-testid="deck-stats"
      className="w-full"
      copy={<StatsRow {...props} wide={wide} copy />}
    >
      <StatsRow {...props} wide={wide} copy={false} />
    </MarqueeStrip>
  );
}
