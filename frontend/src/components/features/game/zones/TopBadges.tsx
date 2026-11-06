import { faFaceDizzy, faShield, faShieldHalved } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { TopCardInfo } from '../../../../state/topCardInfo';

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
 * centre, keyword tags down the right edge (all inside the card box, so fixed cells never clip them), level bottom left, ACE bottom right. SICK / TAUNT /
 * IMMUNE are static overlays (no infinite animations) painted underneath every badge. Pure presentation of the precomputed info.
 */
export function TopBadges({ info }: { info: TopCardInfo }) {
  const mega = (info.level ?? 0) >= 6;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-20 select-none">
      {/* The overlays come first: positioned siblings paint in DOM order, so every badge and
          keyword chip below stays readable on top of SICK / TAUNT / IMMUNE (human 2026-11-06). */}
      {info.sick && (
        <span
          data-testid="overlay-sick"
          title="Sick / stunned"
          className="absolute inset-x-1 top-1 bottom-1/4 grid place-items-center rounded bg-[rgba(1,78,114,0.35)] text-[22px] text-[goldenrod] drop-shadow-[0_0_4px_black]"
        >
          <FontAwesomeIcon icon={faFaceDizzy} />
        </span>
      )}
      {info.taunt && (
        <span
          data-testid="overlay-taunt"
          className="absolute inset-0 rounded-[5px] shadow-[0_0_10px_3px_rgba(255,0,0,0.7),inset_0_0_10px_3px_rgba(255,0,0,0.5)]"
        />
      )}
      {info.immune && (
        <span
          data-testid="overlay-immune"
          title="Unaffected by effects"
          className="absolute top-1/2 left-1/2 grid size-7 -translate-1/2 place-items-center rounded-full border border-[rgba(190,235,255,0.9)] bg-[rgba(8,31,48,0.88)] text-[#9fe4ff] shadow-[0_0_6px_2px_rgba(71,190,255,0.6)]"
        >
          <FontAwesomeIcon icon={faShieldHalved} className="text-[13px]" />
        </span>
      )}
      {info.dp !== null && (
        <span
          data-testid="badge-dp"
          data-trend={info.dpTrend}
          className="absolute -top-px right-0 rounded-[3px] border border-[#8b91fd] bg-[rgba(21,21,21,0.9)] px-0.5 pt-[3px] pb-px font-awsum text-[12px] leading-[0.9] text-[ghostwhite] shadow-[0_0_2px_black] data-[trend=-1]:text-[#ff2190] data-[trend=1]:text-[#49fcbd] min-[768px]:text-[14px]"
        >
          {info.dp}
        </span>
      )}
      {info.secAtk && (
        <span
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
          data-testid="badge-colors"
          className="absolute top-0.5 left-1/2 flex -translate-x-1/2 gap-0.5 text-[10px]"
        >
          {info.colors.map((c) => (
            <span key={c}>{colorEmoji(c)}</span>
          ))}
        </span>
      )}
      {info.keywords.length > 0 && (
        <span className="absolute top-5 right-0 flex max-h-[70%] flex-col flex-wrap-reverse gap-0.5">
          {info.keywords.map((k) => (
            <span
              key={k}
              data-testid="badge-keyword"
              className="h-4 rounded-full bg-[rgba(110,48,5,0.9)] px-1.5 text-[10px] leading-4 text-[ghostwhite]"
            >
              {k}
            </span>
          ))}
        </span>
      )}
      {info.level !== null && (
        <span
          data-testid="badge-level"
          data-mega={mega}
          className="absolute bottom-[17%] left-1 font-awsum text-[13px] text-[ghostwhite] drop-shadow-[0_0_1px_black] data-[mega=true]:bottom-[7%] min-[768px]:text-[15px]"
        >
          <span className="text-[0.55em]">Lv.</span>
          {info.level}
        </span>
      )}
      {info.ace && (
        <span
          data-mega={mega}
          className="absolute right-1 bottom-[17%] bg-[linear-gradient(320deg,#dedede,#8f8f8f)] bg-clip-text font-sakana text-[11px] leading-none text-transparent drop-shadow-[0_0_1px_black] data-[mega=true]:bottom-[7%]"
        >
          {info.ace}
        </span>
      )}
    </div>
  );
}
