import {
  LOBBY_MAX_PLAYERS,
  isLobbyFormat,
  lobbyFormatLabel,
  type RoomListing,
} from '@drasil/shared';
import {
  faArrowRightToBracket,
  faEye,
  faEyeSlash,
  faLock,
  faUser,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId, useState } from 'react';
import { useNavigate } from 'react-router';
import { setRoomPassword } from '../../../state/roomPasswords';
import { GlassDialog } from '../../atoms/GlassDialog';
import { GlassInput } from '../../atoms/GlassInput';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassTile } from '../../atoms/GlassTile';
import { useRoomList } from './useRoomList';

const formatLabel = (format: string) => (isLobbyFormat(format) ? lobbyFormatLabel(format) : format);

/**
 * Open rooms on `/game` (ADR-078), below the create section: the live list of public custom rooms
 * that are not full and not started, without rooms of users I block or who block me (filtered by
 * the server). Each row: title, leader, format, players x/2, spectators and Join (the room seats
 * me as a player while a seat is free).
 */
/**
 * Asks a password room's password (human 2026-11-09) and opens the room with it; the room checks
 * it (a wrong one ends on the game page's "Wrong room password.").
 */
function PasswordDialog({ room, onClose }: { room: RoomListing | null; onClose: () => void }) {
  const navigate = useNavigate();
  const titleId = useId();
  const [password, setPassword] = useState('');
  const join = () => {
    if (!room || password === '') return;
    setRoomPassword(room.gameId, password);
    void navigate(`/game/${room.gameId}`);
  };
  return (
    <GlassDialog
      open={room !== null}
      onClose={() => {
        setPassword('');
        onClose();
      }}
      labelledBy={titleId}
      header={
        <h2 id={titleId} className="flex items-center gap-2 text-base font-semibold text-sky-50">
          <FontAwesomeIcon icon={faLock} aria-hidden className="text-sm text-amber-200" />
          {room?.title}
        </h2>
      }
    >
      <form
        className="flex flex-col gap-3 p-1"
        onSubmit={(event) => {
          event.preventDefault();
          join();
        }}
      >
        <p className="text-sm text-white/70">This room needs a password.</p>
        <GlassInput
          type="password"
          aria-label="Room password"
          placeholder="Password"
          autoComplete="off"
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="h-10"
        />
        <GlassButton
          type="submit"
          blur={false}
          size="sm"
          disabled={password === ''}
          icon={<FontAwesomeIcon icon={faArrowRightToBracket} />}
          className="self-end"
        >
          Join
        </GlassButton>
      </form>
    </GlassDialog>
  );
}

export function RoomList({ disabled }: { disabled: boolean }) {
  const list = useRoomList();
  const [asking, setAsking] = useState<RoomListing | null>(null);
  const navigate = useNavigate();
  return (
    <GlassTile tone="neutral">
      <section aria-label="Open rooms" data-testid="room-list" className="flex flex-col gap-2 p-3">
        <h2 className="px-1 font-frutiger text-lg leading-5 font-bold text-[color:var(--headline-dodger)] [text-shadow:var(--headline-dodger-glow)]">
          Open rooms
        </h2>
        {list.status === 'loading' ? (
          <p role="status" className="px-1 text-sm text-white/60">
            Loading rooms…
          </p>
        ) : list.status === 'error' ? (
          <p role="alert" className="px-1 text-sm text-red-200">
            The room list is unavailable right now.
          </p>
        ) : list.rooms.length === 0 ? (
          <p className="px-1 text-sm text-white/60">No open rooms right now.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {list.rooms.map((room) => (
              <li
                key={room.gameId}
                data-testid="room-row"
                data-game-id={room.gameId}
                className="flex min-h-12 items-center gap-3 rounded-md px-2 py-1.5 hover:bg-white/5"
              >
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-sky-50">
                    {room.hasPassword && (
                      <FontAwesomeIcon
                        icon={faLock}
                        role="img"
                        aria-label="Password"
                        title="Password needed"
                        data-testid="room-lock"
                        className="shrink-0 text-xs text-amber-200"
                      />
                    )}
                    <span className="truncate" title={room.title}>
                      {room.title}
                    </span>
                  </span>
                  <span className="truncate text-xs text-white/60">
                    {room.leaderName} · {formatLabel(room.format)}
                  </span>
                </div>
                <span
                  className="flex shrink-0 items-center gap-1 text-xs text-white/70"
                  aria-label={`${room.players} of ${LOBBY_MAX_PLAYERS} players`}
                >
                  <FontAwesomeIcon icon={faUser} aria-hidden className="text-[10px]" />
                  {room.players}/{LOBBY_MAX_PLAYERS}
                </span>
                <span
                  className="flex shrink-0 items-center gap-1 text-xs text-white/70"
                  aria-label={
                    room.spectatorsAllowed ? `${room.spectators} spectators` : 'No spectators'
                  }
                >
                  <FontAwesomeIcon
                    icon={room.spectatorsAllowed ? faEye : faEyeSlash}
                    aria-hidden
                    className="text-[10px]"
                  />
                  {room.spectatorsAllowed ? room.spectators : ''}
                </span>
                <GlassButton
                  blur={false}
                  size="sm"
                  aria-label={`Join ${room.title}`}
                  disabled={disabled}
                  icon={<FontAwesomeIcon icon={faArrowRightToBracket} />}
                  onClick={() =>
                    room.hasPassword ? setAsking(room) : void navigate(`/game/${room.gameId}`)
                  }
                >
                  Join
                </GlassButton>
              </li>
            ))}
          </ul>
        )}
      </section>
      <PasswordDialog room={asking} onClose={() => setAsking(null)} />
    </GlassTile>
  );
}
