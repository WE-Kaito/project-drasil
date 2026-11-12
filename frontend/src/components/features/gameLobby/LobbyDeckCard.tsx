import { faScroll } from '@fortawesome/free-solid-svg-icons';
import type { DeckDto, StarterDeckDto } from '@drasil/shared';
import type { ComponentProps } from 'react';
import { playSfx } from '../../../sound/sfx';
import { GlassDropdown, type GlassDropdownProps } from '../../molecules/GlassDropdown';
import { cn } from '@/lib/utils';
import { DECK_PANEL_FRAME, DeckPanel } from '../decks/DeckPanel';

export interface LobbyDeckCardProps {
  /** The chosen deck; `undefined` shows the empty frame (loading, nothing playable). */
  deck: DeckDto | StarterDeckDto | undefined;
  /** The deck select; its glass bar sits on top of the tile. */
  select: Pick<GlassDropdownProps, 'groups' | 'value' | 'onChange' | 'disabled' | 'placeholder'>;
  /** The tile's SHOW button: opens the deck dialog. */
  onView: () => void;
}

/**
 * The lobby deck block's bar position (top edge to edge, 40 px, rounded top = the frame's corners,
 * square bottom) and the frame's faint 1 px divider instead of an own border. Shared by the deck
 * select and the Starter Matchups card's title bar.
 */
export const LOBBY_BAR =
  'absolute! inset-x-0 top-0 z-[3] h-10 w-full rounded-t-[12px] rounded-b-none border-0 text-[16px] shadow-[inset_0_-1px_0_rgba(148,224,255,0.3)]';

/** The area below the bar: the deck panel's box (280 × 180 plus 3 px padding). */
export const LOBBY_FRAME_BODY = 'box-content h-[180px] w-[280px] max-w-[calc(100%-6px)] p-[3px]';

/**
 * The deck block's frame (the `/decks` panel frame: gradient, 12 px corners, soft outer shadow)
 * with the luminous inset edge as an overlay above everything inside. pt: the 40 px bar minus the
 * panel's own title band (`DECK_PANEL_GRID_TOP` = 24.3 px), so the bar ends exactly at the black
 * grid. Children: the bar (`LOBBY_BAR`) and a `LOBBY_FRAME_BODY`-sized body (or the deck panel).
 */
export function LobbyFrame({ className, children, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'relative w-[286px] max-w-full pt-[15.7px] shadow-[0_6px_18px_-8px_rgba(0,0,0,0.6)]',
        DECK_PANEL_FRAME,
        className,
      )}
      {...props}
    >
      {children}
      {/* The frame's luminous edge, over the bar too: it wraps the combined shape. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 z-[4] rounded-[12px] shadow-[inset_0_0_3px_0_rgba(148,224,255,0.4)]"
      />
    </div>
  );
}

/**
 * Game lobby deck block (human 2026-11-04/05): the deck select (`GlassDropdown` `sheen`:
 * highlight, hover sheen, glow) is the top section of the deck tile's frame — one framed object.
 * This wrapper draws the `/decks` panel frame (gradient, 12 px corners, luminous inset edge as an
 * overlay above both parts, soft outer shadow) around the bar and the panel (`framed={false}`);
 * the bar fills the frame's top edge to edge (rounded top = the frame's corners, square bottom),
 * replaces the panel's title band and ends exactly at the black grid, with only a faint 1 px
 * divider in the frame's edge colour. The scroll button (the dialogs' glass button), filling the
 * format column above the format icons, views the deck. Without a deck a dashed
 * area of the panel's size sits under the bar, so the block does not jump when the decks arrive.
 */
export function LobbyDeckCard({ deck, select, onView }: LobbyDeckCardProps) {
  return (
    <LobbyFrame data-testid="lobby-deck">
      <GlassDropdown
        variant="sheen"
        label="Deck"
        {...select}
        className={cn(
          LOBBY_BAR,
          // the hover / focus glow stays inside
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
          allowedFormats={deck.allowedFormats}
          title={null}
          framed={false}
          action={{
            text: 'LIST',
            label: 'View deck',
            icon: faScroll,
            onClick: () => {
              // Legacy deck panel: opening a deck played the draw sound.
              playSfx('draw-card');
              onView();
            },
          }}
        />
      ) : (
        <div className={LOBBY_FRAME_BODY}>
          <div className="h-full rounded-[10px] border border-dashed border-white/15" />
        </div>
      )}
    </LobbyFrame>
  );
}
