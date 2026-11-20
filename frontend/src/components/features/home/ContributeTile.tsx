import { faGithub } from '@fortawesome/free-brands-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { cn } from '@/lib/utils';
import { GlassPanel } from '../../atoms/GlassPanel';
import { PILL_ICON, PILL_LABEL, TILE_BODY, TILE_ICON, TILE_PANEL, TILE_PILL } from './footerTile';

export const CONTRIBUTE_URL = 'https://github.com/WE-Kaito/project-drasil';

/**
 * Neutral grey footer tile (human 2026-11-15) in the `DonateTile` pattern: the GitHub mark and a
 * flat "Contribute" link to the repository (new tab), not glass.
 * Below sm the whole tile is the control and shows only the icon (`aria-label` keeps the name;
 * `footerTile`, human 2026-11-15).
 */
export function ContributeTile() {
  return (
    <GlassPanel
      glare={false}
      data-testid="contribute-tile"
      role="region"
      aria-label="Contribute"
      className={TILE_PANEL}
    >
      <div
        className={cn(
          TILE_BODY,
          'bg-[linear-gradient(135deg,rgb(255_255_255/0.14),rgb(200_205_215/0.05))]',
        )}
      >
        <span aria-hidden className={cn(TILE_ICON, 'text-[#f0f3f6]')}>
          <FontAwesomeIcon icon={faGithub} />
        </span>
        <a
          href={CONTRIBUTE_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Contribute"
          className={cn(
            TILE_PILL,
            'bg-[#3d444d] hover:bg-[#2f353d] focus-visible:ring-neutral-200',
          )}
        >
          <span aria-hidden className={cn(PILL_ICON, 'text-[#f0f3f6]')}>
            <FontAwesomeIcon icon={faGithub} />
          </span>
          <span className={PILL_LABEL}>Contribute</span>
        </a>
      </div>
    </GlassPanel>
  );
}
