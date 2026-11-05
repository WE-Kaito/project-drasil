import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { playSfx } from '../../../sound/sfx';
import { useMediaQuery } from '../../../state/useMediaQuery';
import { useQuickPlayStore } from './quickPlayStore';

/** Legacy: `COMPUTE_GAME` → countdown → navigate after 3150 ms. */
export const MATCH_COUNTDOWN_MS = 3150;

/** The game whose countdown sound already played (StrictMode re-runs effects in development). */
let soundedFor: string | null = null;

/**
 * Match found (legacy lobby): a blocking full-screen overlay with the countdown animation and
 * sound, then the game page. Shown while the Quick Play store is `matched`; a repeated `matched`
 * cannot restart it (the store enters `matched` once per search). Leaving the page unmounts it
 * and clears the timer.
 */
export function MatchCountdown() {
  const gameId = useQuickPlayStore((s) => (s.status === 'matched' ? s.gameId : null));
  return gameId ? <CountdownOverlay key={gameId} gameId={gameId} /> : null;
}

function CountdownOverlay({ gameId }: { gameId: string }) {
  const navigate = useNavigate();
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const animationRef = useRef<HTMLDivElement>(null);

  // Modal: everything else is inert, Escape cannot close it.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);

  useEffect(() => {
    if (soundedFor !== gameId) {
      soundedFor = gameId;
      playSfx('countdown');
    }
    const timer = setTimeout(() => navigate(`/game/${gameId}`), MATCH_COUNTDOWN_MS);
    return () => clearTimeout(timer);
  }, [gameId, navigate]);

  // The Lottie player (light build, SVG renderer) and the animation load only when the overlay
  // opens, as their own chunks; reduced motion shows the plain number countdown instead.
  useEffect(() => {
    if (reduced) return;
    let cancelled = false;
    let destroy: (() => void) | undefined;
    Promise.all([
      import('lottie-web/build/player/lottie_light'),
      import('../../../assets/lottie/countdown.json'),
    ])
      .then(([{ default: lottie }, { default: animationData }]) => {
        const container = animationRef.current;
        if (cancelled || !container) return;
        const animation = lottie.loadAnimation({
          container,
          renderer: 'svg',
          loop: false,
          autoplay: true,
          animationData,
        });
        destroy = () => animation.destroy();
      })
      .catch((error: unknown) => console.debug('[countdown] animation unavailable', error));
    return () => {
      cancelled = true;
      destroy?.();
    };
  }, [reduced]);

  return (
    <dialog
      ref={dialogRef}
      aria-label="Match found"
      data-testid="match-countdown"
      onCancel={(event) => event.preventDefault()}
      className="m-0 grid h-dvh max-h-none w-dvw max-w-none place-items-center border-0 bg-black/70 p-4 text-white backdrop:bg-transparent"
    >
      <div className="flex flex-col items-center gap-4">
        <p className="text-xl font-semibold">Match found</p>
        {reduced ? (
          <StaticCountdown />
        ) : (
          <div
            ref={animationRef}
            aria-hidden
            data-testid="countdown-animation"
            className="size-60"
          />
        )}
      </div>
    </dialog>
  );
}

/** Reduced motion: 3, 2, 1 as text over the countdown's duration. */
function StaticCountdown() {
  const [left, setLeft] = useState(3);
  useEffect(() => {
    if (left <= 1) return;
    const timer = setTimeout(() => setLeft(left - 1), MATCH_COUNTDOWN_MS / 3);
    return () => clearTimeout(timer);
  }, [left]);
  return (
    <p data-testid="countdown-static" className="font-awsum text-6xl tabular-nums" aria-live="off">
      {left}
    </p>
  );
}
