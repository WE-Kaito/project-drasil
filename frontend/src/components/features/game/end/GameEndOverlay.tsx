import { DEFAULT_AVATAR_ID, type Seat } from '@drasil/shared';
import { faCircleXmark, faPowerOff } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useId, useRef, useState, type Ref } from 'react';
import { useNavigate } from 'react-router';
import { cn } from '@/lib/utils';
import { useMe } from '../../../../data/useMe';
import { useGameStore } from '../../../../state/gameStore';
import { Avatar } from '../../../atoms/Avatar';
import { GLASS_RING } from '../../../atoms/avatarRing';
import { RoundAvatar } from '../../../atoms/RoundAvatar';
import { GlassButton } from '../../../atoms/GlassButton';
import { boardUi, useBoardUi } from '../boardUiStore';
import { useGameRelay, useGameSession } from '../useGameRelay';
import { useBottomDiscordAvatar, useTopDiscordAvatar } from '../zones/useDiscordAvatars';
import { FILLED, RematchButton } from './RematchButton';
import { useOnlineRematch } from './useEndControls';

/** End animation timeline (ms; ADR-063). */
export const END_TIMING = {
  /** Avatars fade in, then the fireball starts. */
  intro: 350,
  /** Fireball flight from the winner to the loser. */
  flight: 800,
  /** Pixel explosion on the loser (the CSS `pixel-burst` keyframes), then the headline. */
  impact: 450,
  /** Headline in, then the buttons. */
  headline: 450,
} as const;

type Stage = 'intro' | 'fire' | 'impact' | 'headline' | 'done';
const ORDER: Stage[] = ['intro', 'fire', 'impact', 'headline', 'done'];
const reached = (stage: Stage, at: Stage) => ORDER.indexOf(stage) >= ORDER.indexOf(at);

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The end screen (human 2026-11-07, ADR-063) over the board once `result` is set: 75 % black, the
 * two avatars facing each other (left: the viewer, mirrored; spectators: seat 0), a fireball
 * (`/animations/fire-ball.gif`) from the winner to the loser, a pixel explosion and the loser darkened
 * to 50 %, then the headline ("You win!" / "Game Over"; spectators "<name> wins"), for a leave or
 * a timeout a small reason line (#105, ADR-067), and Leave /
 * Rematch? / Close. Plays only for a result that arrived live (`boardUi.endPlay`); a snapshot /
 * reload, reduced motion or a remount shows the end state at once. Close hides it for this result
 * (client-only); the board stays playable. Outside the Card tree; reads primitives only.
 */
export function GameEndOverlay() {
  const winner = useGameStore((s) => s.result?.winner ?? null);
  const closed = useBoardUi((s) => s.endClosed);
  if (winner === null || closed) return null;
  return <EndScreen winner={winner} />;
}

function EndScreen({ winner }: { winner: Seat }) {
  const navigate = useNavigate();
  const { data: me } = useMe();
  const { rematch } = useGameRelay();
  const viewer = useGameStore((s) => s.seat);
  const reason = useGameStore((s) => s.result?.reason ?? null);
  const mode = useGameSession((s) => s.mode);
  const spectator = useGameSession((s) => s.spectator);
  const bottomAvatar = useGameSession((s) => s.bottomAvatarId);
  const topAvatar = useGameSession((s) => s.opponentAvatarId);
  const bottomName = useGameSession((s) => s.bottomName);
  const topName = useGameSession((s) => s.topName);
  const leftDiscord = useBottomDiscordAvatar();
  const rightDiscord = useTopDiscordAvatar();
  const online = useOnlineRematch();
  const titleId = useId();

  // Decided once per mount: a live result animates, anything else shows the end state.
  const [animate] = useState(() => useBoardUi.getState().endPlay !== 0 && !reducedMotion());
  const [stage, setStage] = useState<Stage>(animate ? 'intro' : 'done');

  const stageRef = useRef<HTMLDivElement>(null);
  const leftRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const ballRef = useRef<HTMLImageElement>(null);
  const firstButton = useRef<HTMLButtonElement>(null);

  const leftWins = winner === viewer;

  // The timeline: intro → fire (the flight, once the fireball is rendered) → impact → headline → done.
  useEffect(() => {
    if (!animate) return;
    const next: Partial<Record<Stage, [Stage, number]>> = {
      intro: ['fire', END_TIMING.intro],
      impact: ['headline', END_TIMING.impact],
      headline: ['done', END_TIMING.headline],
    };
    const step = next[stage];
    if (step) {
      const timer = setTimeout(() => setStage(step[0]), step[1]);
      return () => clearTimeout(timer);
    }
    if (stage !== 'fire') return;
    const box = stageRef.current?.getBoundingClientRect();
    const from = (leftWins ? leftRef : rightRef).current?.getBoundingClientRect();
    const to = (leftWins ? rightRef : leftRef).current?.getBoundingClientRect();
    const ball = ballRef.current;
    if (!box || !from || !to || !ball) {
      setStage('impact');
      return;
    }
    // From the winner's inner edge to the loser's: exactly the 280 px gap.
    const inner = (r: DOMRect, rightEdge: boolean) => ({
      x: (rightEdge ? r.right : r.left) - box.left,
      y: r.top + r.height / 2 - box.top,
    });
    // The gif flies left → right; the right side winning mirrors it (right → left).
    const flip = leftWins ? '' : ' scaleX(-1)';
    const place = (p: { x: number; y: number }) =>
      `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)${flip}`;
    const flight = ball.animate(
      [{ transform: place(inner(from, leftWins)) }, { transform: place(inner(to, !leftWins)) }],
      {
        duration: END_TIMING.flight,
        easing: 'ease-in',
        fill: 'forwards',
      },
    );
    flight.onfinish = () => setStage('impact');
    return () => flight.cancel();
  }, [animate, stage, leftWins]);

  // Finished: a remount (or a later snapshot) shows the end state, never a replay.
  useEffect(() => {
    if (stage !== 'done') return;
    if (useBoardUi.getState().endPlay !== 0) boardUi.set({ endPlay: 0 });
    firstButton.current?.focus({ preventScroll: true });
  }, [stage]);

  const leftAvatar =
    (spectator ? bottomAvatar : me && !me.banned ? me.avatarId : null) ?? DEFAULT_AVATAR_ID;
  const rightAvatar = topAvatar ?? DEFAULT_AVATAR_ID;
  const leftName = bottomName ?? (me && !me.banned ? me.displayName : 'Player');
  const rightName = topName ?? 'Opponent';
  const headline = spectator
    ? `${leftWins ? leftName : rightName} wins`
    : leftWins
      ? 'You win!'
      : 'Game Over';
  const impacted = reached(stage, 'impact');
  const reasonLine = endReasonLine(reason, {
    spectator,
    leftWins,
    loserName: leftWins ? rightName : leftName,
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="game-end"
      data-stage={stage}
      data-winner={leftWins ? 'left' : 'right'}
      className="absolute inset-0 z-[70] flex flex-col items-center justify-center gap-4 bg-(--end-dim) p-4 compact:gap-2"
    >
      <h2
        id={titleId}
        data-testid="game-end-headline"
        data-shown={reached(stage, 'headline')}
        className="font-pixel text-4xl leading-none text-[ghostwhite] opacity-0 drop-shadow-[0_0_10px_rgb(148_224_255/0.7)] transition-[opacity,transform] duration-400 data-[shown=false]:-translate-y-2 data-[shown=true]:opacity-100 sm:text-6xl compact:text-3xl"
      >
        {headline}
      </h2>
      {reasonLine && (
        <p
          data-testid="game-end-reason"
          data-shown={reached(stage, 'headline')}
          className="text-sm text-neutral-300 opacity-0 transition-opacity duration-400 data-[shown=true]:opacity-100 compact:text-xs"
        >
          {reasonLine}
        </p>
      )}
      {/*
        The avatar row (human 2026-11-07): in the column's flow, centred like the headline and the
        buttons; a fixed 280 px gap between the avatars, which the fireball crosses.
      */}
      <div
        ref={stageRef}
        data-testid="game-end-row"
        className="relative flex shrink-0 items-center justify-center gap-[280px]"
      >
        <EndAvatar
          ref={leftRef}
          avatarId={leftAvatar}
          discordUrl={leftDiscord}
          name={leftName}
          side="left"
          lost={impacted && !leftWins}
          burst={stage === 'impact' && !leftWins}
          shown={stage !== 'intro' || !animate}
        />
        <EndAvatar
          ref={rightRef}
          avatarId={rightAvatar}
          discordUrl={rightDiscord}
          name={rightName}
          side="right"
          lost={impacted && leftWins}
          burst={stage === 'impact' && leftWins}
          shown={stage !== 'intro' || !animate}
        />
        {stage === 'fire' && (
          <img
            ref={ballRef}
            src="/animations/fire-ball.gif"
            alt=""
            aria-hidden
            data-testid="game-end-fireball"
            className="pointer-events-none absolute top-0 left-0 h-16 w-auto max-w-none select-none"
          />
        )}
      </div>
      <div
        data-shown={stage === 'done'}
        className="flex flex-wrap justify-center gap-12 opacity-0 transition-opacity duration-300 data-[shown=false]:pointer-events-none data-[shown=true]:opacity-100"
      >
        <GlassButton
          ref={firstButton}
          blur={false}
          size="sm"
          data-testid="game-end-leave"
          className={FILLED.red}
          icon={<FontAwesomeIcon icon={faPowerOff} />}
          onClick={() => void navigate(mode === 'online' ? '/game' : '/')}
        >
          Leave
        </GlassButton>
        {mode === 'local' ? (
          <RematchButton filled onClick={rematch} />
        ) : (
          online.offered && (
            <RematchButton
              filled
              votes={online.votes}
              pressed={online.voted}
              disabled={online.disabled}
              onClick={rematch}
            />
          )
        )}
        <GlassButton
          blur={false}
          size="sm"
          data-testid="game-end-close"
          icon={<FontAwesomeIcon icon={faCircleXmark} />}
          onClick={() => boardUi.set({ endClosed: true, endPlay: 0 })}
        >
          Close
        </GlassButton>
      </div>
    </div>
  );
}

/**
 * The small line under the headline (#105, ADR-067) for the results the room made: a seat left
 * the running game or ran out of time. None for an admitted finishing blow or a surrender.
 */
export function endReasonLine(
  reason: 'admitted' | 'surrendered' | 'left' | 'timeout' | null,
  view: { spectator: boolean; leftWins: boolean; loserName: string },
): string | null {
  if (reason !== 'left' && reason !== 'timeout') return null;
  if (view.spectator)
    return reason === 'left' ? `${view.loserName} left` : `${view.loserName} timed out`;
  if (view.leftWins) return reason === 'left' ? 'Opponent left' : 'Opponent timed out';
  return reason === 'left' ? 'You left the game' : 'You timed out';
}

/**
 * One end-screen avatar: the sprite (left mirrored), or a seat's Discord avatar (ADR-065) round with
 * the board's glass ring and never mirrored. The fireball and the pixel burst use this box either way.
 */
function EndAvatar({
  ref,
  avatarId,
  discordUrl,
  name,
  side,
  lost,
  burst,
  shown,
}: {
  ref: Ref<HTMLDivElement>;
  avatarId: string;
  discordUrl: string | null;
  name: string;
  side: 'left' | 'right';
  lost: boolean;
  burst: boolean;
  shown: boolean;
}) {
  return (
    <div
      ref={ref}
      data-testid={`game-end-avatar-${side}`}
      data-lost={lost}
      data-shown={shown}
      className="relative size-16 opacity-0 transition-[opacity,filter] duration-300 data-[lost=true]:brightness-50 data-[shown=true]:opacity-100"
    >
      {discordUrl ? (
        <RoundAvatar src={discordUrl} alt={name} className={cn('block size-full', GLASS_RING)} />
      ) : (
        <Avatar
          avatarId={avatarId}
          alt={name}
          className={cn('block size-full', side === 'left' && '-scale-x-100')}
        />
      )}
      {burst && (
        <span aria-hidden className="pixel-burst pointer-events-none absolute inset-0">
          {Array.from({ length: 10 }, (_, i) => (
            <i key={i} />
          ))}
        </span>
      )}
    </div>
  );
}
