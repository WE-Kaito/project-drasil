import { normalizeLobbyPassword, type LobbyStatus } from '@drasil/shared';
import { faKey, faLockOpen } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useState } from 'react';
import { GlassButton } from '../../../atoms/GlassButton';
import {
  FIELD_LABEL,
  RoomPasswordInput,
  RoomSettingSwitches,
} from '../../gameLobby/RoomSettingControls';
import { useGameRelay } from '../useGameRelay';

/**
 * The leader's room settings in the lobby stage (human 2026-11-11): the create form's switches
 * ("Allow spectators", "Private room") and the password — set, change or remove; the password
 * itself never comes back from the room, only `hasPassword`. Every change goes to the room, which
 * checks it and echoes the new status (nothing is predicted). Title and format are edited in the
 * page bar and the format pills.
 */
export function LobbySettings({ lobby }: { lobby: LobbyStatus }) {
  const { lobbyRequest } = useGameRelay();
  const [password, setPassword] = useState('');
  const valid = password !== '' && normalizeLobbyPassword(password) !== undefined;
  const commit = () => {
    if (!valid) return;
    lobbyRequest({ kind: 'password', password });
    setPassword('');
  };
  return (
    <div
      role="group"
      aria-label="Room settings"
      data-testid="lobby-settings"
      className="flex flex-col gap-2 border-t border-white/10 pt-3"
    >
      <RoomSettingSwitches
        spectatorsAllowed={lobby.spectatorsAllowed}
        customCardsAllowed={lobby.customCardsAllowed}
        visibility={lobby.visibility}
        onSpectatorsChange={(spectatorsAllowed) =>
          lobbyRequest({ kind: 'spectators', spectatorsAllowed })
        }
        onCustomCardsChange={(customCardsAllowed) =>
          lobbyRequest({ kind: 'customCards', customCardsAllowed })
        }
        onVisibilityChange={(visibility) => lobbyRequest({ kind: 'visibility', visibility })}
      />
      <div className="flex flex-col gap-1">
        <span className={FIELD_LABEL}>
          Password{' '}
          <span data-testid="lobby-password-state" className="font-normal text-white/55">
            {lobby.hasPassword ? '(set)' : '(none)'}
          </span>
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <RoomPasswordInput
            aria-label="Room password"
            placeholder={lobby.hasPassword ? 'New password' : 'No password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit();
            }}
            className="h-10 min-w-0 flex-1 basis-40"
          />
          <GlassButton
            blur={false}
            size="sm"
            disabled={!valid}
            icon={<FontAwesomeIcon icon={faKey} />}
            onClick={commit}
          >
            {lobby.hasPassword ? 'Change' : 'Set'}
          </GlassButton>
          {lobby.hasPassword && (
            <GlassButton
              blur={false}
              size="sm"
              icon={<FontAwesomeIcon icon={faLockOpen} />}
              onClick={() => lobbyRequest({ kind: 'password', password: null })}
            >
              Remove
            </GlassButton>
          )}
        </div>
      </div>
    </div>
  );
}
