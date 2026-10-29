import { faBell, faPen, faRightFromBracket } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useQueryClient } from '@tanstack/react-query';
import { Link, Outlet, useNavigate } from 'react-router';
import { disconnectPresence } from '../../../colyseus/adapter';
import { logout as endSession } from '../../../data/auth';
import { meQueryKey, useMe } from '../../../data/useMe';
import { Avatar } from '../../atoms/Avatar';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassNav } from '../../atoms/GlassNav';
import { SfxToggle } from '../sound/SfxToggle';

/**
 * Layout for the protected pages: full-width glass header and page outlet (presence lives in the
 * parent `SessionLayout`). Back button and page title live in each page's `PageBar`. The header is
 * static (not sticky), so no glass surface ever scrolls under another one. `variant="game"` drops
 * the header for board pages, whose pinned page bar takes its place.
 */
export interface AppShellProps {
  /**
   * `game`: no app header (avatar / name / bell / logout); the page's pinned `PageBar` takes its
   * place (`/test`, later the game page).
   */
  variant?: 'default' | 'game';
}

export function AppShell({ variant = 'default' }: AppShellProps) {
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
    // Flex column so a page's `main` can take the remaining height (`flex-1`, e.g. LoadingView);
    // `*:w-full` keeps `mx-auto max-w-*` children (page bar, mains) at their full column width.
    <div className="flex min-h-dvh flex-col *:w-full">
      {variant === 'default' && (
        <GlassNav className="pt-[env(safe-area-inset-top)]">
          <div className="mx-auto flex h-14 max-w-screen-md items-center gap-3 px-4">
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
              <span className="hidden truncate text-lg font-semibold min-[400px]:block">
                {me.displayName}
              </span>
            </Link>
            <SfxToggle />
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
      )}
      <Outlet />
    </div>
  );
}
