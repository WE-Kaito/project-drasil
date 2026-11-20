import {
  LOBBY_FORMATS,
  LOBBY_TITLE_MAX,
  defaultLobbyTitle,
  isLobbyFormat,
  lobbyFormatDescription,
  lobbyFormatLabel,
  type LobbyFormat,
  type LobbyVisibility,
} from '@drasil/shared';
import { faPlus } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId, useState } from 'react';
import { useNavigate } from 'react-router';
import { createLobbyErrorText, useCreateLobby } from '../../../data/lobbies';
import { useMe } from '../../../data/useMe';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassInput } from '../../atoms/GlassInput';
import { GlassTile } from '../../atoms/GlassTile';
import { GlassDropdown } from '../../molecules/GlassDropdown';
import { readQuickPlayPrefs } from './quickPlayStore';
import { FIELD_LABEL, RoomPasswordInput, RoomSettingSwitches } from './RoomSettingControls';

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

/**
 * "Create room" on `/game` (ADR-078), beside the Quick Play card (below it on mobile), one column
 * (human 2026-11-09): the room name (prefilled "<Name>'s room", the title the lobby page bar
 * shows), an optional password (empty = none), the format select (Standard / Unlimited /
 * Highlander / Pauper with their one-line rule, then Starter Matchups; default the remembered
 * Quick Play format), "Allow spectators" and "Private room" (not listed, invite only) as label +
 * right-aligned on / off switch, and the full-width Create button at the card's bottom, which
 * opens the new room's lobby (`/game/:id`). Disabled while I am seated in a running game.
 */
export function CreateRoomSection({ userId, disabled }: { userId: string; disabled: boolean }) {
  const navigate = useNavigate();
  const create = useCreateLobby();
  const { data: me } = useMe();
  const helpId = useId();
  const [format, setFormat] = useState<LobbyFormat>(() => readQuickPlayPrefs(userId).format);
  const [visibility, setVisibility] = useState<LobbyVisibility>('public');
  const [spectatorsAllowed, setSpectatorsAllowed] = useState(true);
  const [customCardsAllowed, setCustomCardsAllowed] = useState(false);
  const [title, setTitle] = useState(() =>
    me && !me.banned ? defaultLobbyTitle(me.displayName) : '',
  );
  const [password, setPassword] = useState('');
  return (
    // Stretched by the page's grid row to the Quick Play card's height; the groups spread over it
    // (`justify-between`, human 2026-11-09).
    <GlassTile tone="neutral" className="h-full">
      <section
        aria-label="Create room"
        data-testid="create-room"
        className="flex h-full min-w-0 flex-col items-stretch justify-between gap-3 px-4 py-4"
      >
        <h2 className="text-center font-frutiger text-lg leading-5 font-bold text-[color:var(--headline-dodger)] [text-shadow:var(--headline-dodger-glow)]">
          Custom Room
        </h2>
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
          <RoomPasswordInput
            aria-label="Room password"
            placeholder="No password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <div className="flex flex-col gap-1">
          <span className={FIELD_LABEL}>Format</span>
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
        <RoomSettingSwitches
          spectatorsAllowed={spectatorsAllowed}
          customCardsAllowed={customCardsAllowed}
          visibility={visibility}
          onSpectatorsChange={setSpectatorsAllowed}
          onCustomCardsChange={setCustomCardsAllowed}
          onVisibilityChange={setVisibility}
        />
        {/* The last group: Create and its error line. */}
        <div data-testid="create-room-action" className="flex flex-col gap-3">
          <GlassButton
            blur={false}
            size="sm"
            disabled={disabled || create.isPending}
            aria-busy={create.isPending || undefined}
            title={disabled ? 'Not available during a game' : undefined}
            icon={<FontAwesomeIcon icon={faPlus} />}
            // the card's one action, full width at its bottom
            className="w-full"
            onClick={() =>
              create.mutate(
                {
                  format,
                  visibility,
                  spectatorsAllowed,
                  customCardsAllowed,
                  ...(title.trim() !== '' && { title }),
                  ...(password !== '' && { password }),
                },
                { onSuccess: ({ gameId }) => void navigate(`/game/${gameId}`) },
              )
            }
          >
            Create room
          </GlassButton>
          {create.isError && (
            <p role="alert" className="text-center text-xs text-red-200">
              {createLobbyErrorText(create.error)}
            </p>
          )}
        </div>
      </section>
    </GlassTile>
  );
}
