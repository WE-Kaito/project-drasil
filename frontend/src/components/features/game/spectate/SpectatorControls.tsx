import {
  FloatingFocusManager,
  FloatingPortal,
  autoUpdate,
  flip,
  offset,
  shift,
  useClick,
  useDismiss,
  useFloating,
  useInteractions,
  useRole,
} from '@floating-ui/react';
import { faGhost, faRetweet } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Avatar } from '../../../atoms/Avatar';
import { GlassButton } from '../../../atoms/GlassButton';
import { GlassPanel } from '../../../atoms/GlassPanel';
import { RoundAvatar } from '../../../atoms/RoundAvatar';
import { useGameRelay, useGameSession } from '../useGameRelay';

/**
 * Spectators (human 2026-11-09, ADR-081): "Swap perspective" in the game page bar — flips which
 * seat is shown at the bottom (both halves stay read-only).
 */
export function SwapPerspectiveButton() {
  const { swapPerspective } = useGameRelay();
  const shown = useGameSession((s) => s.spectator && s.status === 'playing');
  const bottomName = useGameSession((s) => s.bottomName);
  const topName = useGameSession((s) => s.topName);
  if (!shown) return null;
  return (
    <GlassButton
      blur={false}
      size="sm"
      data-testid="swap-perspective"
      aria-label={`Swap perspective (show ${topName ?? 'the other player'} at the bottom)`}
      title={bottomName ? `Bottom: ${bottomName}` : undefined}
      icon={<FontAwesomeIcon icon={faRetweet} />}
      className="max-sm:px-2"
      onClick={swapPerspective}
    >
      <span className="max-md:sr-only">Swap perspective</span>
    </GlassButton>
  );
}

/**
 * The spectator count (`faGhost` + number) for players and spectators in an online game; a click
 * opens the list of the spectators (avatar + name). Reads the room's `GAME_INFO` only.
 */
export function SpectatorCount() {
  const online = useGameSession((s) => s.mode === 'online' && s.status === 'playing');
  const list = useGameSession(useShallow((s) => s.spectatorList));
  const [open, setOpen] = useState(false);
  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    placement: 'bottom-end',
    strategy: 'fixed',
    whileElementsMounted: autoUpdate,
    middleware: [offset(8), flip({ padding: 8 }), shift({ padding: 8 })],
  });
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useClick(context),
    useDismiss(context),
    useRole(context, { role: 'dialog' }),
  ]);
  if (!online) return null;
  const count = list.length;
  return (
    <>
      <span ref={refs.setPositionReference} className="inline-flex">
        <GlassButton
          ref={refs.setReference}
          blur={false}
          size="sm"
          data-testid="spectator-count"
          data-open={open}
          aria-label={`${count} spectator${count === 1 ? '' : 's'}`}
          icon={<FontAwesomeIcon icon={faGhost} />}
          className="px-2.5 tabular-nums"
          {...getReferenceProps()}
        >
          {count}
        </GlassButton>
      </span>
      {open && (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false} initialFocus={-1}>
            <div
              ref={refs.setFloating}
              style={floatingStyles}
              aria-label="Spectators"
              className="z-[60] flex w-60 max-w-[calc(100vw-1rem)] outline-none"
              {...getFloatingProps()}
            >
              <GlassPanel
                glare={false}
                className="max-h-80 w-full overflow-y-auto overscroll-contain rounded-xl bg-[color:var(--glass-tint-popover)] p-1.5 text-[ghostwhite]"
              >
                <h3 className="px-1.5 pt-1 pb-1.5 text-[11px] font-semibold tracking-wide text-sky-200/80 uppercase select-none">
                  Spectators
                </h3>
                {count === 0 ? (
                  <p className="px-1.5 pb-1.5 text-sm text-white/60">Nobody is watching.</p>
                ) : (
                  <ul data-testid="spectator-list" className="flex flex-col gap-0.5">
                    {list.map((user) => (
                      <li
                        key={user.userId}
                        data-testid="spectator-row"
                        className="flex min-h-9 items-center gap-2 rounded-md px-1.5 py-1"
                      >
                        {user.discordAvatarUrl ? (
                          <RoundAvatar
                            src={user.discordAvatarUrl}
                            alt=""
                            className="size-7 shrink-0"
                          />
                        ) : (
                          <Avatar avatarId={user.avatarId} alt="" className="size-7 shrink-0" />
                        )}
                        <span className="min-w-0 truncate text-sm font-medium text-sky-50">
                          {user.displayName}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </GlassPanel>
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </>
  );
}
