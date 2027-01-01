import { LOBBY_TITLE_MAX, normalizeLobbyTitle } from '@drasil/shared';
import { useState } from 'react';
import { GlassInput } from '../../../atoms/GlassInput';
import { PageBar } from '../../shell/PageBar';
import { ThemeButton } from '../../shell/ThemeButton';
import { SoundButton } from '../../sound/SoundButton';
import { useGameRelay } from '../useGameRelay';

/**
 * The leader's room title in the page bar (ADR-078), like the deck editor's name input: a draft
 * while typing, sent on blur / Enter (Escape drops the draft). Others' changes show while the
 * field is not being edited.
 */
function LobbyTitleInput({ title }: { title: string }) {
  const { lobbyRequest } = useGameRelay();
  const [draft, setDraft] = useState<string | null>(null);
  const commit = (value: string | null) => {
    setDraft(null);
    if (value === null) return;
    const next = normalizeLobbyTitle(value);
    if (next !== null && next !== title) lobbyRequest({ kind: 'title', title: next });
  };
  return (
    <>
      <h1 className="sr-only">{title}</h1>
      <GlassInput
        compact
        aria-label="Room title"
        data-testid="lobby-title-input"
        maxLength={LOBBY_TITLE_MAX}
        value={draft ?? title}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={(event) => commit(event.target.value === title ? null : event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
          else if (event.key === 'Escape') setDraft(null);
        }}
        className="h-8 w-[min(22rem,100%)] rounded-full [&_input]:text-[16px] [&_input]:font-semibold max-[499px]:[&_input]:text-[14px]"
      />
    </>
  );
}

/**
 * Pinned page bar of a custom room's lobby stage (ADR-078): back to `/game` (leaving; no
 * confirmation before the start, the leader's leave dissolves the lobby), the room title in the
 * middle — editable by the leader, read-only for everyone else — and the sound controls.
 */
export function LobbyPageBar({ title, leader }: { title: string; leader: boolean }) {
  return (
    <PageBar
      to="/game"
      pinned
      center={
        leader ? (
          <LobbyTitleInput title={title} />
        ) : (
          <h1
            data-testid="lobby-title"
            className="min-w-0 truncate text-center text-lg font-semibold"
          >
            {title}
          </h1>
        )
      }
    >
      <SoundButton className="size-9 max-sm:min-h-9 max-sm:min-w-9" />
      <ThemeButton className="size-9 max-sm:min-h-9 max-sm:min-w-9" />
    </PageBar>
  );
}
