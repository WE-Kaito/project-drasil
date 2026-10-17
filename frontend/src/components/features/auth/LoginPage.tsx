import { faDiscord } from '@fortawesome/free-brands-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Navigate, useSearchParams } from 'react-router';
import { loginWithDiscord } from '../../../data/auth';
import { useMe } from '../../../data/useMe';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassPanel } from '../../atoms/GlassPanel';

export function LoginPage() {
  const { data: me, isPending } = useMe();
  const [searchParams] = useSearchParams();
  const oauthFailed = searchParams.get('error') === 'oauth';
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
            <>
              {oauthFailed && (
                <p role="alert" className="text-center text-sm text-red-300">
                  Login failed, try again.
                </p>
              )}
              <GlassButton
                blur={false}
                size="lg"
                className="text-white before:border-transparent before:bg-[#5865F2] before:saturate-100 hover:before:bg-[#4752C4] dark:text-white"
                icon={<FontAwesomeIcon icon={faDiscord} />}
                onClick={loginWithDiscord}
              >
                Login with Discord
              </GlassButton>
            </>
          )}
        </div>
      </GlassPanel>
    </main>
  );
}
