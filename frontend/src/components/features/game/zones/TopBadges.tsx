import { faShield, faShieldHalved } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useSmallCards } from '../../../../state/compact';
import type { TopCardInfo } from '../../../../state/topCardInfo';
import { KeywordOverflow, KeywordTag } from './KeywordOverflow';

/**
 * How many keyword tags a field card shows before the "+X" button (human 2026-11-15): all of up to
 * 4, else the first 3; with small cards (61×85 and below) all of up to 2, else the first 1.
 */
export function keywordsShown(count: number, small: boolean): number {
  if (small) return count >= 3 ? 1 : count;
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
 * the printed DP), security-attack modifier top left on a shield, "treated as" colours at the top
 * centre, keyword tags in one column down the right edge (all inside the card box, so fixed cells
 * never clip them; more than 4: the first 3 and a "+X" button opening all of them, divergence #134), level bottom left, ACE in the bottom-left corner. IMMUNE is a static overlay under every badge; SICK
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
      {/* IMMUNE comes first: positioned siblings paint in DOM order, so every badge and keyword
          chip below stays readable on top of it (human 2026-11-06). */}
      {info.immune && (
        <span
          aria-hidden
          data-testid="overlay-immune"
          title="Unaffected by effects"
          className="absolute top-1/2 left-1/2 grid size-7 -translate-1/2 place-items-center rounded-full border border-[rgba(190,235,255,0.9)] bg-[rgba(8,31,48,0.88)] text-[#9fe4ff] shadow-[0_0_6px_2px_rgba(71,190,255,0.6)]"
        >
          <FontAwesomeIcon icon={faShieldHalved} className="text-[13px]" />
        </span>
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
      {info.secAtk && (
        <span
          aria-hidden
          data-testid="badge-secatk"
          data-negative={info.secAtk.startsWith('-')}
          className="absolute top-0 left-0 grid size-6 place-items-center font-awsum text-[12px] text-[#49fcbd] data-[negative=true]:text-[#ff2190]"
        >
          <FontAwesomeIcon
            icon={faShield}
            className="absolute inset-0 m-auto text-[22px] text-[rgba(21,21,21,0.85)] drop-shadow-[0_0_2px_#5e65ee]"
          />
          <span className="relative">{info.secAtk}</span>
        </span>
      )}
      {info.colors.length > 0 && (
        <span
          aria-hidden
          data-testid="badge-colors"
          className="absolute top-0.5 left-1/2 flex -translate-x-1/2 gap-0.5 text-[10px]"
        >
          {info.colors.map((c) => (
            <span key={c}>{colorEmoji(c)}</span>
          ))}
        </span>
      )}
      {info.level !== null && (
        <span
          aria-hidden
          data-testid="badge-level"
          data-mega={mega}
          data-ace={info.ace !== null}
          // Flush with the card's left edge on black, square left / rounded right corners (human
          // 2026-11-15); with an ACE label it keeps a gap above it.
          className="absolute bottom-[calc(17%-3px)] left-0 rounded-r-[5px] bg-black p-[2px] font-awsum text-[13px] leading-none text-[ghostwhite] data-[mega=true]:bottom-[calc(7%-3px)] data-[ace=true]:bottom-[max(calc(17%-3px),21px)] data-[mega=true]:data-[ace=true]:bottom-[max(calc(7%-3px),21px)] min-[768px]:text-[15px]"
        >
          <span className="text-[0.55em]">Lv.</span>
          {info.level}
        </span>
      )}
      {/* SICK and TAUNT paint above every badge, incl. the security-attack shield and the DP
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
          2026-11-15). */}
      {info.keywords.length > 0 && (
        <span className="absolute top-5 right-0 flex flex-col items-end gap-0.5">
          {info.keywords.slice(0, shown).map((k) => (
            <KeywordTag key={k} keyword={k} testId="badge-keyword" aria-hidden />
          ))}
          {shown < info.keywords.length && (
            <KeywordOverflow keywords={info.keywords.slice(shown)} />
          )}
        </span>
      )}
    </div>
  );
}
