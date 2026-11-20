import {
  LOBBY_FORMATS,
  LOBBY_MAX_PLAYERS,
  isLobbyFormat,
  lobbyFormatLabel,
  type LobbyFormat,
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
import { CustomCardMark } from '../../atoms/CustomCardMark';
import { GlassDialog } from '../../atoms/GlassDialog';
import { GlassInput } from '../../atoms/GlassInput';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassCheckbox } from '../../atoms/GlassCheckbox';
import { GlassSelect } from '../../atoms/GlassSelect';
import { GlassWindow } from '../../organisms/GlassWindow';
import { useRoomList } from './useRoomList';

const formatLabel = (format: string) => (isLobbyFormat(format) ? lobbyFormatLabel(format) : format);

/** A password room the user wants to enter (custom room list, Spectate list, friends panel). */
export interface PasswordTarget {
  gameId: string;
  title: string;
}

/**
 * Asks a password room's password (human 2026-11-09) and opens the room with it; the room checks
 * it (a wrong one ends on the game page's "Wrong room password."). `action`: the submit label
 * (Join; Spectate for a running game, ADR-081). `onOpen`: called right before navigating.
 */
export function PasswordDialog({
  room,
  onClose,
  action = 'Join',
  onOpen,
}: {
  room: PasswordTarget | null;
  onClose: () => void;
  action?: string;
  onOpen?: () => void;
}) {
  const navigate = useNavigate();
  const titleId = useId();
  const [password, setPassword] = useState('');
  const join = () => {
    if (!room || password === '') return;
    onOpen?.();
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
          {action}
        </GlassButton>
      </form>
    </GlassDialog>
  );
}

type Filter = LobbyFormat | 'all';

/**
 * The list area: n rows of 3rem (dividers inside) and the list's 0.5rem padding; at least
 * 5 rows, at most 20 (human 2026-11-11).
 */
const ROOM_LIST_CONTENT =
  'min-h-[calc(5*3rem+0.5rem)] max-h-[calc(20*3rem+0.5rem)] overflow-y-auto overscroll-contain';

/** The empty-list text for the active filters. */
const emptyText = (filter: Filter, hidePassword: boolean) =>
  `No open ${filter === 'all' ? '' : `${lobbyFormatLabel(filter)} `}rooms${
    hidePassword ? ' without a password' : ''
  } right now.`;

/**
 * Open rooms on `/game` (ADR-078), below the create section: the live list of public custom rooms
 * that are not full and not started, without rooms of users I block or who block me (filtered by
 * the server). A window like Spectate's (human 2026-11-09): title bar with "Hide password rooms"
 * and the format filter (All, the room formats); at least 5 rows tall, it grows with its rows up to
 * 20, then scrolls (human 2026-11-11). Each
 * row: title, leader, format, players x/2, spectators and Join (the room seats me as a player
 * while a seat is free; a password room asks first).
 */
export function RoomList({ disabled }: { disabled: boolean }) {
  const list = useRoomList();
  const [filter, setFilter] = useState<Filter>('all');
  const [hidePassword, setHidePassword] = useState(false);
  const [asking, setAsking] = useState<RoomListing | null>(null);
  const navigate = useNavigate();
  const rooms =
    list.status === 'live'
      ? list.rooms.filter(
          (r) => (filter === 'all' || r.format === filter) && !(hidePassword && r.hasPassword),
        )
      : [];
  return (
    <>
      <GlassWindow
        role="region"
        aria-label="Open rooms"
        data-testid="room-list"
        className="w-full"
        wrapControls
        title={
          <h2 className="truncate font-frutiger text-base font-bold text-[color:var(--headline-dodger)] [text-shadow:var(--headline-dodger-glow)]">
            Open rooms
          </h2>
        }
        controls={
          <div className="flex items-center gap-3">
            <GlassCheckbox
              label="Hide password rooms"
              data-testid="room-hide-password"
              checked={hidePassword}
              onChange={(e) => setHidePassword(e.target.checked)}
              labelClassName="text-xs text-sky-50/90"
            />
            <GlassSelect
              aria-label="Format"
              data-testid="room-format"
              value={filter}
              onChange={(e) => setFilter(e.target.value as Filter)}
              className="w-44 max-sm:w-36"
            >
              <option value="all">All formats</option>
              {LOBBY_FORMATS.map((format) => (
                <option key={format} value={format}>
                  {lobbyFormatLabel(format)}
                </option>
              ))}
            </GlassSelect>
          </div>
        }
        // Rows are 3rem high: at least 5 rows tall, grows with its rows up to 20, then scrolls
        // (human 2026-11-11).
        contentClassName={ROOM_LIST_CONTENT}
      >
        {list.status === 'loading' ? (
          <p role="status" className="p-4 text-sm text-white/60">
            Loading rooms…
          </p>
        ) : list.status === 'error' ? (
          <p role="alert" className="p-4 text-sm text-red-200">
            The room list is unavailable right now.
          </p>
        ) : rooms.length === 0 ? (
          <p data-testid="room-list-empty" className="p-4 text-sm text-white/60">
            {emptyText(filter, hidePassword)}
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-white/5 p-1">
            {rooms.map((room) => (
              <li
                key={room.gameId}
                data-testid="room-row"
                data-game-id={room.gameId}
                className="flex h-12 items-center gap-3 rounded-md px-2 py-1.5 hover:bg-white/5"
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
                    {room.customCardsAllowed && (
                      <CustomCardMark
                        label="Custom cards allowed"
                        testId="room-custom-cards"
                        className="text-xs"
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
      </GlassWindow>
      <PasswordDialog room={asking} onClose={() => setAsking(null)} />
    </>
  );
}
