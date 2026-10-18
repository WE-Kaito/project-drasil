import { DISPLAY_NAME_MAX, normalizeDisplayName } from '@drasil/shared';
import { faUser } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useState, type FormEvent } from 'react';
import { useMe } from '../../../data/useMe';
import { UpdateMeFailed, useUpdateMe } from '../../../data/useUpdateMe';
import { Avatar } from '../../atoms/Avatar';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassInput } from '../../atoms/GlassInput';
import { GlassPanel } from '../../atoms/GlassPanel';
import { GlassAccordion } from '../../molecules/GlassAccordion';
import { PageBar } from '../shell/PageBar';
import { AvatarPicker } from './AvatarPicker';

const errorText: Record<string, string> = {
  invalid_display_name: `Name must be 2 to ${DISPLAY_NAME_MAX} characters.`,
  nothing_to_update: 'Nothing to save.',
};

function DisplayNameForm({ current }: { current: string }) {
  const [name, setName] = useState(current);
  const update = useUpdateMe();
  const normalized = normalizeDisplayName(name);
  const canSave = normalized !== null && normalized !== current && !update.isPending;
  const error =
    update.error instanceof UpdateMeFailed && update.error.code
      ? (errorText[update.error.code] ?? 'Could not save.')
      : update.error
        ? 'Could not save.'
        : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (canSave) update.mutate({ displayName: normalized });
  }

  return (
    <form onSubmit={submit} className="flex min-w-0 flex-1 flex-col gap-2">
      <label htmlFor="display-name" className="text-sm text-neutral-300">
        Display name
      </label>
      <div className="flex items-center gap-2">
        <GlassInput
          id="display-name"
          name="displayName"
          autoComplete="nickname"
          maxLength={DISPLAY_NAME_MAX}
          value={name}
          onChange={(event) => setName(event.target.value)}
          icon={<FontAwesomeIcon icon={faUser} className="text-neutral-300" />}
          className="h-11 min-w-0 flex-1 px-4"
        />
        <GlassButton type="submit" blur={false} disabled={!canSave}>
          Save
        </GlassButton>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}
    </form>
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
          <div className="flex items-center gap-4 p-5 max-sm:flex-col max-sm:items-stretch">
            <Avatar avatarId={me.avatarId} alt={me.displayName} size="lg" className="self-center" />
            {/* Remount after a save so the field starts from the stored (normalized) name. */}
            <DisplayNameForm key={me.displayName} current={me.displayName} />
          </div>
        </GlassPanel>
        <GlassAccordion title="Avatar selection" tone="neutral" defaultOpen={false}>
          <AvatarPicker selectedId={me.avatarId} />
        </GlassAccordion>
      </main>
    </>
  );
}
