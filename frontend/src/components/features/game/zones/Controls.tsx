import { anySuspended, memoryOf } from '@drasil/shared';
import { cn } from '@/lib/utils';
import { useGameStore } from '../../../../state/gameStore';
import { useId, useState } from 'react';
import { GlassButton } from '../../../atoms/GlassButton';
import { GlassDialog } from '../../../atoms/GlassDialog';
import { useGameRelay, useGameSession } from '../useGameRelay';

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
 *
 * The bar keeps a left padding of up to the difference between the board's left and right columns
 * beside the battle area (`--mem-shift-max`, game.css), so it is centred on the battle area; the
 * padding only takes room the hexagons do not need at full size, down to 0 (human 2027-01-01;
 * before: card height − card width from 1600 px wide, none below).
 *
 * Not in compact landscape: the board shows `CompactMemoryBar` there.
 */
export function MemoryBar() {
  const memory = useGameStore((s) => memoryOf(s.game, s.seat));
  const seat = useGameStore((s) => s.seat);
  // Spectators (ADR-081) read the gauge; it takes no clicks.
  const spectator = useGameSession((s) => s.spectator);
  const { sendAction } = useGameRelay();
  return (
    <div className="@container flex h-10 min-w-0 items-center overflow-x-auto overflow-y-hidden [scrollbar-width:none] order-1 flex-1 self-stretch pl-[clamp(0px,calc(100%-var(--mem-full)),var(--mem-shift-max))]">
      <div
        role="group"
        aria-label="Memory"
        data-memory-axis
        className="mx-auto flex shrink-0 flex-nowrap items-center justify-center gap-px [--mem-w:max(14px,min(calc(var(--mem-h)*1.155),calc((100cqw-20px)/21)))] [--mem-f:calc(min(calc(var(--mem-h)*0.74),calc(var(--mem-w)*0.8))-2px)]"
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
                disabled={spectator}
                onClick={() => sendAction({ type: 'setMemory', seat, value: v })}
                className={[
                  HEX,
                  'relative isolate flex h-(--mem-h) w-(--mem-w) cursor-pointer disabled:cursor-default items-center justify-center bg-(--mem-b) p-0 font-alarm text-(length:--mem-f) leading-none font-bold text-(--mem-c) outline-none select-none',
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

/** The phase button's box outside compact; UNSUSPEND ALL, PASS TURN and their placeholder share it exactly. */
const PHASE_BOX =
  'flex h-11 w-full min-w-0 shrink-0 flex-col items-center justify-center rounded-[9px] border-2 px-0.5 font-awsum [container-type:inline-size] md:h-10 leading-none text-[ghostwhite] [text-shadow:0_0_3px_black]';

/**
 * Legacy PhaseIndicator: shows BOOTING until the game runs, then the phase. Click on my turn →
 * next phase; in MAIN it passes the turn and is blocked while my memory is ≥ 0. Only the phase
 * name (human 2026-10-25: no "your turn" line; the border colour tells whose turn it is). Outside
 * compact it fills the width of the opponent's breeding column, below it on the middle line's side
 * (human 2026-11-06, divergence #96; before: on top of the own one). Compact landscape: a
 * vertical button (text top to bottom) at the right edge of the tilted table, lying in its plane
 * (`Board`'s phase column).
 */
export function PhaseIndicator() {
  const phase = useGameStore((s) => s.phase);
  const started = useGameStore((s) => s.bootStage === 3);
  const myTurn = useGameStore((s) => s.turn === s.seat);
  const seat = useGameStore((s) => s.seat);
  const passBlocked = useGameStore((s) => s.phase === 'MAIN' && memoryOf(s.game, s.seat) >= 0);
  // Spectators (ADR-081): shows whose turn it is (the bottom seat's in blue), takes no clicks.
  const spectator = useGameSession((s) => s.spectator);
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
      disabled={!started || spectator}
      onClick={() => {
        if (!myTurn || passBlocked || spectator) return;
        sendAction({ type: 'nextPhase', seat });
      }}
      className={[
        PHASE_BOX,
        'bg-black/60 transition-[filter,box-shadow] duration-150 compact:h-auto compact:min-h-32 compact:w-[28px] compact:min-w-0 compact:rounded-md compact:px-0 compact:py-2',
        'data-[state=booting]:border-[rgba(241,255,41,0.63)] data-[state=booting]:shadow-[inset_0_0_12px_2px_rgb(252,241,49)]',
        'data-[state=mine]:cursor-pointer data-[state=mine]:border-[rgba(29,159,221,0.4)] data-[state=mine]:shadow-[inset_1px_2px_10px_1px_rgb(29,159,221)] data-[state=mine]:hover:brightness-125',
        'data-[state=theirs]:border-[rgba(255,114,135,0.6)] data-[state=theirs]:shadow-[inset_0_0_12px_2px_rgba(243,58,96,0.7)]',
        'data-[blocked=true]:cursor-not-allowed',
      ].join(' ')}
    >
      {/* One label, no turn line (human 2026-10-25): the colour shows whose turn it is. Sized
          so the longest name (UNSUSPEND, 6.5 em) fits the column, the same size in every phase. */}
      <span className="text-[min(17px,calc(100cqw/6.6))] whitespace-nowrap compact:text-[14px] compact:[writing-mode:vertical-rl]">
        {started ? phase : 'BOOTING'}
      </span>
    </button>
  );
}

/**
 * What the slot above the phase button holds (on my turn, never for spectators):
 * - UNSUSPEND: UNSUSPEND ALL behind the legacy `areCardsSuspended()` gate (any own battle /
 *   breeding stack suspended, `anySuspended`, sick ones included like the legacy button;
 *   unsuspendAll then leaves those and the phase moves on), else nothing;
 * - every other phase, once the game runs: PASS TURN (human 2026-11-12, divergence #126).
 * Online it follows the relayed state, so it only shows on the client of the seat whose turn it is.
 */
function useTurnSlot() {
  const spectator = useGameSession((s) => s.spectator);
  const mode = useGameStore((s): 'unsuspend' | 'pass' | null => {
    if (s.turn !== s.seat) return null;
    if (s.phase === 'UNSUSPEND') return anySuspended(s.game.players[s.seat]) ? 'unsuspend' : null;
    return s.bootStage === 3 ? 'pass' : null;
  });
  const seat = useGameStore((s) => s.seat);
  // Memory not used up yet (not on the opponent's side): PASS TURN asks first (human 2026-11-12).
  const memoryLeft = useGameStore((s) => memoryOf(s.game, s.seat) >= 0);
  const [confirming, setConfirming] = useState(false);
  const { sendAction } = useGameRelay();
  const pass = () => sendAction({ type: 'passTurn', seat });
  return {
    mode: spectator ? null : mode,
    unsuspendAll: () => sendAction({ type: 'unsuspendAll', seat }),
    passTurn: () => (memoryLeft ? setConfirming(true) : pass()),
    confirm: {
      open: confirming,
      onCancel: () => setConfirming(false),
      onConfirm: () => {
        setConfirming(false);
        pass();
      },
    },
  };
}

/**
 * PASS TURN with memory left (≥ 0 from my side, human 2026-11-12): a confirmation first; passing
 * then gives the opponent 3 memory (`passTurn`, #126). Unmounts with the button (turn over).
 */
function PassTurnConfirm({
  open,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const titleId = useId();
  return (
    <GlassDialog
      open={open}
      onClose={onCancel}
      labelledBy={titleId}
      header={
        <h2 id={titleId} className="pl-2 text-base font-semibold">
          Pass turn?
        </h2>
      }
    >
      <div data-testid="pass-turn-dialog" className="flex flex-col gap-4 p-2">
        <p className="text-sm text-white/85">
          You didn&apos;t use all your memory. Do you really want to pass turn?
        </p>
        <div className="flex justify-end gap-2">
          <GlassButton blur={false} size="sm" onClick={onCancel}>
            Cancel
          </GlassButton>
          <GlassButton
            blur={false}
            size="sm"
            data-testid="pass-turn-confirm"
            className="text-[goldenrod]"
            onClick={onConfirm}
          >
            Pass turn
          </GlassButton>
        </div>
      </div>
    </GlassDialog>
  );
}

/** PASS TURN's label: one line (human 2026-11-12). Compact has its own button (`CompactPassButton`). */
function PassTurnLabel({ className }: { className: string }) {
  return (
    <span data-testid="pass-turn-label" className={cn('whitespace-nowrap', className)}>
      PASS TURN
    </span>
  );
}

/**
 * UNSUSPEND ALL outside compact (human 2026-11-06, divergence #96): on top of the own breeding
 * column, where the phase button was — its box exactly (height, width, radius, border, font), in a
 * mint tone (`--unsuspend-*`, tokens.css). In every other phase on my turn the same box holds PASS
 * TURN in a dim grey-blue (`--pass-turn-*`, #126; goldenrod until human 2027-01-01). Otherwise an
 * invisible placeholder of the same box keeps the column's layout from shifting.
 */
export function UnsuspendAllSlot() {
  const { mode, unsuspendAll, passTurn, confirm } = useTurnSlot();
  if (mode === 'pass')
    return (
      <>
        <button
          type="button"
          data-testid="pass-turn"
          aria-label="Pass turn"
          onClick={passTurn}
          className={cn(
            PHASE_BOX,
            'cursor-pointer border-(--pass-turn-border) bg-black/60 bg-(image:--pass-turn-tint) shadow-(--pass-turn-glow) transition-[filter] duration-150 hover:brightness-125',
          )}
        >
          {/* One line, sized like the phase label (fits "UNSUSPEND"), at most 17 px. */}
          <PassTurnLabel className="text-[min(17px,calc(100cqw/6.6))]" />
        </button>
        <PassTurnConfirm {...confirm} />
      </>
    );
  if (mode !== 'unsuspend')
    return (
      <div
        aria-hidden="true"
        data-testid="unsuspend-all-slot"
        className={cn(PHASE_BOX, 'invisible border-transparent')}
      />
    );
  return (
    <button
      type="button"
      data-testid="unsuspend-all"
      onClick={unsuspendAll}
      className={cn(
        PHASE_BOX,
        'cursor-pointer border-(--unsuspend-border) bg-black/60 bg-(image:--unsuspend-tint) shadow-(--unsuspend-glow) transition-[filter] duration-150 hover:brightness-125',
      )}
    >
      {/* Sized so "UNSUSPEND ALL" fits the column, at most the phase label's 17 px. */}
      <span className="text-[min(17px,calc(100cqw/9.4))] whitespace-nowrap">UNSUSPEND ALL</span>
    </button>
  );
}

/**
 * Compact landscape only: the legacy UnsuspendAllButton, vertical, anchored right of the phase
 * button on the table plane (human 2026-11-15, #136; before: above it), both centred on the same
 * line, 0.5 px apart since the side column lost half a card (#139; first 4 px; absolute, so the
 * phase button never moves). Unchanged by #96. PASS TURN stood in the same place (#126) until it
 * became a small round button beside the phase button's lower half (`CompactPassButton`, human
 * 2027-01-01).
 */
export function UnsuspendAllButton() {
  const { mode, unsuspendAll } = useTurnSlot();
  if (mode !== 'unsuspend') return null;
  return (
    <GlassButton
      data-testid="unsuspend-all"
      blur={false}
      size="sm"
      className="font-sakana leading-tight compact:absolute compact:top-1/2 compact:left-[28.5px] compact:h-auto compact:min-h-0 compact:w-[28px] compact:-translate-y-1/2 compact:px-0 compact:py-2 compact:text-[12px] compact:whitespace-nowrap compact:[writing-mode:vertical-rl]"
      onClick={unsuspendAll}
    >
      UNSUSPEND ALL
    </GlassButton>
  );
}

/**
 * Compact landscape only: PASS TURN as a small round button on the table plane, right of the
 * phase button in its lower half (towards the player), absolute like UNSUSPEND ALL, so the phase
 * button never moves (human 2027-01-01: "a regular circular round button aligned absolute and also
 * skewed with the rest right from the phase button but on the lower half towards the player … normal
 * horizontal label … 8px … about 32 px wide"; "and not yellow font"). 32 px, the label "PASS" in one
 * horizontal 8 px line, white; the edge and glow a dim grey-blue like the breeding pane
 * (`--pass-round-*`). Before: a vertical goldenrod button in UNSUSPEND ALL's place (#126 / #136),
 * then for a day a pull tab below the chat tab. Shown like before: on my turn outside the
 * unsuspend prompt, once the game runs; with memory left it asks first.
 */
export function CompactPassButton() {
  const { mode, passTurn, confirm } = useTurnSlot();
  if (mode !== 'pass') return null;
  return (
    <>
      <button
        type="button"
        data-testid="pass-turn"
        aria-label="Pass turn"
        onClick={passTurn}
        className="absolute top-3/4 left-[30px] flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-(--pass-round-border) bg-black/60 p-0 font-awsum text-[8px] leading-none text-[ghostwhite] shadow-(--pass-round-glow) transition-[filter] duration-150 [text-shadow:0_0_3px_black] hover:brightness-125"
      >
        <span data-testid="pass-turn-label" className="whitespace-nowrap">
          PASS
        </span>
      </button>
      <PassTurnConfirm {...confirm} />
    </>
  );
}
