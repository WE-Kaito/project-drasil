import {
  LOBBY_FORMATS,
  isLobbyFormat,
  lobbyFormatLabel,
  type LobbyFormat,
  type SpectateListing,
  type SpectatePlayer,
} from '@drasil/shared';
import { faEye, faLock } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Avatar } from '../../atoms/Avatar';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassSelect } from '../../atoms/GlassSelect';
import { RoundAvatar } from '../../atoms/RoundAvatar';
import { GlassWindow } from '../../organisms/GlassWindow';
import { PasswordDialog, type PasswordTarget } from './RoomList';
import { useSpectateList } from './useRoomList';

/** The name a running game shows: its custom room title, or "Quick Play". */
export const spectateTitle = (game: SpectateListing) => game.title ?? 'Quick Play';

const formatLabel = (format: string) => (isLobbyFormat(format) ? lobbyFormatLabel(format) : format);

type Filter = LobbyFormat | 'all';

/**
 * The list area: n rows of 4.5rem (dividers inside) and the list's 0.5rem padding; at least
 * 10 rows, it grows with its rows up to 20, then scrolls (human 2026-11-11).
 */
const SPECTATE_CONTENT =
  'min-h-[calc(10*4.5rem+0.5rem)] max-h-[calc(20*4.5rem+0.5rem)] overflow-y-auto overscroll-contain';

function Contestant({ player, side }: { player: SpectatePlayer; side: 'left' | 'right' }) {
  return (
    <span
      data-testid="spectate-player"
      className="flex min-w-0 items-center gap-1.5 data-[side=right]:flex-row-reverse"
      data-side={side}
    >
      {player.discordAvatarUrl ? (
        <RoundAvatar src={player.discordAvatarUrl} alt="" className="size-7 shrink-0" />
      ) : (
        <Avatar
          avatarId={player.avatarId}
          alt=""
          className={side === 'left' ? 'size-7 shrink-0 -scale-x-100' : 'size-7 shrink-0'}
        />
      )}
      <span className="min-w-0 truncate text-sm text-sky-50" title={player.displayName}>
        {player.displayName}
      </span>
    </span>
  );
}

/**
 * `/game?view=spectate` (human 2026-11-09, ADR-081): a big window like the deck window, its
 * format filter in the title bar (All, the room formats incl. Quick Play's Standard / Starter
 * Matchups). Lists, live, the running games I may watch (the server filters: listed, spectators
 * allowed, no block with a player): the room name with its format, below it the two contestants,
 * right the Spectate button; a lock where I need the password (asked in a dialog). At least 10
 * rows tall, it grows with its rows up to 20, then scrolls (human 2026-11-11).
 */
export function SpectateView({ disabled }: { disabled: boolean }) {
  const list = useSpectateList();
  const [filter, setFilter] = useState<Filter>('all');
  const [asking, setAsking] = useState<PasswordTarget | null>(null);
  const navigate = useNavigate();
  const games =
    list.status === 'live' ? list.games.filter((g) => filter === 'all' || g.format === filter) : [];
  return (
    <>
      <GlassWindow
        data-testid="spectate-window"
        className="w-full"
        wrapControls
        title={
          <h2 className="flex items-center gap-2 truncate font-frutiger text-base font-bold text-[color:var(--headline-dodger)] [text-shadow:var(--headline-dodger-glow)]">
            Running games
          </h2>
        }
        controls={
          <GlassSelect
            aria-label="Format"
            data-testid="spectate-format"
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
        }
        contentClassName={SPECTATE_CONTENT}
      >
        {list.status === 'loading' ? (
          <p role="status" className="p-4 text-sm text-white/60">
            Loading games…
          </p>
        ) : list.status === 'error' ? (
          <p role="alert" className="p-4 text-sm text-red-200">
            The game list is unavailable right now.
          </p>
        ) : games.length === 0 ? (
          <p data-testid="spectate-empty" className="p-4 text-sm text-white/60">
            {filter === 'all'
              ? 'No games to spectate right now.'
              : `No ${lobbyFormatLabel(filter)} games to spectate right now.`}
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-white/5 p-1">
            {games.map((game) => (
              <li
                key={game.gameId}
                data-testid="spectate-row"
                data-game-id={game.gameId}
                className="flex h-[4.5rem] items-center gap-3 rounded-md px-2 py-2 hover:bg-white/5"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <span className="flex min-w-0 items-center gap-2">
                    {game.hasPassword && (
                      <FontAwesomeIcon
                        icon={faLock}
                        role="img"
                        aria-label="Password"
                        title="Password needed"
                        data-testid="spectate-lock"
                        className="shrink-0 text-xs text-amber-200"
                      />
                    )}
                    <span
                      data-testid="spectate-title"
                      className="truncate text-sm font-semibold text-sky-50"
                      title={spectateTitle(game)}
                    >
                      {spectateTitle(game)}
                    </span>
                    <span
                      data-testid="spectate-format-label"
                      className="shrink-0 rounded-full border border-white/15 px-2 py-px text-[11px] text-white/70"
                    >
                      {formatLabel(game.format)}
                    </span>
                  </span>
                  <span className="flex min-w-0 items-center gap-2">
                    <Contestant player={game.players[0]} side="left" />
                    <span className="shrink-0 text-xs text-white/45">vs</span>
                    <Contestant player={game.players[1]} side="right" />
                  </span>
                </div>
                <GlassButton
                  blur={false}
                  size="sm"
                  aria-label={`Spectate ${spectateTitle(game)}`}
                  disabled={disabled}
                  title={disabled ? 'Not available during a game' : undefined}
                  icon={<FontAwesomeIcon icon={faEye} />}
                  onClick={() =>
                    game.hasPassword
                      ? setAsking({ gameId: game.gameId, title: spectateTitle(game) })
                      : void navigate(`/game/${game.gameId}`)
                  }
                >
                  <span className="max-sm:sr-only">Spectate</span>
                </GlassButton>
              </li>
            ))}
          </ul>
        )}
      </GlassWindow>
      <PasswordDialog room={asking} action="Spectate" onClose={() => setAsking(null)} />
    </>
  );
}
