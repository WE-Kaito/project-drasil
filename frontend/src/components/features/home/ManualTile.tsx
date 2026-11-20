import { faLightbulb } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useState } from 'react';
import { cn } from '@/lib/utils';
import { GlassPanel } from '../../atoms/GlassPanel';
import { PILL_ICON, PILL_LABEL, TILE_BODY, TILE_ICON, TILE_PANEL, TILE_PILL } from './footerTile';
import { ManualDialog } from './manual/ManualDialog';

/**
 * Footer tile (human 2026-11-15) in the `DonateTile` pattern, a very light lemony white-peach: a
 * lightbulb and a flat "Manual" pill (not glass) that opens the manual dialog.
 * Below sm the whole tile is the control and shows only the icon (`aria-label` keeps the name;
 * `footerTile`, human 2026-11-15).
 */
export function ManualTile() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <GlassPanel
        glare={false}
        data-testid="manual-tile"
        role="region"
        aria-label="Manual"
        className={TILE_PANEL}
      >
        <div
          className={cn(
            TILE_BODY,
            'bg-[linear-gradient(135deg,rgb(255_246_214/0.2),rgb(255_236_190/0.08))]',
          )}
        >
          <span aria-hidden className={cn(TILE_ICON, 'text-[#fff3c4]')}>
            <FontAwesomeIcon icon={faLightbulb} />
          </span>
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => setOpen(true)}
            aria-label="Manual"
            className={cn(
              TILE_PILL,
              'bg-[#fff4d6] text-[#4a3b14] hover:bg-[#ffecbc] focus-visible:ring-[#fff8e6]',
            )}
          >
            <span aria-hidden className={cn(PILL_ICON, 'text-[#fff3c4]')}>
              <FontAwesomeIcon icon={faLightbulb} />
            </span>
            <span className={PILL_LABEL}>Manual</span>
          </button>
        </div>
      </GlassPanel>
      {/* Outside the tile: the dialog inherits nothing from the tile's glass panel. */}
      <ManualDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}
