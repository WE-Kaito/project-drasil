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

/**
 * Legacy MemoryBar: 21 round buttons 10 … 1, 0, 1 … 10 (the right half is the opponent's side,
 * i.e. negative values). Values between 0 and the current memory light up in the side's colour
 * (blue mine, pink the opponent's, violet 0); the current value is `aria-pressed`.
 *
 * Styles per legacy (Emotion → Tailwind): per state the colours go into `--mem-*` variables,
 * the shared rules read them. Sizes: the legacy bar was 3.75 % / 5.25 % of its width per button
 * and digits `cardWidth / 2.675` (× 1.3 big); here the diameter `--mem-d` follows the card size
 * (0.26 × card width, so the big buttons and their glow fit the 40 px control row) and shrinks with the bar's
 * container width on phones (floor 14 px); the bar scrolls horizontally if even that is too wide.
 */
export function MemoryBar() {
  const memory = useGameStore((s) => memoryOf(s.game, s.seat));
  const seat = useGameStore((s) => s.seat);
  const { sendAction } = useGameRelay();
  return (
    <div className="@container flex min-w-0 items-center overflow-x-auto overflow-y-hidden [scrollbar-width:none] max-md:order-last max-md:basis-full max-md:py-1 md:flex-1 md:self-stretch">
      <div
        role="group"
        aria-label="Memory"
        className="mx-auto flex w-full max-w-[calc(var(--mem-d)*26.67)] shrink-0 flex-nowrap items-center justify-between gap-px [--mem-d:max(14px,min(calc(var(--card-w)*0.26),calc((100cqw-24px)/22.2)))] [--mem-f:calc(var(--mem-d)*0.8)]"
      >
        {MEMORY_VALUES.map((v) => {
          const side = v > 0 ? 'mine' : v === 0 ? 'zero' : 'theirs';
          const lit = v > 0 ? v <= memory : v === 0 ? memory === 0 : v >= memory;
          const big = v === 0 || Math.abs(v) === 10;
          return (
            <button
              key={v}
              type="button"
              aria-label={`Memory ${v}`}
              aria-pressed={v === memory}
              data-side={side}
              data-lit={lit}
              data-big={big}
              onClick={() => sendAction({ type: 'setMemory', seat, value: v })}
              className={[
                'flex size-(--mem-d) shrink-0 cursor-pointer items-center justify-center rounded-full border border-(--mem-b) bg-black/65 p-0 font-alarm text-(length:--mem-f) leading-none font-bold text-(--mem-c) transition-all duration-200 select-none aria-pressed:bg-black/75',
                'data-[big=true]:size-[calc(var(--mem-d)*1.4)] data-[big=true]:text-[length:calc(var(--mem-f)*1.3)]',
                'shadow-[inset_1px_2px_5px_1px_var(--mem-bs)] [filter:drop-shadow(0_0_2px_var(--mem-ds))]',
                'hover:shadow-[inset_0_0_7px_3px_var(--mem-bs)] hover:[filter:brightness(1.2)_contrast(1.2)_drop-shadow(0_0_2px_var(--mem-ds))] data-[lit=true]:border-2 data-[lit=true]:hover:border',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300',
                '[--mem-c:rgb(189,189,189)] data-[side=mine]:[text-shadow:0_0_1px_#0c0c0c]',
                'data-[side=mine]:[--mem-b:rgba(29,159,221,0.4)] data-[side=mine]:[--mem-ds:rgba(29,159,221,0.15)] data-[side=mine]:[--mem-bs:rgba(29,159,221,0.5)]',
                'data-[lit=true]:data-[side=mine]:[--mem-c:rgb(0,160,255)] data-[lit=true]:data-[side=mine]:[--mem-b:rgba(29,159,221,0.9)] data-[lit=true]:data-[side=mine]:[--mem-ds:rgba(29,159,221,0.6)] data-[lit=true]:data-[side=mine]:[--mem-bs:rgba(29,159,221,1)]',
                'data-[side=zero]:[--mem-b:rgba(191,159,255,0.3)] data-[side=zero]:[--mem-ds:rgba(95,54,138,0.6)] data-[side=zero]:[--mem-bs:rgba(255,255,255,0.25)]',
                'data-[lit=true]:data-[side=zero]:[--mem-c:rgb(161,74,255)] data-[lit=true]:data-[side=zero]:[--mem-b:rgba(191,159,255,0.8)] data-[lit=true]:data-[side=zero]:[--mem-bs:rgba(255,255,255,0.6)]',
                'data-[side=theirs]:[--mem-b:rgba(255,81,118,0.3)] data-[side=theirs]:[--mem-ds:rgba(255,81,118,0.15)] data-[side=theirs]:[--mem-bs:rgba(255,81,118,0.4)]',
                'data-[lit=true]:data-[side=theirs]:[--mem-c:rgb(255,94,112)] data-[lit=true]:data-[side=theirs]:[--mem-b:rgba(255,81,118,0.8)] data-[lit=true]:data-[side=theirs]:[--mem-ds:rgba(255,81,118,0.6)] data-[lit=true]:data-[side=theirs]:[--mem-bs:rgba(255,81,118,0.8)]',
              ].join(' ')}
            >
              <span className={digitClass(v)}>{Math.abs(v)}</span>
            </button>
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
