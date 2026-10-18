import { faArrowLeft, faBell, faPen, faRightFromBracket } from '@fortawesome/free-solid-svg-icons';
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
            to="/profile"
            aria-label="Edit profile"
            className="group flex min-w-0 flex-1 items-center gap-3 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          >
            <span className="relative shrink-0">
              <Avatar avatarId={me.avatarId} alt={me.displayName} />
              <span
                aria-hidden
                data-testid="avatar-edit-overlay"
                className="absolute inset-0 grid place-items-center bg-black/50 text-xs opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
              >
                <FontAwesomeIcon icon={faPen} />
              </span>
            </span>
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
