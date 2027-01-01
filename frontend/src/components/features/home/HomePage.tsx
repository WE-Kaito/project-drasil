import {
  faBookAtlas,
  faGamepad,
  faGear,
  faIdBadge,
  faSeedling,
  faVial,
  type IconDefinition,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { ComponentProps } from 'react';
import { Link } from 'react-router';
import { cn } from '@/lib/utils';
import { usePendingUploads } from '../../../data/admin';
import { useIsAdmin } from '../../../data/useMe';
import { GlassRow } from '../../atoms/GlassRow';
import { DiscordBar } from './DiscordBar';
import { DiscordFeed } from './DiscordFeed';
import { ContributeTile } from './ContributeTile';
import { DonateTile } from './DonateTile';
import { ManualTile } from './ManualTile';
import { GlobalChatWindow } from './chat/GlobalChatWindow';

interface Tile {
  to: string;
  label: string;
  icon: IconDefinition;
}

const tiles: readonly Tile[] = [
  { to: '/game', label: 'Game', icon: faGamepad },
  { to: '/decks', label: 'Decks', icon: faBookAtlas },
  { to: '/playground', label: 'Playground', icon: faVial },
  { to: '/custom-card', label: 'Custom Cards', icon: faIdBadge },
];

const TILE_LINK =
  'group block rounded-md outline-none focus-visible:ring-1 focus-visible:ring-[color:var(--glass-border-glow)] focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-950';

function MenuTile({
  tile,
  className,
  labelClassName,
}: {
  tile: Tile;
  className?: string;
  labelClassName?: string;
}) {
  return (
    <Link to={tile.to} aria-label={tile.label} className={cn(TILE_LINK, className)}>
      <GlassRow>
        <div className="flex items-center gap-3 px-4 py-2.5 max-sm:gap-2 max-sm:px-3">
          <FontAwesomeIcon icon={tile.icon} className="w-5 shrink-0 text-base" />
          <span className={cn('truncate text-base font-semibold tracking-wide', labelClassName)}>
            {tile.label}
          </span>
        </div>
      </GlassRow>
    </Link>
  );
}

/**
 * A menu slot with a square icon link (`MenuSideLink`) at its right end: two sibling links, each
 * its own glass row; the tile gives up exactly the icon link's room, the slot keeps its size.
 */
function MenuSlot({
  tile,
  labelClassName,
  children,
  ...props
}: ComponentProps<'div'> & { tile: Tile; labelClassName?: string }) {
  return (
    <div className="flex gap-2 max-sm:gap-1.5" {...props}>
      <MenuTile tile={tile} className="min-w-0 flex-1" labelClassName={labelClassName} />
      {children}
    </div>
  );
}

/** The square icon-only link of a `MenuSlot`; `children` lie over its row (the gear's frame). */
function MenuSideLink({
  icon,
  iconClassName,
  children,
  ...props
}: Omit<ComponentProps<typeof Link>, 'className'> & {
  icon: IconDefinition;
  iconClassName?: string;
}) {
  return (
    <Link className={cn(TILE_LINK, 'relative shrink-0')} {...props}>
      {children}
      <GlassRow>
        {/* The tile's padding and line height on both axes: a square as high as the tile. */}
        <span className="grid size-11 place-items-center">
          <FontAwesomeIcon icon={icon} className={cn('text-base', iconClassName)} />
        </span>
      </GlassRow>
    </Link>
  );
}

/** Everyone (human 2027-01-01): the Decks slot also holds the link to the starter decks' page. */
function DecksSlot({ tile }: { tile: Tile }) {
  return (
    <MenuSlot tile={tile} data-testid="decks-slot">
      <MenuSideLink
        to="/starter-decks"
        aria-label="Starter decks"
        title="Starter decks"
        data-testid="starter-decks-link"
        icon={faSeedling}
      />
    </MenuSlot>
  );
}

/**
 * Admins (human 2026-12-31): the Custom Cards slot also holds the gear link to the review of the
 * uploads, in the header gavel's goldenrod.
 */
function AdminCustomCardsSlot({ tile }: { tile: Tile }) {
  const pending = usePendingUploads();
  return (
    // Phones: half a row minus the gear is too narrow for the label in one line, so it takes two
    // small ones in the height of one (2 × 12 px): the slot keeps its height.
    <MenuSlot
      tile={tile}
      labelClassName="max-sm:text-[13px] max-sm:leading-3 max-sm:whitespace-normal"
      data-testid="custom-cards-slot"
    >
      <MenuSideLink
        to="/custom-card/review"
        aria-label="Review custom card uploads"
        title={
          pending
            ? 'Review custom card uploads (cards are waiting for approval)'
            : 'Review custom card uploads'
        }
        data-testid="review-uploads-link"
        data-pending={pending}
        icon={faGear}
        iconClassName="text-[goldenrod]"
      >
        {/* While cards wait for approval the frame blinks yellow (human 2026-12-31): a goldenrod
            frame over the row's own border, opacity only (compositor); reduced motion keeps it
            steady. */}
        {pending && (
          <span
            aria-hidden
            data-testid="review-uploads-pending"
            className="pointer-events-none absolute inset-0 z-10 animate-[chat-unread_1.1s_ease-in-out_infinite] rounded-md border-2 border-[goldenrod] shadow-[0_0_8px_rgb(218_165_32/0.6)] motion-reduce:animate-none"
          />
        )}
      </MenuSideLink>
    </MenuSlot>
  );
}

/**
 * Home: the main menu (thin clear-glass rows) with the Discord news feed to its right (ADR-086;
 * below it on phones); below them, over the full width, the global chat
 * window (ADR-071); as the page's footer the Manual tile, our own Discord bar (ADR-072) and the Contribute
 * and Ko-fi tiles in one row (human 2026-11-12 / 2026-11-15; on phones four equal icon-only tiles). Below md the page fits the viewport (human 2026-11-15): `main` fills the
 * shell's remaining height and the chat is the flexible part (min 11rem; shorter screens scroll),
 * so the footer is visible without scrolling. Every glass layer sits on the background only (one
 * glass layer per pixel).
 */
export function HomePage() {
  const isAdmin = useIsAdmin();
  return (
    <main className="mx-auto flex max-w-screen-lg flex-col gap-6 p-4 max-md:flex-1 max-md:gap-3 max-md:pb-[calc(1rem+env(safe-area-inset-bottom))] md:py-10">
      {/* Menu + Discord news (ADR-086): side by side from md, the feed exactly as tall as the
          menu (absolutely filled, so its posts never stretch the row); on phones below it. */}
      <div className="flex flex-col gap-3 md:flex-row md:gap-4">
        {/* Phones: two tiles per row (human 2026-11-17). */}
        <nav
          aria-label="Main"
          className="grid w-full shrink-0 grid-cols-2 gap-2 md:flex md:w-64 md:flex-col lg:w-72"
        >
          {tiles.map((tile) => {
            if (tile.to === '/decks') return <DecksSlot key={tile.to} tile={tile} />;
            if (isAdmin && tile.to === '/custom-card')
              return <AdminCustomCardsSlot key={tile.to} tile={tile} />;
            return <MenuTile key={tile.to} tile={tile} />;
          })}
        </nav>
        <div className="relative min-w-0 md:flex-1">
          <DiscordFeed className="max-md:max-h-32 md:absolute md:inset-0" />
        </div>
      </div>
      {/* Phones: the flexible part between news and footer (basis 0, at least 11rem). */}
      <GlobalChatWindow className="h-[32rem] max-md:h-auto max-md:min-h-44 max-md:flex-1 max-md:basis-0" />
      {/* Footer (human 2026-11-12 / 2026-11-15): Manual (always first, human 2026-11-15), Discord
          bar, Contribute, Ko-fi; on phones one row of four equal icon tiles, each tile its own
          link / button. */}
      <footer
        data-testid="home-footer"
        className="flex min-w-0 shrink-0 items-stretch gap-3 max-sm:gap-2"
      >
        <ManualTile />
        <div className="flex min-w-0 flex-1 *:flex-1 max-sm:contents">
          <DiscordBar />
        </div>
        <ContributeTile />
        <DonateTile />
      </footer>
    </main>
  );
}
