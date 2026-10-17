import { faBell, faRightFromBracket } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useQueryClient } from '@tanstack/react-query';
import { Link, Outlet, useNavigate } from 'react-router';
import { disconnectPresence } from '../../../colyseus/adapter';
import { logout as endSession } from '../../../data/auth';
import { meQueryKey, useMe } from '../../../data/useMe';
import { Avatar } from '../../atoms/Avatar';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassPanel } from '../../atoms/GlassPanel';
import { PresenceConnector } from '../session/PresenceConnector';

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]!.toUpperCase())
      .join('') || '?'
  );
}

/**
 * Layout for every protected route: glass header, page outlet, app-wide presence.
 * The header is the only blurred glass layer in the shell; everything in the outlet scrolls under
 * it and therefore uses `blur={false}` surfaces (tint + border only).
 */
export function AppShell() {
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  async function logout() {
    disconnectPresence();
    await endSession();
    await queryClient.invalidateQueries({ queryKey: meQueryKey });
    await navigate('/login', { replace: true });
  }

  if (!me || me.banned) return null;

  return (
    <div className="min-h-dvh">
      <div className="sticky top-0 z-20 px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <GlassPanel className="mx-auto max-w-screen-md rounded-2xl">
          <header className="flex items-center gap-3 px-3 py-2">
            <Link
              to="/"
              className="flex min-w-0 flex-1 items-center gap-3 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              <Avatar src={me.avatar} alt={me.displayName} fallback={initials(me.displayName)} />
              <span className="hidden truncate font-semibold min-[400px]:block">
                {me.displayName}
              </span>
            </Link>
            <GlassButton blur={false} size="icon" aria-label="Notifications">
              <FontAwesomeIcon icon={faBell} />
            </GlassButton>
            <GlassButton
              blur={false}
              size="sm"
              className="h-10"
              icon={<FontAwesomeIcon icon={faRightFromBracket} />}
              onClick={() => void logout()}
            >
              Logout
            </GlassButton>
          </header>
        </GlassPanel>
      </div>
      <Outlet />
      <PresenceConnector />
    </div>
  );
}
