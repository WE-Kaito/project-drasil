import {
  LOBBY_FORMATS,
  LOBBY_PASSWORD_MAX,
  LOBBY_TITLE_MAX,
  defaultLobbyTitle,
  isLobbyFormat,
  lobbyFormatDescription,
  lobbyFormatLabel,
  type LobbyFormat,
  type LobbyVisibility,
} from '@drasil/shared';
import { faEye, faEyeSlash, faLock, faLockOpen, faPlus } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId, useState } from 'react';
import { useNavigate } from 'react-router';
import { createLobbyErrorText, useCreateLobby } from '../../../data/lobbies';
import { useMe } from '../../../data/useMe';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassInput } from '../../atoms/GlassInput';
import { GlassTile } from '../../atoms/GlassTile';
import { GlassDropdown } from '../../molecules/GlassDropdown';
import { ViewToggle } from '../../molecules/ViewToggle';
import { readQuickPlayPrefs } from './quickPlayStore';

/** The format select's options: the four deck formats, then Starter Matchups (a mode, ADR-080). */
const FORMAT_GROUPS = [
  {
    label: 'Format',
    options: LOBBY_FORMATS.map((format) => ({
      value: format,
      label: lobbyFormatLabel(format),
      description: lobbyFormatDescription(format),
    })),
  },
];

const COLUMN = 'flex min-w-0 flex-col items-stretch gap-3';
const FIELD_LABEL = 'text-xs font-semibold tracking-wide text-sky-100/70';

/** The settings toggles: green eye / red crossed eye look (the card details' toggle). */
const KNOBS = { off: 'bg-rose-400 text-rose-950', on: 'bg-emerald-300 text-emerald-950' };

/**
 * "Create room" on `/game` (ADR-078), below the Quick Play section. Three columns on desktop,
 * stacked below `md` (human 2026-11-09):
 * - left: the format select (Standard / Unlimited / Highlander / Pauper with their one-line rule
 *   as option and helper text, then Starter Matchups; default the remembered Quick Play format)
 *   and the spectators toggle ("Allow spectators" / "No spectators allowed");
 * - middle: the room name (prefilled "<Name>'s room", the title the lobby page bar shows) and an
 *   optional password (empty = none);
 * - right: the "Private room" toggle (private = not listed, invite only) and the Create button,
 *   which opens the new room's lobby (`/game/:id`). Disabled while I am seated in a running game.
 */
export function CreateRoomSection({ userId, disabled }: { userId: string; disabled: boolean }) {
  const navigate = useNavigate();
  const create = useCreateLobby();
  const { data: me } = useMe();
  const helpId = useId();
  const [format, setFormat] = useState<LobbyFormat>(() => readQuickPlayPrefs(userId).format);
  const [visibility, setVisibility] = useState<LobbyVisibility>('public');
  const [spectatorsAllowed, setSpectatorsAllowed] = useState(true);
  const [title, setTitle] = useState(() =>
    me && !me.banned ? defaultLobbyTitle(me.displayName) : '',
  );
  const [password, setPassword] = useState('');
  return (
    <GlassTile tone="neutral">
      <section
        aria-label="Create room"
        data-testid="create-room"
        className="flex flex-col gap-3 px-4 py-4"
      >
        <h2 className="text-center font-frutiger text-lg leading-5 font-bold text-[color:var(--headline-dodger)] [text-shadow:var(--headline-dodger-glow)] md:text-left">
          Custom Room
        </h2>
        <div
          data-testid="create-room-columns"
          className="grid grid-cols-1 items-start gap-4 md:grid-cols-3"
        >
          <div className={COLUMN} data-testid="create-room-col-left">
            <div className="flex flex-col gap-1">
              <GlassDropdown
                label="Room format"
                groups={FORMAT_GROUPS}
                value={format}
                onChange={(value) => {
                  if (isLobbyFormat(value)) setFormat(value);
                }}
                className="w-full"
              />
              <p
                id={helpId}
                data-testid="create-room-format-help"
                className="px-1 text-xs text-white/60"
              >
                {lobbyFormatDescription(format)}
              </p>
            </div>
            <ViewToggle
              checked={spectatorsAllowed}
              onCheckedChange={setSpectatorsAllowed}
              offLabel="No spectators allowed"
              onLabel="Allow spectators"
              offIcon={faEyeSlash}
              onIcon={faEye}
              blur={false}
              data-testid="spectators-toggle"
              knobClassName={KNOBS}
              className="self-start"
            />
          </div>
          <div className={COLUMN} data-testid="create-room-col-middle">
            <label className="flex flex-col gap-1">
              <span className={FIELD_LABEL}>Room name</span>
              <GlassInput
                aria-label="Room name"
                value={title}
                maxLength={LOBBY_TITLE_MAX}
                onChange={(e) => setTitle(e.target.value)}
                // no leading search icon
                icon={<span hidden />}
                className="h-10"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className={FIELD_LABEL}>Password (optional)</span>
              <GlassInput
                type="password"
                aria-label="Room password"
                placeholder="No password"
                autoComplete="new-password"
                value={password}
                maxLength={LOBBY_PASSWORD_MAX}
                onChange={(e) => setPassword(e.target.value)}
                // no leading search icon
                icon={<span hidden />}
                className="h-10"
              />
            </label>
          </div>
          <div className={`${COLUMN} md:items-end`} data-testid="create-room-col-right">
            <ViewToggle
              checked={visibility === 'private'}
              onCheckedChange={(priv) => setVisibility(priv ? 'private' : 'public')}
              offLabel="Listed"
              onLabel="Private room"
              offIcon={faLockOpen}
              onIcon={faLock}
              blur={false}
              data-testid="private-toggle"
              knobClassName={{ off: KNOBS.on, on: KNOBS.off }}
              className="self-start md:self-end"
            />
            <GlassButton
              blur={false}
              size="sm"
              disabled={disabled || create.isPending}
              aria-busy={create.isPending || undefined}
              title={disabled ? 'Not available during a game' : undefined}
              icon={<FontAwesomeIcon icon={faPlus} />}
              className="self-center md:self-end"
              onClick={() =>
                create.mutate(
                  {
                    format,
                    visibility,
                    spectatorsAllowed,
                    ...(title.trim() !== '' && { title }),
                    ...(password !== '' && { password }),
                  },
                  { onSuccess: ({ gameId }) => void navigate(`/game/${gameId}`) },
                )
              }
            >
              Create room
            </GlassButton>
          </div>
        </div>
        {create.isError && (
          <p role="alert" className="text-center text-xs text-red-200">
            {createLobbyErrorText(create.error)}
          </p>
        )}
      </section>
    </GlassTile>
  );
}
