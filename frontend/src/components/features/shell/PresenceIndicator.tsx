import { usePresenceStore, type PresenceStatus } from '../../../state/presenceStore';

const statusLabel: Record<PresenceStatus, string> = {
  connecting: 'Connecting',
  online: 'Online',
  reconnecting: 'Reconnecting',
  offline: 'Offline',
};

/**
 * The user's own presence status in the app header (human 2026-11-04): a coloured dot plus the
 * label; below `sm` only the dot shows (the label stays as the accessible text). Reads the
 * presence store, written by `colyseus/adapter.ts`.
 */
export function PresenceIndicator() {
  const status = usePresenceStore((s) => s.status);
  return (
    <span
      role="status"
      data-status={status}
      title={statusLabel[status]}
      className="group inline-flex shrink-0 items-center gap-2 text-xs text-neutral-200"
    >
      <span
        aria-hidden
        className="size-2 rounded-full bg-neutral-500 group-data-[status=connecting]:bg-amber-400 group-data-[status=online]:bg-emerald-400 group-data-[status=online]:shadow-[0_0_6px_rgba(52,211,153,0.8)] group-data-[status=reconnecting]:bg-amber-400"
      />
      <span className="max-sm:sr-only">{statusLabel[status]}</span>
    </span>
  );
}
