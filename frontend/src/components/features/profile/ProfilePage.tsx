import {
  DISCORD_AVATAR_UNLOCK_WINS,
  DISPLAY_NAME_MAX,
  normalizeDisplayName,
  type MeUser,
} from '@drasil/shared';
import { faUser } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId, useState, type FormEvent } from 'react';
import { cn } from '@/lib/utils';
import { useMe } from '../../../data/useMe';
import { UpdateMeFailed, useUpdateMe } from '../../../data/useUpdateMe';
import { Avatar } from '../../atoms/Avatar';
import { GLASS_RING } from '../../atoms/avatarRing';
import { GlassCheckbox } from '../../atoms/GlassCheckbox';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassInput } from '../../atoms/GlassInput';
import { GlassPanel } from '../../atoms/GlassPanel';
import { RoundAvatar } from '../../atoms/RoundAvatar';
import { GlassAccordion } from '../../molecules/GlassAccordion';
import { PageBar } from '../shell/PageBar';
import { AvatarPicker } from './AvatarPicker';

const errorText: Record<string, string> = {
  invalid_display_name: `Name must be 2 to ${DISPLAY_NAME_MAX} characters.`,
  name_taken: 'This name is already taken.',
  nothing_to_update: 'Nothing to save.',
  discord_avatar_locked: `Unlocks at ${DISCORD_AVATAR_UNLOCK_WINS} wins.`,
};

const errorOf = (error: unknown) =>
  error instanceof UpdateMeFailed && error.code
    ? (errorText[error.code] ?? 'Could not save.')
    : error
      ? 'Could not save.'
      : null;

function DisplayNameForm({ current }: { current: string }) {
  const [name, setName] = useState(current);
  const errorId = useId();
  const update = useUpdateMe();
  const normalized = normalizeDisplayName(name);
  const canSave = normalized !== null && normalized !== current && !update.isPending;
  const error = errorOf(update.error);
  // Unique names (ADR-075): a taken name marks the field itself until it is edited again.
  const nameError =
    update.error instanceof UpdateMeFailed &&
    (update.error.code === 'name_taken' || update.error.code === 'invalid_display_name');

  function submit(event: FormEvent) {
    event.preventDefault();
    if (canSave) update.mutate({ displayName: normalized });
  }

  return (
    <form onSubmit={submit} className="flex min-w-0 flex-col gap-2">
      {/* No visible label (human 2026-11-07, #103): the input's top edge meets the avatar's. */}
      <div className="flex items-center gap-2">
        <GlassInput
          id="display-name"
          aria-label="Display name"
          name="displayName"
          autoComplete="nickname"
          maxLength={DISPLAY_NAME_MAX}
          value={name}
          aria-invalid={nameError || undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => {
            setName(event.target.value);
            if (update.error) update.reset();
          }}
          icon={<FontAwesomeIcon icon={faUser} className="text-neutral-300" />}
          data-invalid={nameError || undefined}
          className={cn(
            'h-11 min-w-0 flex-1 px-4',
            nameError &&
              'border-red-400/80 shadow-[0_0_0_1px_rgb(248_113_113/0.6),0_0_12px_rgb(248_113_113/0.35)] dark:border-red-400/80',
          )}
        />
        <GlassButton type="submit" blur={false} disabled={!canSave}>
          Save
        </GlassButton>
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}
    </form>
  );
}

/**
 * "Use Discord avatar" (ADR-065): locked (disabled, with the unlock hint) below 25 wins unless
 * an admin; saves at once through the same mutation as the other profile fields.
 */
function DiscordAvatarOption({ me }: { me: MeUser }) {
  const update = useUpdateMe();
  const hintId = useId();
  const locked = !me.discordAvatarUnlocked;
  const error = errorOf(update.error);
  return (
    <div className="loose-label flex flex-col gap-1 px-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <GlassCheckbox
          label="Use Discord avatar"
          checked={me.useDiscordAvatar}
          disabled={locked || update.isPending}
          aria-describedby={locked ? hintId : undefined}
          onChange={(event) => update.mutate({ useDiscordAvatar: event.target.checked })}
          className="has-disabled:cursor-not-allowed has-disabled:opacity-60 nature:has-disabled:opacity-90"
          labelClassName="text-sm"
        />
        {locked && (
          <span id={hintId} className="text-sm text-neutral-400 nature:text-neutral-200">
            Unlocks at {DISCORD_AVATAR_UNLOCK_WINS} wins
          </span>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}

export function ProfilePage() {
  const { data: me } = useMe();
  if (!me || me.banned) return null;

  return (
    <>
      <PageBar title="Profile" />
      <main className="mx-auto flex max-w-screen-md flex-col gap-4 p-4">
        <GlassPanel>
          {/* Input top = avatar top, wins line bottom = avatar bottom (human 2026-11-07, #103). */}
          <div className="flex items-start gap-4 p-5 max-sm:flex-col max-sm:items-stretch">
            {me.useDiscordAvatar ? (
              <RoundAvatar
                src={me.discordAvatarUrl}
                alt={me.displayName}
                data-testid="profile-discord-avatar"
                className={`size-24 self-center sm:self-start ${GLASS_RING}`}
              />
            ) : (
              <Avatar
                avatarId={me.avatarId}
                alt={me.displayName}
                size="lg"
                className="self-center sm:self-start"
              />
            )}
            <div className="flex min-h-24 min-w-0 flex-1 flex-col justify-between gap-2 max-sm:min-h-0">
              {/* Remount after a save so the field starts from the stored (normalized) name. */}
              <DisplayNameForm key={me.displayName} current={me.displayName} />
              {/* One total (human 2026-11-08); the API keeps the per-format counts. */}
              <p data-testid="profile-wins" className="text-sm text-neutral-300">
                Wins: {me.winsTotal}
              </p>
            </div>
          </div>
        </GlassPanel>
        <DiscordAvatarOption me={me} />
        <GlassAccordion
          title="Avatar selection"
          tone="neutral"
          defaultOpen={false}
          disabled={me.useDiscordAvatar}
        >
          <AvatarPicker selectedId={me.avatarId} />
        </GlassAccordion>
      </main>
    </>
  );
}
