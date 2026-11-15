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
import { faGavel } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useState } from 'react';
import { useSetBanned } from '../../../data/admin';
import { useMe } from '../../../data/useMe';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassPanel } from '../../atoms/GlassPanel';
import { ConfirmUserDialog, type ConfirmUserAction } from '../friends/ConfirmUserDialog';
import { AdminPanel } from './AdminPanel';

/** Clicks inside a modal dialog (the ban confirmation) do not close the panel. */
const outsidePress = (event: MouseEvent) =>
  !(event.target instanceof Element && event.target.closest('dialog'));

/**
 * The admin button (ADR-083): a goldenrod gavel, the first of the buttons (app header: right of
 * the online indicator; game shell: the pinned page bar; human 2026-11-14), only for admins
 * (`isAdmin`, not banned). It opens the admin panel as a glass popover below it (the only glass
 * layer over the page there).
 */
export function AdminButton({ className }: { className?: string }) {
  const { data: me } = useMe();
  const isAdmin = !!me && !me.banned && me.isAdmin;
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmUserAction | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const setBanned = useSetBanned();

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

  if (!isAdmin) return null;

  return (
    <>
      <span ref={refs.setPositionReference} className="inline-flex">
        <GlassButton
          ref={refs.setReference}
          blur={false}
          size="icon"
          aria-label="Admin"
          data-testid="admin-button"
          data-open={open}
          className={className}
          {...getReferenceProps()}
        >
          {/* On the icon: the glass button's content span sets its own text colour. */}
          <FontAwesomeIcon icon={faGavel} className="text-[goldenrod]" />
        </GlassButton>
      </span>
      {open && (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false} initialFocus={-1}>
            <div
              ref={refs.setFloating}
              style={floatingStyles}
              aria-label="Admin"
              className="z-[60] flex w-96 max-w-[calc(100vw-1rem)] outline-none"
              {...getFloatingProps()}
            >
              <GlassPanel
                glare={false}
                className="min-h-0 w-full overflow-y-auto overscroll-contain rounded-xl bg-[color:var(--glass-tint-popover)] p-1.5 text-[ghostwhite]"
              >
                <AdminPanel onConfirm={setConfirm} status={status} />
              </GlassPanel>
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
      <ConfirmUserDialog
        action={confirm}
        onClose={() => setConfirm(null)}
        onConfirm={(action) => {
          setStatus(null);
          setBanned.mutate(
            { userId: action.userId, banned: action.kind === 'ban' },
            {
              onError: () =>
                setStatus(
                  action.kind === 'ban'
                    ? `${action.displayName} could not be banned.`
                    : `${action.displayName} could not be unbanned.`,
                ),
            },
          );
        }}
      />
    </>
  );
}
