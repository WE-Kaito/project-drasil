import {
  FloatingFocusManager,
  FloatingPortal,
  autoUpdate,
  flip,
  offset,
  shift,
  size,
  useClick,
  useDismiss,
  useFloating,
  useInteractions,
  useRole,
} from '@floating-ui/react';
import { faUserGroup } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useState } from 'react';
import { cn } from '@/lib/utils';
import { useBlockUser, useFriends, useUnfriend } from '../../../data/friends';
import { useDmUnreadTotal } from '../../../state/dmStore';
import { useLobbyInviteStore } from '../../../state/lobbyInviteStore';
import { CountBadge } from '../../atoms/CountBadge';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassPanel } from '../../atoms/GlassPanel';
import { ConfirmUserDialog, type ConfirmUserAction } from './ConfirmUserDialog';
import { FriendsPanel } from './FriendsPanel';
import { useMeId } from './useFriendState';

/** Clicks inside a modal dialog (the unfriend confirmation) do not close the panel. */
const outsidePress = (event: MouseEvent) =>
  !(event.target instanceof Element && event.target.closest('dialog'));

/**
 * The friends button (ADR-075): in the app header (replacing the inert bell) and in the game
 * shell's pinned page bar. The badge counts pending incoming requests plus unread private
 * messages from friends (ADR-079). It opens the friends panel as a glass popover below it (the only glass layer over the
 * page there; everything inside sits on it without blur of its own).
 */
export function FriendsButton({ className }: { className?: string }) {
  const meId = useMeId();
  const { data: incoming = 0 } = useFriends((list) => list.incoming.length, meId !== null);
  // Unread private messages from current friends (ADR-079) add to the badge.
  const { data: friendIds = '' } = useFriends(
    (list) => list.friends.map((u) => u.id).join(','),
    meId !== null,
  );
  const unread = useDmUnreadTotal(friendIds);
  // Pending custom-room invites (ADR-078) add to the badge as well.
  const invites = useLobbyInviteStore((s) => s.invites.length);
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmUserAction | null>(null);
  const unfriend = useUnfriend();
  const block = useBlockUser();

  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    placement: 'bottom-end',
    strategy: 'fixed',
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(8),
      flip({ padding: 8 }),
      shift({ padding: 8 }),
      size({
        padding: 8,
        apply({ availableHeight, elements }) {
          elements.floating.style.maxHeight = `${Math.min(availableHeight, 560)}px`;
        },
      }),
    ],
  });
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useClick(context),
    useDismiss(context, { outsidePress }),
    useRole(context, { role: 'dialog' }),
  ]);

  const label = [
    'Friends',
    ...(incoming > 0 ? [`${incoming} new request${incoming === 1 ? '' : 's'}`] : []),
    ...(unread > 0 ? [`${unread} unread message${unread === 1 ? '' : 's'}`] : []),
    ...(invites > 0 ? [`${invites} invite${invites === 1 ? '' : 's'}`] : []),
  ].join(', ');

  return (
    <>
      {/* Positioned against this untransformed wrapper: the button's hover lift / press scale must
          not move the open menu. */}
      <span ref={refs.setPositionReference} className="inline-flex">
        <GlassButton
          ref={refs.setReference}
          blur={false}
          size="icon"
          aria-label={label}
          data-testid="friends-button"
          data-open={open}
          className={cn('relative overflow-visible', className)}
          {...getReferenceProps()}
        >
          <FontAwesomeIcon icon={faUserGroup} />
          <CountBadge
            count={incoming + unread + invites}
            data-testid="friends-badge"
            className="absolute -top-1 -right-1"
          />
        </GlassButton>
      </span>
      {open && (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false} initialFocus={-1}>
            <div
              ref={refs.setFloating}
              style={floatingStyles}
              aria-label="Friends"
              className="z-[60] flex w-80 max-w-[calc(100vw-1rem)] outline-none"
              {...getFloatingProps()}
            >
              <GlassPanel
                glare={false}
                className="min-h-0 w-full overflow-y-auto overscroll-contain rounded-xl bg-[color:var(--glass-tint-popover)] p-1.5 text-[ghostwhite]"
              >
                <FriendsPanel onConfirm={setConfirm} onClose={() => setOpen(false)} />
              </GlassPanel>
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
      <ConfirmUserDialog
        action={confirm}
        onClose={() => setConfirm(null)}
        onConfirm={(action) =>
          action.kind === 'unfriend'
            ? unfriend.mutate(action.userId)
            : block.mutate({ userId: action.userId })
        }
      />
    </>
  );
}
