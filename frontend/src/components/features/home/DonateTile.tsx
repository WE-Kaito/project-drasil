import { faKoFi } from '@fortawesome/free-brands-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { GlassPanel } from '../../atoms/GlassPanel';

export const DONATE_URL = 'https://ko-fi.com/wekaito';

/**
 * Small pink Ko-fi tile beside the Discord bar (human 2026-11-12): the Ko-fi cup and a "Donate"
 * link (new tab). One glass layer like the Discord bar: the panel carries a pink tint, the link is
 * a flat pink pill, not glass.
 */
export function DonateTile() {
  return (
    <GlassPanel
      glare={false}
      data-testid="donate-tile"
      role="region"
      aria-label="Donate"
      className="w-auto shrink-0 rounded-md"
    >
      <div className="flex h-full items-center gap-3 bg-[linear-gradient(135deg,rgb(255_120_190/0.2),rgb(255_90_160/0.08))] px-3 py-2">
        <FontAwesomeIcon icon={faKoFi} aria-hidden className="shrink-0 text-xl text-[#ff8cc6]" />
        <a
          href={DONATE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="flex shrink-0 items-center gap-1.5 rounded-md bg-[#e8579b] px-3 py-1.5 text-sm font-semibold text-white outline-none hover:bg-[#d0437f] focus-visible:ring-2 focus-visible:ring-pink-200 max-sm:min-h-11"
        >
          Donate
        </a>
      </div>
    </GlassPanel>
  );
}
