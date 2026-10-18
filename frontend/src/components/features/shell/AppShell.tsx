import { faArrowLeft, faBell, faRightFromBracket } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useQueryClient } from '@tanstack/react-query';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import { disconnectPresence } from '../../../colyseus/adapter';
import { logout as endSession } from '../../../data/auth';
import { meQueryKey, useMe } from '../../../data/useMe';
import { Avatar } from '../../atoms/Avatar';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassNav } from '../../atoms/GlassNav';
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
 * Layout for every protected route except `/login`: full-width glass header, page outlet,
 * app-wide presence. The header is static (not sticky), so no glass surface ever scrolls under
 * another one. The in-game board will not use this shell (later).
 */
export function AppShell() {
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // First-level pages go back to home; nested pages will pass their own parent later.
  const backTo = pathname === '/' ? null : '/';

  async function logout() {
    disconnectPresence();
    await endSession();
    await queryClient.invalidateQueries({ queryKey: meQueryKey });
    await navigate('/login', { replace: true });
  }

  if (!me || me.banned) return null;

  return (
    <div className="min-h-dvh">
      <GlassNav className="pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-14 max-w-screen-md items-center gap-3 px-4">
          {backTo !== null && (
            <GlassButton
              blur={false}
              size="icon"
              aria-label="Back"
              onClick={() => void navigate(backTo)}
            >
              <FontAwesomeIcon icon={faArrowLeft} />
            </GlassButton>
          )}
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
            icon={<FontAwesomeIcon icon={faRightFromBracket} />}
            onClick={() => void logout()}
          >
            Logout
          </GlassButton>
        </div>
      </GlassNav>
      <Outlet />
      <PresenceConnector />
    </div>
  );
}
