import { faKoFi } from '@fortawesome/free-brands-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { cn } from '@/lib/utils';
import { GlassPanel } from '../../atoms/GlassPanel';
import { PILL_ICON, PILL_LABEL, TILE_BODY, TILE_ICON, TILE_PANEL, TILE_PILL } from './footerTile';

export const DONATE_URL = 'https://ko-fi.com/wekaito';

/**
 * Small pink Ko-fi tile beside the Discord bar (human 2026-11-12): the Ko-fi cup and a "Donate"
 * link (new tab). One glass layer like the Discord bar: the panel carries a pink tint, the link is
 * a flat pink pill, not glass.
 * Below sm the whole tile is the control and shows only the icon (`aria-label` keeps the name;
 * `footerTile`, human 2026-11-15).
 */
export function DonateTile() {
  return (
    <GlassPanel
      glare={false}
      data-testid="donate-tile"
      role="region"
      aria-label="Donate"
      className={TILE_PANEL}
    >
      <div
        className={cn(
          TILE_BODY,
          'bg-[linear-gradient(135deg,rgb(255_120_190/0.2),rgb(255_90_160/0.08))]',
        )}
      >
        <span aria-hidden className={cn(TILE_ICON, 'text-[#ff8cc6]')}>
          <FontAwesomeIcon icon={faKoFi} />
        </span>
        <a
          href={DONATE_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Donate"
          className={cn(TILE_PILL, 'bg-[#e8579b] hover:bg-[#d0437f] focus-visible:ring-pink-200')}
        >
          <span aria-hidden className={cn(PILL_ICON, 'text-[#ff8cc6]')}>
            <FontAwesomeIcon icon={faKoFi} />
          </span>
          <span className={PILL_LABEL}>Donate</span>
        </a>
      </div>
    </GlassPanel>
  );
}
