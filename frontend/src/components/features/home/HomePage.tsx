import {
  faBookAtlas,
  faGamepad,
  faVial,
  type IconDefinition,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Link } from 'react-router';
import { GlassRow } from '../../atoms/GlassRow';

const tiles: { to: string; label: string; icon: IconDefinition }[] = [
  { to: '/decks', label: 'Decks', icon: faBookAtlas },
  { to: '/test', label: 'Test', icon: faVial },
  { to: '/game', label: 'Game', icon: faGamepad },
];

const DISCORD_WIDGET_SRC = 'https://discord.com/widget?id=1150647855426568224&theme=dark';

/**
 * Home: two columns from `md` up — the main menu (thin clear-glass rows) left, a 1 px white
 * divider fading out at both ends, the Discord server widget right. Below `md` everything stacks
 * (menu, horizontal divider fading left / right, widget at most the content width). The widget is
 * not glass and sits on no glass pane (one glass layer per pixel).
 */
export function HomePage() {
  return (
    <main className="mx-auto flex max-w-screen-lg flex-col items-stretch gap-6 p-4 md:flex-row md:items-stretch md:justify-center md:gap-10 md:py-10">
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
      <section aria-label="Discord" className="flex justify-center md:block">
        <iframe
          title="Discord server"
          src={DISCORD_WIDGET_SRC}
          width={350}
          height={500}
          // React 19 no longer knows `allowTransparency`; the lowercase attribute is passed as is.
          {...{ allowtransparency: 'true' }}
          frameBorder={0}
          sandbox="allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts"
          loading="lazy"
          className="block max-w-full"
        />
      </section>
    </main>
  );
}
