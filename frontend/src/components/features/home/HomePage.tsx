import {
  faBookAtlas,
  faDumbbell,
  faUsers,
  type IconDefinition,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Link } from 'react-router';
import { GlassPanel } from '../../atoms/GlassPanel';

const tiles: { to: string; label: string; icon: IconDefinition }[] = [
  { to: '/decks', label: 'Decks', icon: faBookAtlas },
  { to: '/training', label: 'Training', icon: faDumbbell },
  { to: '/lobby', label: 'Lobby', icon: faUsers },
];

export function HomePage() {
  return (
    <main className="mx-auto max-w-screen-md p-4">
      <nav aria-label="Main" className="grid gap-4 md:grid-cols-3">
        {tiles.map((tile) => (
          <Link
            key={tile.to}
            to={tile.to}
            aria-label={tile.label}
            className="block rounded-3xl outline-none focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-950"
          >
            <GlassPanel hoverEffect>
              <div className="flex min-h-36 flex-col items-center justify-center gap-3 p-6">
                <FontAwesomeIcon icon={tile.icon} className="text-2xl" />
                <span className="text-lg font-semibold tracking-wide">{tile.label}</span>
              </div>
            </GlassPanel>
          </Link>
        ))}
      </nav>
    </main>
  );
}
