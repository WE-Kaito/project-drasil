/**
 * Shown instead of the board below 600 px width from 600 px height (`usePortraitPhone`, human 2026-10-25 / 2026-11-05): the
 * human's "rotate-phone" Lottie, converted once to a looping APNG (ADR), and a short caption. Only
 * the board view is swapped; the game session and its stores keep running.
 */
export function RotateScreen() {
  return (
    <div
      data-testid="rotate-screen"
      role="status"
      className="flex flex-1 flex-col items-center justify-center gap-3 text-center"
    >
      <img
        src="/animations/rotate-phone.png"
        alt=""
        width={160}
        height={160}
        className="size-40 select-none nature:[filter:brightness(0)_invert(1)_var(--loose-shadow-icon)]"
        draggable={false}
      />
      <p className="loose-label text-lg font-semibold">Rotate your device</p>
      <p className="loose-label max-w-64 text-sm text-white/60 nature:text-white/90">
        The board needs landscape on phones.
      </p>
    </div>
  );
}
