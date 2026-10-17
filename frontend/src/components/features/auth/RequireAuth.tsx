import { Navigate, Outlet } from 'react-router';
import { useMe } from '../../../data/useMe';

/** Route guard: renders nothing until the session is known, then the outlet or `/login`. */
export function RequireAuth() {
  const { data: me, isPending } = useMe();
  if (isPending) return null;
  if (!me || me.banned) return <Navigate to="/login" replace />;
  return <Outlet />;
}
