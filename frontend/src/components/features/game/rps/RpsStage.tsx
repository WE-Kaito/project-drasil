import { faCheck, faHexagon, faQuestion } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { RPS_CHOICES, type RpsChoice, type RpsReveal, type Seat } from '@drasil/shared';
import { useEffect, useState } from 'react';
import { useGameRelay, useGameSession } from '../useGameRelay';

/** Reveal timeline (ms after both moves are known; ADR-061). */
export const RPS_TIMING = {
  /** The own move slides to the centre (CSS `--rps-move-ms` 600 ms), the others fade. */
  flip: 700,
  /** The opponent's dummy turns into its move (CSS `--rps-flip-ms` 220 ms); then the result. */
  result: 1000,
  /** Hold on the result, then the board (or, after a tie, the next round). */
  end: 2600,
  /** Reduced motion: the result at once, held this long. */
  reducedEnd: 1500,
} as const;

const LABEL: Record<RpsChoice, string> = { scissors: 'Scissors', stone: 'Stone', paper: 'Paper' };
const image = (choice: RpsChoice) => `/images/${choice}.png`;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

type Step = 'move' | 'flip' | 'result';
const firstStep = (): Step => (reducedMotion() ? 'result' : 'move');

/**
 * Online games only (ADR-061): rock-paper-scissors decides the starting player before the board
 * and the mulligan show. Full-screen in the game page's main. The opponent is a hexagon dummy on
 * top, the own three moves below (spectators: both seats as dummies). A pick locks at once (the
 * room ignores a second one). When the room reveals both moves: the own move slides to the
 * centre, the opponent's dummy turns into its move mirrored vertically, the result holds, then
 * the board shows (`finishRps`) — or, after a tie, the next round. The room's status is the
 * source; a stage that mounts with a reveal already known (reload) does not replay it.
 */
export function RpsStage() {
  const rps = useGameSession((s) => s.rps);
  const sent = useGameSession((s) => s.rpsSent);
  const spectator = useGameSession((s) => s.spectator);
  const bottomSeat = useGameSession((s) => s.bottomSeat);
  const bottomName = useGameSession((s) => s.bottomName);
  const topName = useGameSession((s) => s.topName);
  const { pickRps, finishRps } = useGameRelay();

  const lastRound = rps?.last?.round ?? 0;
  // Reveals known when the stage mounted are history (a reload after a tie): no replay.
  const [doneRound, setDoneRound] = useState(lastRound);
  const [step, setStep] = useState<Step>(firstStep);
  const revealing = lastRound > doneRound;

  // Warm the cache: a revealed move must not pop in late (spectators have no buttons).
  useEffect(() => {
    for (const choice of RPS_CHOICES) new Image().src = image(choice);
  }, []);

  useEffect(() => {
    if (lastRound <= doneRound) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, run: () => void) => timers.push(setTimeout(run, ms));
    const reduced = reducedMotion();
    if (!reduced) {
      at(RPS_TIMING.flip, () => setStep('flip'));
      at(RPS_TIMING.result, () => setStep('result'));
    }
    at(reduced ? RPS_TIMING.reducedEnd : RPS_TIMING.end, () => {
      if (useGameSession.getState().rps?.startingPlayer != null) {
        finishRps();
        return;
      }
      setDoneRound(lastRound);
      setStep(firstStep());
    });
    return () => timers.forEach(clearTimeout);
  }, [lastRound, doneRound, finishRps]);

  if (!rps) {
    return (
      <p role="status" className="loose-label m-auto text-sm text-neutral-200">
        Joining the game…
      </p>
    );
  }

  const topSeat: Seat = bottomSeat === 0 ? 1 : 0;
  const reveal: RpsReveal | null = revealing ? rps.last : null;
  const own = rps.own ?? (sent?.round === rps.round ? sent.choice : null);
  const selected = reveal ? reveal.picks[bottomSeat] : own;
  const result = reveal && step === 'result';
  const winner = result ? reveal.winner : undefined;
  const lost = (seat: Seat) => winner != null && winner !== seat;

  let status: string;
  if (result) {
    if (reveal.winner === null) status = 'Draw — again';
    else if (spectator)
      status = `${(reveal.winner === bottomSeat ? bottomName : topName) ?? 'Player'} starts`;
    else status = reveal.winner === bottomSeat ? 'You start' : 'Opponent starts';
  } else if (reveal) status = 'Both locked in';
  else if (spectator) status = 'The players choose who starts…';
  else if (own) status = 'Waiting for opponent…';
  else status = 'Choose scissors, stone or paper';

  return (
    <section
      data-testid="rps-stage"
      aria-label="Rock paper scissors"
      data-phase={reveal ? 'reveal' : 'pick'}
      data-outcome={result ? (winner === null ? 'tie' : 'decided') : undefined}
      className="rps-stage m-auto flex w-full flex-col items-center gap-[var(--rps-gap)] py-2"
    >
      <SeatDummy
        name={topName}
        locked={rps.locked[topSeat] || reveal !== null}
        choice={reveal ? reveal.picks[topSeat] : null}
        revealed={reveal !== null && step !== 'move'}
        lost={lost(topSeat)}
        mirrored
        testId="rps-opponent"
      />
      <p
        data-testid="rps-status"
        role="status"
        className="loose-label min-h-7 text-center text-lg font-semibold text-neutral-100 [text-shadow:0_1px_6px_rgb(0_0_0/0.8)]"
      >
        {status}
        {!reveal && rps.round > 1 && (
          <span className="ml-2 text-sm font-normal text-white/60 nature:text-white/90">
            Round {rps.round}
          </span>
        )}
      </p>
      {spectator ? (
        <SeatDummy
          name={bottomName}
          locked={rps.locked[bottomSeat] || reveal !== null}
          choice={reveal ? reveal.picks[bottomSeat] : null}
          revealed={reveal !== null && step !== 'move'}
          lost={lost(bottomSeat)}
          mirrored={false}
          testId="rps-bottom"
        />
      ) : (
        <div role="group" aria-label="Your move" className="flex gap-[var(--rps-gap)]">
          {RPS_CHOICES.map((choice, slot) => (
            <button
              key={choice}
              type="button"
              data-testid={`rps-choice-${choice}`}
              data-rps={choice}
              data-slot={slot}
              data-selected={selected === choice}
              data-lost={selected === choice && lost(bottomSeat)}
              aria-pressed={selected === choice}
              aria-label={LABEL[choice]}
              disabled={selected !== null || reveal !== null}
              onClick={() => pickRps(choice)}
              className="rps-choice rps-box cursor-pointer rounded-[18%] select-none disabled:cursor-default"
            >
              <img
                src={image(choice)}
                alt=""
                width={474}
                height={470}
                draggable={false}
                className="size-full"
              />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

/**
 * A seat that is not the own one: a hexagon with "?"; once the reveal starts its move is mounted
 * hidden (`choice`) and fades in over the dummy when `revealed`.
 */
function SeatDummy({
  name,
  locked,
  choice,
  revealed,
  lost,
  mirrored,
  testId,
}: {
  name: string | null;
  locked: boolean;
  choice: RpsChoice | null;
  revealed: boolean;
  lost: boolean;
  mirrored: boolean;
  testId: string;
}) {
  return (
    <div className="flex flex-col items-center gap-1">
      <div
        data-testid={testId}
        data-revealed={revealed}
        className="rps-box relative grid place-items-center [&>*]:col-start-1 [&>*]:row-start-1"
      >
        <div
          data-locked={locked}
          className="rps-dummy relative grid size-full place-items-center motion-safe:data-[locked=false]:animate-pulse"
        >
          <FontAwesomeIcon icon={faHexagon} className="rps-hex" aria-hidden />
          <FontAwesomeIcon icon={faQuestion} className="rps-question" aria-hidden />
        </div>
        {choice && (
          <img
            data-testid={`${testId}-choice`}
            data-rps={choice}
            data-mirrored={mirrored}
            data-lost={lost}
            src={image(choice)}
            alt={`${name ?? 'Opponent'} chose ${LABEL[choice]}`}
            width={474}
            height={470}
            draggable={false}
            className="rps-reveal size-full select-none"
          />
        )}
      </div>
      <p className="loose-label flex min-h-6 items-center gap-2 text-sm text-neutral-200">
        <span className="max-w-48 truncate">{name}</span>
        {locked && (
          <span
            data-testid={`${testId}-locked`}
            className="flex items-center gap-1 rounded-full bg-emerald-400/15 px-2 nature:bg-emerald-950/85 py-0.5 text-xs text-emerald-200"
          >
            <FontAwesomeIcon icon={faCheck} aria-hidden />
            Locked in
          </span>
        )}
      </p>
    </div>
  );
}
