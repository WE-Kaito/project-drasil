import { faCircleInfo } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { cn } from '@/lib/utils';
import { GlassButton } from '../../atoms/GlassButton';
import { SHEEN_CORNER_SHINE } from '../../molecules/GlassDropdown';
import { LOBBY_BAR, LOBBY_FRAME_BODY, LobbyFrame } from './LobbyDeckCard';

/**
 * In place of the deck block while "Starter Matchups" is selected (human 2026-11-08): the deck
 * block's frame at exactly its size (`LobbyFrame` + `LOBBY_FRAME_BODY`), with a static title bar
 * where the deck select sits (same place, surface and corner shine, no hover: it is not a
 * control), a one-line description of the mode and "Possible Games", which opens the matchups
 * dialog. Usable while a search runs.
 */
export function StarterInfoCard({ onInfo }: { onInfo: () => void }) {
  return (
    <LobbyFrame data-testid="starter-card">
      <div
        className={cn(
          LOBBY_BAR,
          'flex items-center overflow-hidden bg-[color:var(--glass-tint)] bg-[image:var(--glass-gradient)] pl-3 text-[ghostwhite]',
        )}
      >
        <span aria-hidden className={SHEEN_CORNER_SHINE} />
        <h2 className="relative truncate text-[16px] font-normal">Starter Matchups</h2>
      </div>
      {/* The body keeps the deck panel's box exactly; the content centres below the bar. */}
      <div className={LOBBY_FRAME_BODY}>
        <div className="flex h-full flex-col items-center justify-center gap-4 px-4 pt-6 text-center text-balance">
          <p className="text-sm leading-5 text-white/85">
            Beginner friendly, randomly selected pair of balanced starter decks from the same era.
          </p>
          <GlassButton
            blur={false}
            size="sm"
            icon={<FontAwesomeIcon icon={faCircleInfo} />}
            onClick={onInfo}
          >
            Possible Games
          </GlassButton>
        </div>
      </div>
    </LobbyFrame>
  );
}
