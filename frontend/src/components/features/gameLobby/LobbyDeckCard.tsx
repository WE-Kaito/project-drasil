import type { DeckDto, StarterDeckDto } from '@drasil/shared';
import { faScroll } from '@fortawesome/free-solid-svg-icons';
import { playSfx } from '../../../sound/sfx';
import { GlassDropdown, type GlassDropdownProps } from '../../molecules/GlassDropdown';
import { cn } from '@/lib/utils';
import { DECK_PANEL_FRAME, DeckPanel } from '../decks/DeckPanel';

export interface LobbyDeckCardProps {
  /** The chosen deck; `undefined` shows the empty frame (loading, nothing playable). */
  deck: DeckDto | StarterDeckDto | undefined;
  /** The deck select; its glass bar sits on top of the tile. */
  select: Pick<GlassDropdownProps, 'groups' | 'value' | 'onChange' | 'disabled' | 'placeholder'>;
  /** "View deck" corner action. */
  onView: () => void;
}

/**
 * Game lobby deck block (human 2026-11-04/05): the deck select (`GlassDropdown` `sheen`:
 * highlight, hover sheen, glow) is the top section of the deck tile's frame — one framed object.
 * This wrapper draws the `/decks` panel frame (gradient, 12 px corners, luminous inset edge as an
 * overlay above both parts, soft outer shadow) around the bar and the panel (`framed={false}`);
 * the bar fills the frame's top edge to edge (rounded top = the frame's corners, square bottom),
 * replaces the panel's title band and ends exactly at the black grid, with only a faint 1 px
 * divider in the frame's edge colour. The corner action views the deck. Without a deck a dashed
 * area of the panel's size sits under the bar, so the block does not jump when the decks arrive.
 */
export function LobbyDeckCard({ deck, select, onView }: LobbyDeckCardProps) {
  return (
    <div
      data-testid="lobby-deck"
      // pt: the 40 px bar minus the panel's own title band (`DECK_PANEL_GRID_TOP` = 24.3 px), so
      // the bar ends exactly at the black grid.
      className={cn(
        'relative w-[286px] max-w-full pt-[15.7px] shadow-[0_6px_18px_-8px_rgba(0,0,0,0.6)]',
        DECK_PANEL_FRAME,
      )}
    >
      <GlassDropdown
        variant="sheen"
        label="Deck"
        {...select}
        className={cn(
          'absolute! inset-x-0 top-0 z-[3] h-10 w-full rounded-t-[12px] rounded-b-none border-0 text-[16px]',
          // the frame's divider instead of an own border; the hover / focus glow stays inside
          'shadow-[inset_0_-1px_0_rgba(148,224,255,0.3)]',
          'enabled:hover:shadow-[inset_0_-1px_0_rgba(148,224,255,0.45),inset_0_0_18px_var(--glass-glow)]',
          'focus-visible:shadow-[inset_0_-1px_0_rgba(148,224,255,0.45),inset_0_0_18px_var(--glass-glow)]',
        )}
      />
      {deck ? (
        <DeckPanel
          name={deck.name}
          main={deck.main}
          egg={deck.egg}
          coverCardNumber={deck.coverCardNumber}
          mainSleeveId={deck.mainSleeveId}
          eggSleeveId={deck.eggSleeveId}
          statistics={deck.statistics}
          title={null}
          framed={false}
          actionIcon={faScroll}
          actionLabel="View deck"
          onAction={() => {
            // Legacy deck panel: opening a deck played the draw sound.
            playSfx('draw-card');
            onView();
          }}
        />
      ) : (
        <div className="box-content h-[180px] w-[280px] max-w-[calc(100%-6px)] p-[3px]">
          <div className="h-full rounded-[10px] border border-dashed border-white/15" />
        </div>
      )}
      {/* The frame's luminous edge, over the bar too: it wraps the combined shape. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 z-[4] rounded-[12px] shadow-[inset_0_0_3px_0_rgba(148,224,255,0.4)]"
      />
    </div>
  );
}
