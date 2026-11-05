/** Ported verbatim from `legacy/frontend/src/assets/lotties/my-security-apng.png` (#49). */
const SECURITY_APNG_URL = '/animations/my-security-apng.png';
/**
 * The opponent's colouring: rendered once from the legacy Lottie `opponentSecurity.json` (same
 * animation, red) to an APNG with the own one's size and timing (250², 78 frames at 30 fps,
 * loops forever; ADR-039 revision).
 */
const OPP_SECURITY_APNG_URL = '/animations/opponent-security-apng.png';

/**
 * The legacy security animation (the looping APNG of `PlayerSecurityStack`, ADR-039: no Lottie),
 * now played around the big card of a security reveal (`RevealFlight`, #49): a square centred
 * behind the card. The shield fills only about half of the 250 px frame (≈ 0.51 × 0.58), so the
 * frame is 2.6 × the card width: the shield then frames the card (sides and top visible around
 * it). Decorative, no pointer events.
 */
export function SecurityAnimation({ side = 'own' }: { side?: 'own' | 'opp' }) {
  return (
    <img
      src={side === 'opp' ? OPP_SECURITY_APNG_URL : SECURITY_APNG_URL}
      alt=""
      aria-hidden
      draggable={false}
      data-testid="security-animation"
      data-side={side}
      className="pointer-events-none absolute top-1/2 left-1/2 aspect-square w-[260%] max-w-none -translate-1/2 object-contain select-none"
    />
  );
}
