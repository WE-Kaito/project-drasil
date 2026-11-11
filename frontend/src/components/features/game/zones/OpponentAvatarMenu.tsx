import { useState } from 'react';
import { GlassMenu } from '../../../atoms/GlassMenu';
import { useUserMenu } from '../../friends/useUserMenu';
import { useGameSession } from '../useGameRelay';

/**
 * Online games with a real opponent (ADR-075): a click on the opponent's avatar opens a small menu
 * with "Add friend" (or the state: "Friends" / "Request sent"; an incoming request is accepted),
 * "Block" (asks first) and "Report" (ADR-083, the report dialog with this game as `ref`), shared
 * with the spectator chat (`useUserMenu`, ADR-084). The trigger is a transparent button over the
 * avatar; no hover state in React, cards untouched.
 */
export function OpponentAvatarMenu({ userId, name }: { userId: string; name: string }) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const gameId = useGameSession((s) => s.gameId);
  const { entries, dialogs } = useUserMenu({
    userId,
    displayName: name,
    report: { context: 'game', ref: gameId },
  });

  return (
    <>
      <button
        type="button"
        aria-label={`Player options for ${name}`}
        aria-haspopup="menu"
        data-testid="opp-avatar-button"
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setMenu({ x: rect.left, y: rect.bottom });
        }}
        className="absolute inset-0 m-auto block size-[min(128px,100cqw,100cqh)] cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-sky-300 compact:size-full"
      />
      <GlassMenu
        open={menu !== null}
        x={menu?.x ?? 0}
        y={menu?.y ?? 0}
        onClose={() => setMenu(null)}
        label={`Player options for ${name}`}
        entries={entries}
      />
      {dialogs}
    </>
  );
}
