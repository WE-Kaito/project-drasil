import {
  faBookAtlas,
  faGamepad,
  faVial,
  type IconDefinition,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Link } from 'react-router';
import { GlassRow } from '../../atoms/GlassRow';
import { DiscordBar } from './DiscordBar';
import { DiscordFeed } from './DiscordFeed';
import { DonateTile } from './DonateTile';
import { GlobalChatWindow } from './chat/GlobalChatWindow';

const tiles: { to: string; label: string; icon: IconDefinition }[] = [
  { to: '/decks', label: 'Decks', icon: faBookAtlas },
  { to: '/test', label: 'Test', icon: faVial },
  { to: '/game', label: 'Game', icon: faGamepad },
];

/**
 * Home: the main menu (thin clear-glass rows) with the Discord news feed to its right (ADR-086;
 * below it on phones); below them, over the full width, the global chat
 * window (ADR-071); as the page's footer our own Discord bar (ADR-072) and the Ko-fi tile in one
 * row (human 2026-11-12; the divider between menu and Discord bar went with it). Every glass layer
 * sits on the background only (one glass layer per pixel).
 */
export function HomePage() {
  return (
    <main className="mx-auto flex max-w-screen-lg flex-col gap-6 p-4 md:py-10">
      {/* Menu + Discord news (ADR-086): side by side from md, the feed exactly as tall as the
          menu (absolutely filled, so its posts never stretch the row); on phones below it. */}
      <div className="flex flex-col gap-3 md:flex-row md:gap-4">
        <nav aria-label="Main" className="flex w-full shrink-0 flex-col gap-2 md:w-64 lg:w-72">
          {tiles.map((tile) => (
            <Link
              key={tile.to}
              to={tile.to}
              aria-label={tile.label}
              className="group block rounded-md outline-none focus-visible:ring-1 focus-visible:ring-[color:var(--glass-border-glow)] focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-950"
            >
              <GlassRow>
                <div className="flex items-center gap-3 px-4 py-2.5">
                  <FontAwesomeIcon icon={tile.icon} className="w-5 text-base" />
                  <span className="text-base font-semibold tracking-wide">{tile.label}</span>
                </div>
              </GlassRow>
            </Link>
          ))}
        </nav>
        <div className="relative min-w-0 md:flex-1">
          <DiscordFeed className="max-md:max-h-64 md:absolute md:inset-0" />
        </div>
      </div>
      <GlobalChatWindow className="h-[32rem] max-md:h-[70dvh]" />
      {/* Footer (human 2026-11-12): the Discord bar and the Ko-fi tile in one row. */}
      <footer data-testid="home-footer" className="flex min-w-0 items-stretch gap-3">
        <div className="flex min-w-0 flex-1 *:flex-1">
          <DiscordBar />
        </div>
        <DonateTile />
      </footer>
    </main>
  );
}
