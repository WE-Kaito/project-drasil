import { faRightFromBracket } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useQueryClient } from '@tanstack/react-query';
import { Link, Outlet, useNavigate } from 'react-router';
import { disconnectPresence } from '../../../colyseus/adapter';
import { logout as endSession } from '../../../data/auth';
import { meQueryKey, useMe } from '../../../data/useMe';
import { radio } from '../../../sound/radio';
import { Avatar } from '../../atoms/Avatar';
import { RoundAvatar } from '../../atoms/RoundAvatar';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassNav } from '../../atoms/GlassNav';
import { AdminButton } from '../admin/AdminButton';
import { FriendsButton } from '../friends/FriendsButton';
import { FILLED } from '../game/end/RematchButton';
import { SoundButton } from '../sound/SoundButton';
import { PresenceIndicator } from './PresenceIndicator';
import { ThemeButton } from './ThemeButton';

/**
 * Layout for the protected pages: full-width glass header and page outlet (presence lives in the
 * parent `SessionLayout`). Back button and page title live in each page's `PageBar`. The header is
 * static (not sticky), so no glass surface ever scrolls under another one. `variant="game"` drops
 * the header for board pages, whose pinned page bar takes its place.
 */
export interface AppShellProps {
  /**
   * `game`: no app header (avatar / name / friends / logout); the page's pinned `PageBar` takes its
   * place (`/playground`, later the game page).
   */
  variant?: 'default' | 'game';
}

export function AppShell({ variant = 'default' }: AppShellProps) {
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  async function logout() {
    disconnectPresence();
    // The login page has no radio controls (ADR-077).
    radio.pause();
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
              <span className="shrink-0">
                {/* The Discord avatar option (ADR-065): round, no ring, the sprite's 36 px. */}
                {me.useDiscordAvatar ? (
                  <RoundAvatar
                    src={me.discordAvatarUrl}
                    alt={me.displayName}
                    data-testid="header-discord-avatar"
                    className="size-9"
                  />
                ) : (
                  <Avatar avatarId={me.avatarId} alt={me.displayName} />
                )}
              </span>
              {/* Hover / focus: the name glows like the home menu rows (no pen overlay). */}
              <span
                data-testid="header-name"
                className="hidden truncate text-lg font-semibold transition-[color,text-shadow] duration-200 ease-out group-hover:text-[color:var(--glass-border-glow)] group-hover:[text-shadow:0_0_10px_var(--glass-glow),0_0_2px_var(--glass-glow)] group-focus-visible:text-[color:var(--glass-border-glow)] group-focus-visible:[text-shadow:0_0_10px_var(--glass-glow),0_0_2px_var(--glass-glow)] motion-reduce:transition-none min-[400px]:block"
              >
                {me.displayName}
              </span>
            </Link>
            <PresenceIndicator />
            {/* Admins only (ADR-083): bans and reports; first button after the presence indicator
                (human 2026-11-14). */}
            <AdminButton />
            <SoundButton />
            {/* Friends (ADR-075) replaced the inert notifications bell. */}
            <FriendsButton />
            <ThemeButton />
            {/* Icon only, the dialogs' red filled button (human 2026-11-12; before: red icon). */}
            <GlassButton
              blur={false}
              size="icon"
              aria-label="Logout"
              title="Logout"
              data-testid="logout-button"
              className={FILLED.red}
              onClick={() => void logout()}
            >
              <FontAwesomeIcon icon={faRightFromBracket} />
            </GlassButton>
          </div>
        </GlassNav>
      )}
      <Outlet />
    </div>
  );
}
