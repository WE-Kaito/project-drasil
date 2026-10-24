import { anySuspended, memoryOf } from '@drasil/shared';
import { faPlus, faScroll, faShuffle } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useGameStore } from '../../../../state/gameStore';
import { GlassButton } from '../../../atoms/GlassButton';
import { boardUi } from '../boardUiStore';
import { useGameRelay } from '../useGameRelay';

const MEMORY_VALUES = Array.from({ length: 21 }, (_, i) => 10 - i);

/** Legacy span nudges of the "alarm clock" digits (translate + skew per glyph). */
function digitClass(v: number): string {
  if (v === 0) return '[transform:translate(8%,3%)_skewX(8.5deg)]';
  if (Math.abs(v) === 10) return '[transform:translate(-12%,3.25%)_skewX(8.5deg)]';
  if (Math.abs(v) === 1) return '[transform:translate(-23%,3.75%)_skewX(8.5deg)]';
  return '[transform:translate(5%,5%)_skewX(7.8deg)]';
}

/** Hexagon with its points left and right, so the row reads as a chain (human 2026-10-24). */
const HEX = '[clip-path:polygon(25%_0,75%_0,100%_50%,75%_100%,25%_100%,0_50%)]';

/**
 * Legacy MemoryBar: 21 buttons 10 … 1, 0, 1 … 10 (the right half is the opponent's side, i.e.
 * negative values). Values between 0 and the current memory light up in the side's colour (blue
 * mine, pink the opponent's, violet 0); the current value is `aria-pressed`.
 *
 * Legacy colours, borders, glows and hover per state (Emotion → Tailwind, `--mem-*` variables on
 * the wrapper, inherited by the button). Shape (human 2026-10-24): uniform hexagons, 1 px apart,
 * as tall as the 40 px control row minus 2 px, no big / small buttons; all digits one size, scaled
 * to the button, 2 px below the size that would fill it (human). `clip-path` cuts borders, box shadows and the focus outline, so:
 * - border: the clipped button is filled with the border colour; a clipped `::before`, inset by
 *   the border width, carries the dark face and the inset glow (radial gradient towards the edge);
 * - outer glow, hover brightness / contrast and the focus ring: `filter: drop-shadow` on the
 *   unclipped wrapper `span` (a filter on the clipped element would be clipped with it).
 * Widths compress with the bar's container width (floor 14 px), so 390 px still is one row.
 */
export function MemoryBar() {
  const memory = useGameStore((s) => memoryOf(s.game, s.seat));
  const seat = useGameStore((s) => s.seat);
  const { sendAction } = useGameRelay();
  return (
    <div className="@container flex h-10 min-w-0 items-center overflow-x-auto overflow-y-hidden [scrollbar-width:none] max-md:order-last max-md:basis-full md:flex-1 md:self-stretch">
      <div
        role="group"
        aria-label="Memory"
        className="mx-auto flex shrink-0 flex-nowrap items-center justify-center gap-px [--mem-h:38px] [--mem-w:max(14px,min(calc(var(--mem-h)*1.155),calc((100cqw-20px)/21)))] [--mem-f:calc(min(calc(var(--mem-h)*0.74),calc(var(--mem-w)*0.8))-2px)]"
      >
        {MEMORY_VALUES.map((v) => {
          const side = v > 0 ? 'mine' : v === 0 ? 'zero' : 'theirs';
          const lit = v > 0 ? v <= memory : v === 0 ? memory === 0 : v >= memory;
          return (
            <span
              key={v}
              data-side={side}
              data-lit={lit}
              className={[
                'group/mem block shrink-0 transition-[filter] duration-200',
                '[--mem-bw:1px] data-[lit=true]:[--mem-bw:2px] data-[lit=true]:hover:[--mem-bw:1px]',
                '[filter:drop-shadow(0_0_2px_var(--mem-ds))] hover:[filter:brightness(1.2)_contrast(1.2)_drop-shadow(0_0_2px_var(--mem-ds))]',
                'has-focus-visible:[filter:drop-shadow(0_0_1px_white)_drop-shadow(0_0_3px_rgb(125,211,252))]',
                '[--mem-c:rgb(189,189,189)]',
                'data-[side=mine]:[--mem-b:rgba(29,159,221,0.4)] data-[side=mine]:[--mem-ds:rgba(29,159,221,0.15)] data-[side=mine]:[--mem-bs:rgba(29,159,221,0.5)]',
                'data-[lit=true]:data-[side=mine]:[--mem-c:rgb(0,160,255)] data-[lit=true]:data-[side=mine]:[--mem-b:rgba(29,159,221,0.9)] data-[lit=true]:data-[side=mine]:[--mem-ds:rgba(29,159,221,0.6)] data-[lit=true]:data-[side=mine]:[--mem-bs:rgba(29,159,221,1)]',
                'data-[side=zero]:[--mem-b:rgba(191,159,255,0.3)] data-[side=zero]:[--mem-ds:rgba(95,54,138,0.6)] data-[side=zero]:[--mem-bs:rgba(255,255,255,0.25)]',
                'data-[lit=true]:data-[side=zero]:[--mem-c:rgb(161,74,255)] data-[lit=true]:data-[side=zero]:[--mem-b:rgba(191,159,255,0.8)] data-[lit=true]:data-[side=zero]:[--mem-bs:rgba(255,255,255,0.6)]',
                'data-[side=theirs]:[--mem-b:rgba(255,81,118,0.3)] data-[side=theirs]:[--mem-ds:rgba(255,81,118,0.15)] data-[side=theirs]:[--mem-bs:rgba(255,81,118,0.4)]',
                'data-[lit=true]:data-[side=theirs]:[--mem-c:rgb(255,94,112)] data-[lit=true]:data-[side=theirs]:[--mem-b:rgba(255,81,118,0.8)] data-[lit=true]:data-[side=theirs]:[--mem-ds:rgba(255,81,118,0.6)] data-[lit=true]:data-[side=theirs]:[--mem-bs:rgba(255,81,118,0.8)]',
              ].join(' ')}
            >
              <button
                type="button"
                aria-label={`Memory ${v}`}
                aria-pressed={v === memory}
                data-side={side}
                data-lit={lit}
                onClick={() => sendAction({ type: 'setMemory', seat, value: v })}
                className={[
                  HEX,
                  'relative isolate flex h-(--mem-h) w-(--mem-w) cursor-pointer items-center justify-center bg-(--mem-b) p-0 font-alarm text-(length:--mem-f) leading-none font-bold text-(--mem-c) outline-none select-none',
                  "before:absolute before:inset-(--mem-bw) before:-z-10 before:content-[''] before:[clip-path:polygon(25%_0,75%_0,100%_50%,75%_100%,25%_100%,0_50%)]",
                  'before:bg-[radial-gradient(ellipse_at_40%_35%,rgba(0,0,0,0.65)_45%,var(--mem-bs)_135%)] aria-pressed:before:bg-[radial-gradient(ellipse_at_40%_35%,rgba(0,0,0,0.75)_45%,var(--mem-bs)_135%)]',
                  'group-hover/mem:before:bg-[radial-gradient(ellipse_at_50%_50%,rgba(0,0,0,0.65)_30%,var(--mem-bs)_110%)]',
                  'data-[side=mine]:[text-shadow:0_0_1px_#0c0c0c]',
                ].join(' ')}
              >
                <span className={digitClass(v)}>{Math.abs(v)}</span>
              </button>
            </span>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Legacy PhaseIndicator: shows BOOTING until the game runs, then the phase. Click on my turn →
 * next phase; in MAIN it passes the turn and is blocked while my memory is ≥ 0.
 */
export function PhaseIndicator() {
  const phase = useGameStore((s) => s.phase);
  const started = useGameStore((s) => s.bootStage === 3);
  const myTurn = useGameStore((s) => s.turn === s.seat);
  const seat = useGameStore((s) => s.seat);
  const passBlocked = useGameStore((s) => s.phase === 'MAIN' && memoryOf(s.game, s.seat) >= 0);
  const { sendAction } = useGameRelay();
  const state = !started ? 'booting' : myTurn ? 'mine' : 'theirs';
  return (
    <button
      type="button"
      data-testid="phase"
      data-state={state}
      data-blocked={myTurn && passBlocked}
      aria-label={
        started ? `Phase ${phase}, ${myTurn ? 'your turn' : "opponent's turn"}` : 'Booting'
      }
      title={myTurn && passBlocked ? 'Please set memory before passing turn.' : undefined}
      disabled={!started}
      onClick={() => {
        if (!myTurn || passBlocked) return;
        // TODO(sounds): playNextPhaseSfx / playPassTurnSfx
        sendAction({ type: 'nextPhase', seat });
      }}
      className={[
        'flex h-11 min-w-28 shrink-0 flex-col md:h-10 items-center justify-center rounded-[9px] border-2 bg-black/60 px-3 font-awsum leading-none text-[ghostwhite] [text-shadow:0_0_3px_black] transition-[filter,box-shadow] duration-150',
        'data-[state=booting]:border-[rgba(241,255,41,0.63)] data-[state=booting]:shadow-[inset_0_0_12px_2px_rgb(252,241,49)]',
        'data-[state=mine]:cursor-pointer data-[state=mine]:border-[rgba(29,159,221,0.4)] data-[state=mine]:shadow-[inset_1px_2px_10px_1px_rgb(29,159,221)] data-[state=mine]:hover:brightness-125',
        'data-[state=theirs]:border-[rgba(255,114,135,0.6)] data-[state=theirs]:shadow-[inset_0_0_12px_2px_rgba(243,58,96,0.7)]',
        'data-[blocked=true]:cursor-not-allowed',
      ].join(' ')}
    >
      <span className="text-[15px]">{started ? phase : 'BOOTING'}</span>
      {started && (
        <span className="mt-0.5 font-sans text-[10px] tracking-wide text-white/70">
          {myTurn ? 'YOUR TURN' : 'OPPONENT'}
        </span>
      )}
    </button>
  );
}

/** Legacy UnsuspendAllButton: only on my turn, in UNSUSPEND, while something is suspended. */
export function UnsuspendAllButton() {
  const visible = useGameStore(
    (s) => s.turn === s.seat && s.phase === 'UNSUSPEND' && anySuspended(s.game.players[s.seat]),
  );
  const seat = useGameStore((s) => s.seat);
  const { sendAction } = useGameRelay();
  if (!visible) return null;
  return (
    <GlassButton
      blur={false}
      size="sm"
      className="font-sakana leading-tight"
      onClick={() => {
        // TODO(sounds): playUnsuspendSfx
        sendAction({ type: 'unsuspendAll', seat });
      }}
    >
      UNSUSPEND ALL
    </GlassButton>
  );
}

/** Legacy TokenButton: opens the token dialog. */
export function TokenButton() {
  const started = useGameStore((s) => s.bootStage === 3);
  return (
    <GlassButton
      blur={false}
      size="sm"
      disabled={!started}
      icon={<FontAwesomeIcon icon={faPlus} />}
      onClick={() => boardUi.set({ tokenOpen: true })}
    >
      Token
    </GlassButton>
  );
}

/** Opens the log dialog (no log panel under the board: the board fills the viewport). */
export function LogButton() {
  return (
    <GlassButton
      blur={false}
      size="icon"
      aria-label="Log"
      className="size-9 max-sm:min-h-9 max-sm:min-w-9"
      onClick={() => boardUi.set({ logOpen: true })}
    >
      <FontAwesomeIcon icon={faScroll} />
    </GlassButton>
  );
}

/** Legacy Mulligan prompt (boot stage MULLIGAN): YES reshuffles and redeals, NO keeps the hand. */
export function MulliganPrompt() {
  const visible = useGameStore((s) => s.bootStage === 2);
  const { decideMulligan } = useGameRelay();
  if (!visible) return null;
  return (
    <div role="group" aria-label="Mulligan" className="flex items-center gap-2">
      <span className="text-sm font-semibold text-[rgb(250,219,77)] [text-shadow:2px_2px_1px_#131313]">
        MULLIGAN?
      </span>
      <button
        type="button"
        onClick={() => decideMulligan(true)}
        className="flex h-8 cursor-pointer items-center gap-1 rounded-[3px] border border-[rgba(75,75,75,0.6)] bg-[rgb(10,129,81)] px-3 text-sm hover:bg-[rgb(8,147,105)] active:bg-[rgb(1,180,85)]"
      >
        YES <FontAwesomeIcon icon={faShuffle} className="text-xs" />
      </button>
      <button
        type="button"
        onClick={() => decideMulligan(false)}
        className="h-8 cursor-pointer rounded-[3px] border border-[rgba(75,75,75,0.6)] bg-[#9f2747] px-3 text-sm hover:bg-[#ce345d] active:bg-[#d71649]"
      >
        NO
      </button>
    </div>
  );
}
