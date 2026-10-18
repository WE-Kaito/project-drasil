import { faUsers } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useShallow } from 'zustand/react/shallow';
import { useMe } from '../../../data/useMe';
import { usePresenceStore, type PresenceStatus } from '../../../state/presenceStore';
import { GlassPanel } from '../../atoms/GlassPanel';
import { PageBar } from '../shell/PageBar';

const statusLabel: Record<PresenceStatus, string> = {
  connecting: 'Connecting',
  online: 'Online',
  reconnecting: 'Reconnecting',
  offline: 'Offline',
};

const statusDot: Record<PresenceStatus, string> = {
  connecting: 'bg-amber-400',
  online: 'bg-emerald-400',
  reconnecting: 'bg-amber-400',
  offline: 'bg-neutral-500',
};

export function LobbyPage() {
  const { data: me } = useMe();
  const selfId = me && !me.banned ? me.id : null;
  const status = usePresenceStore((s) => s.status);
  const count = usePresenceStore((s) => s.count);
  const users = usePresenceStore(useShallow((s) => s.users));

  // The server sorts alphabetically; we only move the current user to the top.
  const self = users.find((user) => user.id === selfId);
  const ordered = self ? [self, ...users.filter((user) => user !== self)] : users;

  return (
    <>
      <PageBar title="Lobby" />
      <main className="mx-auto max-w-screen-md p-4">
        <GlassPanel>
          <div className="flex flex-col gap-4 p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-3 text-xl font-bold">
                <span role="img" aria-label="Online users">
                  <FontAwesomeIcon icon={faUsers} />
                </span>
                <span data-testid="online-count">{count}</span>
                <span className="text-base font-normal text-neutral-300">online</span>
              </h2>
              <span
                role="status"
                className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs"
              >
                <span aria-hidden className={`size-2 rounded-full ${statusDot[status]}`} />
                {statusLabel[status]}
              </span>
            </div>
            <ul className="flex flex-col divide-y divide-white/10" aria-label="Online users list">
              {ordered.map((user) => {
                const isSelf = user.id === selfId;
                return (
                  <li
                    key={user.id}
                    data-self={isSelf}
                    className="flex items-center justify-between gap-2 py-2 data-[self=true]:font-semibold"
                  >
                    <span className="truncate">{user.displayName}</span>
                    {isSelf && (
                      <span className="shrink-0 rounded-full bg-white/15 px-2 py-0.5 text-xs">
                        you
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </GlassPanel>
      </main>
    </>
  );
}
