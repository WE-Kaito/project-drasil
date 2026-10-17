import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { authClient } from '../../../auth/authClient';
import { meQueryKey, useMe } from '../../../data/useMe';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassPanel } from '../../atoms/GlassPanel';

export function HomePage() {
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  async function logout() {
    await authClient.signOut();
    await queryClient.invalidateQueries({ queryKey: meQueryKey });
    await navigate('/login', { replace: true });
  }

  if (!me || me.banned) return null;

  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <GlassPanel className="max-w-sm">
        <div className="flex flex-col items-center gap-6 p-8">
          <p>
            Logged in as <span className="font-semibold">{me.displayName}</span>
          </p>
          <GlassButton nested onClick={() => void logout()}>
            Logout
          </GlassButton>
        </div>
      </GlassPanel>
    </main>
  );
}
