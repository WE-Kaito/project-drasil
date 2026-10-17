import {
  faBookAtlas,
  faDumbbell,
  faUsers,
  type IconDefinition,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useNavigate } from 'react-router';
import { GlassButton } from '../../atoms/GlassButton';

const tiles: { to: string; label: string; icon: IconDefinition }[] = [
  { to: '/decks', label: 'Decks', icon: faBookAtlas },
  { to: '/training', label: 'Training', icon: faDumbbell },
  { to: '/lobby', label: 'Lobby', icon: faUsers },
];

export function HomePage() {
  const navigate = useNavigate();
  return (
    <main className="mx-auto max-w-screen-md p-4">
      <nav aria-label="Main" className="grid gap-4 md:grid-cols-3">
        {tiles.map((tile) => (
          <GlassButton
            key={tile.to}
            blur={false}
            size="xl"
            fullWidth
            className="h-auto min-h-28 rounded-3xl py-6 md:min-h-40 [&>span:last-child]:flex-col [&>span:last-child]:gap-3"
            onClick={() => void navigate(tile.to)}
          >
            <FontAwesomeIcon icon={tile.icon} className="text-3xl" />
            <span>{tile.label}</span>
          </GlassButton>
        ))}
      </nav>
    </main>
  );
}
