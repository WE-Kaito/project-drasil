import { useSmallCards } from '../../../../state/compact';
import type { TopCardInfo } from '../../../../state/topCardInfo';
import { KeywordOverflow, KeywordTag } from './KeywordOverflow';

/**
 * How many keyword tags a field card shows before the overflow button (human 2026-11-15): all of
 * up to 4, else the first 3 and "+X"; with small cards (61×85 and below, the mobile view) all of
 * up to 2, and from 3 on none at all: every keyword goes into the popover and the button shows
 * the total ("4", not "+3"; human 2026-12-25, before: the first 1 and "+X").
 */
export function keywordsShown(count: number, small: boolean): number {
  if (small) return count >= 3 ? 0 : count;
  return count > 4 ? 3 : count;
}

const COLOR_EMOJI: Record<string, string> = {
  Red: '🔴',
  Yellow: '🟡',
  Green: '🟢',
  Blue: '🔵',
  Purple: '🟣',
  Black: '⚫',
  White: '⚪',
};
export const colorEmoji = (c: string) => COLOR_EMOJI[c] ?? '';

/**
 * Badges over a stack's top card (legacy Card.tsx spans): DP top right (green above, pink below
 * the printed DP), security-attack modifier as a two-line "SA / +X" keyword-style tag left of the keyword column, "treated as" colours centred on the
 * left edge at half height (human 2026-12-25; before: top centre), keyword tags in one column down the right edge (all inside the card box, so fixed cells
 * never clip them; more than 4: the first 3 and a "+X" button opening the rest, divergence #134; small cards from 3 on: only a button with the total), level bottom left (the ACE chip is `AceLabel`, top-left corner, under this layer). IMMUNE is a static baby-blue arc of light above the top edge, under every badge; SICK
 * (the looping `sick.png` APNG, ADR-087, divergence #128) at the top-left and TAUNT (a pulsing 💢)
 * at the top-right corner paint above all of them (human 2026-11-15). Pure presentation of the
 * precomputed info. The layer takes no pointer events; only the "+X" button does. Every badge is
 * aria-hidden, the button is not.
 */
export function TopBadges({ info }: { info: TopCardInfo }) {
  const shown = keywordsShown(info.keywords.length, useSmallCards());
  const mega = (info.level ?? 0) >= 6;
  return (
    <div className="pointer-events-none absolute inset-0 z-20 select-none">
      {/* IMMUNE (human 2026-11-15; before: a shield in a glowing circle at the card's centre): an
          arc of baby-blue light just above the top edge, thickest in the middle, tapering and
          fading towards both ends. A static inline SVG, no filter: the glow is a wider, fainter
          crescent under the core one. First in DOM order, under every badge. */}
      {info.immune && (
        <svg
          aria-hidden
          data-testid="overlay-immune"
          viewBox="0 0 100 14"
          preserveAspectRatio="none"
          className="absolute bottom-[calc(100%+1px)] left-[-3%] h-[calc(var(--card-w)*0.17)] w-[106%] overflow-visible"
        >
          <path d="M0 13 Q50 -8 100 13 Q50 4 0 13 Z" className="fill-[url(#immune-arc-glow)]" />
          <path
            d="M3 12.5 Q50 -3 97 12.5 Q50 6 3 12.5 Z"
            className="fill-[url(#immune-arc-core)]"
          />
        </svg>
      )}
      {info.dp !== null && (
        <span
          aria-hidden
          data-testid="badge-dp"
          data-trend={info.dpTrend}
          className="absolute -top-px right-0 rounded-[3px] border border-[#8b91fd] bg-[rgba(21,21,21,0.9)] px-0.5 pt-[3px] pb-px font-awsum text-[12px] leading-[0.9] text-[ghostwhite] shadow-[0_0_2px_black] data-[trend=-1]:text-[#ff2190] data-[trend=1]:text-[#49fcbd] min-[768px]:text-[14px]"
        >
          {info.dp}
        </span>
      )}
      {info.colors.length > 0 && (
        <span
          aria-hidden
          data-testid="badge-colors"
          // Centred on the card's left edge at half height (human 2026-12-25; before: top
          // centre); several colours as a column, so every dot sits on the edge.
          className="absolute top-1/2 left-0 flex -translate-1/2 flex-col items-center gap-0.5 text-[10px] leading-none"
        >
          {info.colors.map((c) => (
            <span key={c} className="block">
              {colorEmoji(c)}
            </span>
          ))}
        </span>
      )}
      {info.level !== null && (
        <span
          aria-hidden
          data-testid="badge-level"
          data-mega={mega}
          // Flush with the card's left edge on black, square left / rounded right corners (human
          // 2026-11-15). An ACE card no longer moves it (human 2026-12-25: the ACE chip sits in the
          // top-left corner); compact: at least 14 px up, above the name banner (`StackName`;
          // 27 px over a dual card's two bands, `game.css`).
          className="absolute bottom-[calc(17%-3px)] left-0 rounded-r-[5px] bg-black p-[2px] font-awsum text-[13px] leading-none text-[ghostwhite] data-[mega=true]:bottom-[calc(7%-3px)] min-[768px]:text-[15px] compact:bottom-[max(calc(17%-3px),14px)] compact:data-[mega=true]:bottom-[max(calc(7%-3px),14px)]"
        >
          <span className="text-[0.55em]">Lv.</span>
          {info.level}
        </span>
      )}
      {/* SICK and TAUNT paint above every badge, incl. the DP
          (human 2026-11-15): positioned siblings paint in DOM order, so they come last. */}
      {info.sick && (
        // The APNG: 76² with 10 px glow padding around a 56² artwork, so a 34 % wide box shows the
        // artwork at a quarter of the card width; its centre sits 2 px inside the top-left corner
        // (human 2026-11-15; before: 5 px outside).
        // Inside the top card's box, so it turns with a suspended card like the other badges.
        <img
          data-testid="overlay-sick"
          src="/animations/sick.png"
          alt=""
          aria-hidden
          draggable={false}
          decoding="async"
          className="pointer-events-none absolute top-[2px] left-[2px] aspect-square w-[34%] max-w-none -translate-1/2"
        />
      )}
      {info.taunt && (
        // The label's 💢, centred on the top-right corner, gently zooming in and out with a faint
        // crimson glow (human 2026-11-15; before: a red glow around the whole card).
        <span
          aria-hidden
          data-testid="overlay-taunt"
          className="taunt-pulse absolute top-0 right-0 translate-x-1/2 -translate-y-1/2 text-[calc(var(--card-w)*0.22)] leading-none drop-shadow-[0_0_3px_rgba(220,20,60,0.55)]"
        >
          💢
        </span>
      )}
      {/* Keywords last: the topmost badges, over SICK / TAUNT and the stack count (human
          2026-11-15). The security-attack modifier is a keyword-style tag "SA" over "+X" in its
          own column, joined to the first keyword's left (human 2026-11-15; before: a number
          on a shield at the top-left corner). */}
      {(info.secAtk || info.keywords.length > 0) && (
        <span className="absolute top-5 right-0 flex items-start">
          {info.secAtk && (
            // Two lines "SA" (10 px) / "+X" (12 px), human 2026-11-15: the tag 1.45× a keyword
            // row high (23.2 px), centred on the first keyword's row so the tips meet (no gap), then
            // nudged 5 px right and 5 px down (human 2026-11-15).
            <span
              aria-hidden
              data-testid="badge-secatk"
              data-negative={info.secAtk.startsWith('-')}
              className="keyword-tag mt-[1.4px] translate-x-[5px] flex-col justify-center bg-[rgba(110,48,5,0.9)] text-[10px] text-[ghostwhite] [--kw-scale:1.45]"
            >
              <span className="text-[10px] leading-[0.95]">SA</span>
              {/* the old trend colours: aquamarine up, coral-pink down (human 2026-11-15) */}
              <span className="text-[12px] leading-[0.95] font-bold text-[#49fcbd] in-data-[negative=true]:text-[#ff2190]">
                {info.secAtk}
              </span>
            </span>
          )}
          {info.keywords.length > 0 && (
            <span className="flex flex-col items-end gap-0.5">
              {info.keywords.slice(0, shown).map((k) => (
                <KeywordTag key={k} keyword={k} testId="badge-keyword" aria-hidden />
              ))}
              {shown < info.keywords.length && (
                <KeywordOverflow keywords={info.keywords.slice(shown)} all={shown === 0} />
              )}
            </span>
          )}
        </span>
      )}
    </div>
  );
}
