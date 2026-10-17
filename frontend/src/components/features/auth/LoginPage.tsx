import { faDiscord } from '@fortawesome/free-brands-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Navigate } from 'react-router';
import { authClient } from '../../../auth/authClient';
import { useMe } from '../../../data/useMe';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassPanel } from '../../atoms/GlassPanel';

function signInWithDiscord() {
  void authClient.signIn.social({ provider: 'discord', callbackURL: window.location.origin + '/' });
}

export function LoginPage() {
  const { data: me, isPending } = useMe();
  if (isPending) return null;
  if (me && !me.banned) return <Navigate to="/" replace />;

  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <GlassPanel className="max-w-sm">
        <div className="flex flex-col items-center gap-6 p-8">
          <h1 className="text-2xl font-bold tracking-tight">Project Drasil</h1>
          {me?.banned ? (
            <p role="alert" className="text-center text-sm text-red-300">
              This account is banned{me.reason ? `: ${me.reason}` : '.'}
            </p>
          ) : (
            <GlassButton
              nested
              size="lg"
              icon={<FontAwesomeIcon icon={faDiscord} />}
              onClick={signInWithDiscord}
            >
              Login with Discord
            </GlassButton>
          )}
        </div>
      </GlassPanel>
    </main>
  );
}
