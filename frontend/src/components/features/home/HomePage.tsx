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
import { GlobalChatWindow } from './chat/GlobalChatWindow';

const tiles: { to: string; label: string; icon: IconDefinition }[] = [
  { to: '/decks', label: 'Decks', icon: faBookAtlas },
  { to: '/test', label: 'Test', icon: faVial },
  { to: '/game', label: 'Game', icon: faGamepad },
];

/**
 * Home: the main menu (thin clear-glass rows) left, a 1 px white divider fading out at both ends,
 * our own Discord bar right (ADR-072); below them, over the full width, the global chat window
 * (ADR-071). Below `md` everything stacks (menu, horizontal divider, Discord bar, chat). Every
 * glass layer sits on the background only (one glass layer per pixel).
 */
export function HomePage() {
  return (
    <main className="mx-auto flex max-w-screen-lg flex-col gap-6 p-4 md:py-10">
      <div className="flex flex-col items-stretch gap-6 md:flex-row md:gap-10">
        <nav aria-label="Main" className="flex w-full flex-col gap-2 md:w-64 lg:w-72">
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
        <div
          data-testid="home-divider"
          aria-hidden="true"
          className="h-px w-full shrink-0 bg-[linear-gradient(to_right,transparent,white,transparent)] md:h-auto md:w-px md:self-stretch md:bg-[linear-gradient(to_bottom,transparent,white,transparent)]"
        />
        <div className="min-w-0 md:flex-1">
          <DiscordBar />
        </div>
      </div>
      <GlobalChatWindow className="h-[32rem] max-md:h-[70dvh]" />
    </main>
  );
}
