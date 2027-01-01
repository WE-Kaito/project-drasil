import { faDiscord } from '@fortawesome/free-brands-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Navigate, useSearchParams } from 'react-router';
import { loginWithDiscord } from '../../../data/auth';
import { useMe } from '../../../data/useMe';
import { GlassButton } from '../../atoms/GlassButton';

const LOGIN_ART = [
  { src: '/backgrounds/shotoandpteromon.webp', side: 'left' },
  { src: '/backgrounds/yuukiandimpmon.webp', side: 'right' },
] as const;

export function LoginPage() {
  const { data: me, isPending } = useMe();
  const [searchParams] = useSearchParams();
  const oauthFailed = searchParams.get('error') === 'oauth';
  if (isPending) return null;
  if (me && !me.banned) return <Navigate to="/" replace />;

  return (
    // Headline over the panel, both centred in the particle egg (ParticleEggBackground).
    <main className="relative grid min-h-dvh place-items-center overflow-hidden p-4">
      {/* Partner art left and right of the egg (human 2026-11-16), from md up; decorative. A
          missing file hides itself instead of showing a broken image. */}
      {LOGIN_ART.map(({ src, side }) => (
        <img
          key={src}
          src={src}
          alt=""
          aria-hidden
          draggable={false}
          data-testid={`login-art-${side}`}
          onError={(e) => e.currentTarget.remove()}
          className="pointer-events-none absolute bottom-0 hidden h-[78dvh] max-w-[34vw] object-contain object-bottom select-none data-[side=left]:left-[2vw] data-[side=right]:right-[2vw] md:block compact:hidden"
          data-side={side}
        />
      ))}
      <div className="relative flex w-full max-w-sm flex-col items-center gap-[70px]">
        {/* Legacy Header on /login: "Project" (orange) / line break / "Drasil" (blue). Synthetic
            bold italic as in legacy (the font has one face). "Drasil" stays 60 px on phones
            (legacy inline style beats its media query). Centred (human 2026-11-16). */}
        <h1 className="nature:[filter:drop-shadow(0_1px_3px_rgb(0_0_0/0.9))_drop-shadow(0_4px_12px_rgb(0_0_0/0.75))] text-center font-pixel text-[45px] font-bold tracking-[2px] text-(--headline-project) italic [-webkit-text-stroke:2px_var(--headline-stroke)] [text-shadow:2px_4px_1px_var(--headline-shadow-project)] md:text-[60px]">
          Project <br />
          <span className="relative text-[60px] text-(--headline-drasil) [text-shadow:1.5px_3px_1px_var(--headline-shadow-drasil)]">
            Drasil
          </span>
        </h1>
        {/* No panel around the button (human 2026-11-16). */}
        <div className="flex w-full flex-col items-center gap-6">
          {me?.banned ? (
            <p role="alert" className="loose-label text-center text-sm text-red-300">
              This account is banned{me.reason ? `: ${me.reason}` : '.'}
            </p>
          ) : (
            <>
              {oauthFailed && (
                <p role="alert" className="loose-label text-center text-sm text-red-300">
                  Login failed, try again.
                </p>
              )}
              <GlassButton
                variant="accent"
                blur={false}
                size="lg"
                className="from-[#6a75f5]/90 via-[#5865F2]/85 to-[#4752C4]/90"
                icon={<FontAwesomeIcon icon={faDiscord} />}
                onClick={loginWithDiscord}
              >
                Login with Discord
              </GlassButton>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
