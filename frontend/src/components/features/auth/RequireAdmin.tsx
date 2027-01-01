import { Navigate, Outlet } from 'react-router';
import { useIsAdmin } from '../../../data/useMe';

/**
 * Route guard for the admin pages (human 2026-12-31), inside `RequireAuth` (which renders nothing
 * until the session is known, so nothing flashes here): admins get the outlet, everyone else goes
 * to `to`. Convenience only: the server refuses the admin API by itself.
 */
export function RequireAdmin({ to }: { to: string }) {
  return useIsAdmin() ? <Outlet /> : <Navigate to={to} replace />;
}
