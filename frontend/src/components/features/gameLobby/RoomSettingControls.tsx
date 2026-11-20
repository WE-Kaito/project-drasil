import { LOBBY_PASSWORD_MAX, type LobbyVisibility } from '@drasil/shared';
import type { ComponentProps } from 'react';
import { GlassInput } from '../../atoms/GlassInput';
import { GlassSwitch } from '../../atoms/GlassSwitch';

/*
 * The custom-room setting controls (ADR-078) shared by "Create room" and the leader's settings in
 * the lobby stage (human 2026-11-11), so both look and behave the same.
 */

/** Small caps-like label above a field. */
export const FIELD_LABEL = 'text-xs font-semibold tracking-wide text-sky-100/70';

/** A settings row: label left, the on / off switch right-aligned. */
const SWITCH_ROW =
  'flex min-h-10 items-center justify-between gap-3 rounded-lg px-1 text-sm text-[ghostwhite]';

/** The room password field (masked, at most `LOBBY_PASSWORD_MAX` characters, no leading icon). */
export function RoomPasswordInput(props: Omit<ComponentProps<typeof GlassInput>, 'type'>) {
  return (
    <GlassInput
      type="password"
      autoComplete="new-password"
      maxLength={LOBBY_PASSWORD_MAX}
      // no leading search icon
      icon={<span hidden />}
      className="h-10"
      {...props}
    />
  );
}

/**
 * "Allow spectators", "Allow custom cards" (ADR-091, default off) and "Private room (not
 * listed)", each label + right-aligned switch.
 */
export function RoomSettingSwitches({
  spectatorsAllowed,
  customCardsAllowed,
  visibility,
  onSpectatorsChange,
  onCustomCardsChange,
  onVisibilityChange,
}: {
  spectatorsAllowed: boolean;
  customCardsAllowed: boolean;
  visibility: LobbyVisibility;
  onSpectatorsChange: (allowed: boolean) => void;
  onCustomCardsChange: (allowed: boolean) => void;
  onVisibilityChange: (visibility: LobbyVisibility) => void;
}) {
  return (
    <>
      <label className={SWITCH_ROW}>
        <span>Allow spectators</span>
        <GlassSwitch
          checked={spectatorsAllowed}
          onCheckedChange={onSpectatorsChange}
          data-testid="spectators-toggle"
        />
      </label>
      <label className={SWITCH_ROW}>
        <span>Allow custom cards</span>
        <GlassSwitch
          checked={customCardsAllowed}
          onCheckedChange={onCustomCardsChange}
          aria-label="Allow custom cards"
          data-testid="custom-cards-toggle"
        />
      </label>
      <label className={SWITCH_ROW}>
        <span>
          Private room <span className="text-xs text-white/55">(not listed)</span>
        </span>
        <GlassSwitch
          checked={visibility === 'private'}
          onCheckedChange={(priv) => onVisibilityChange(priv ? 'private' : 'public')}
          aria-label="Private room"
          data-testid="private-toggle"
        />
      </label>
    </>
  );
}
