import { resolveGameCard, type Card } from '@drasil/shared';
import { useGameStore } from '../../../../state/gameStore';
import { cn } from '@/lib/utils';
import { CardColorFill } from '../../cards/CardColorFill';
import { CARD_COLORS, colorKey, textOnColors } from '../../cards/cardColors';

const DARK_DISC =
  'bg-[linear-gradient(160deg,#46546b_0%,#2a3445_55%,#1b2330_100%)] text-[ghostwhite]';

/** A disc in a card's colours (`colorKey`) under a light sheen; over the disc's own border. */
function ColorDisc({ colors }: { colors: string }) {
  return (
    <>
      <CardColorFill colors={colors} className="-inset-px rounded-full" />
      <span className="absolute -inset-px rounded-full border border-white/25 bg-[linear-gradient(160deg,rgba(255,255,255,0.25)_0%,transparent_55%,rgba(0,0,0,0.25)_100%)]" />
    </>
  );
}

/**
 * Colours of the use cost disc (`colorKey`), empty for the dark one: an Option's own colours; a
 * dual "Digimon/Option" card's option colour requirement (human 2026-12-25), read like the custom
 * card frames do (its colour words), else the card's colours.
 */
function costDiscColors(card: Card | undefined): string {
  if (!card?.cardType.includes('Option')) return '';
  if (card.cardType === 'Option') return colorKey(card.color);
  const named = (card.optionCardColorRequirement ?? '')
    .split(/[^A-Za-z]+/)
    .map((w) => Object.keys(CARD_COLORS).find((c) => c.toLowerCase() === w.toLowerCase()))
    .filter((c): c is string => !!c);
  return colorKey(named.length > 0 ? [...new Set(named)] : card.color);
}

/**
 * A Digimon's digivolve conditions as one primitive for the store selector: "level|cost|colours"
 * per ball, joined with ";". Conditions with the same level and cost share a ball, their colours
 * side by side (the usual case: one level and cost from several colours).
 */
function evoKey(card: Card | undefined): string {
  if (!card?.cardType.includes('Digimon')) return '';
  const groups = new Map<string, string[]>();
  for (const c of card.digivolveConditions) {
    const key = `${c.level ?? ''}|${c.cost}`;
    const colors = groups.get(key) ?? [];
    if (!colors.includes(c.color)) colors.push(c.color);
    groups.set(key, colors);
  }
  return [...groups].map(([key, colors]) => `${key}|${colorKey(colors)}`).join(';');
}

/**
 * Play / use cost of an own hand card in a circle in its top-left corner (human 2026-12-25): the
 * catalog card's `playCost` (a Digimon's or Tamer's play cost, an Option's use cost) at 16 px on a
 * dark blue-grey disc with a light gradient. An Option's disc has the card's colours instead,
 * under a light sheen (every viewport), a dual "Digimon/Option" card's the colours of its option
 * colour requirement (`costDiscColors`; before: dual cards kept the dark disc). Under it,
 * a Digimon's digivolve conditions (human 2026-12-25): a smaller ball each in the condition's
 * colours, a small "Lv.n" (7 px; human 2026-12-25, first 6 px) over the digivolve cost. Nothing for cards with neither (Digi-Eggs,
 * unknown ids). The left corner is the part of a hand card that stays visible when the hand
 * overlaps (a card slides under its right neighbour). Rendered inside the card's box, so it moves
 * and turns with the card (the compact hand's rise, drag ghost opacity); the selectors return
 * primitives, so a hand card re-renders only when its costs or colours change. Pure presentation:
 * no pointer events.
 */
export function HandCost({ cardId }: { cardId: string }) {
  const cost = useGameStore((s) =>
    s.ctx ? (resolveGameCard(s.ctx, cardId)?.playCost ?? null) : null,
  );
  /** Colours of the disc; empty: the dark one. */
  const colors = useGameStore((s) => (s.ctx ? costDiscColors(resolveGameCard(s.ctx, cardId)) : ''));
  const evos = useGameStore((s) => (s.ctx ? evoKey(resolveGameCard(s.ctx, cardId)) : ''));
  if (cost === null && !evos) return null;
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute top-[2px] left-[2px] z-10 flex flex-col items-center leading-none tabular-nums select-none"
    >
      {cost !== null && (
        <span
          data-testid="hand-cost"
          className={cn(
            'relative flex size-[24px] items-center justify-center rounded-full border border-white/25 text-[16px] leading-none font-bold shadow-[0_1px_3px_rgba(0,0,0,0.6)]',
            colors ? textOnColors(colors) : DARK_DISC,
          )}
        >
          {colors && <ColorDisc colors={colors} />}
          <span className="relative">{cost}</span>
        </span>
      )}
      {evos.split(';').map((evo) => {
        if (!evo) return null;
        const [level, evoCost, evoColors] = evo.split('|') as [string, string, string];
        return (
          <span
            key={evo}
            data-testid="hand-evo"
            data-level={level}
            className={cn(
              'relative flex size-[20px] flex-col items-center justify-center rounded-full border border-white/25 font-bold shadow-[0_1px_3px_rgba(0,0,0,0.6)]',
              evoColors ? textOnColors(evoColors) : DARK_DISC,
            )}
          >
            {evoColors && <ColorDisc colors={evoColors} />}
            {level && <span className="relative text-[7px] leading-[7px]">Lv.{level}</span>}
            <span className="relative text-[11px] leading-[10px]">{evoCost}</span>
          </span>
        );
      })}
    </span>
  );
}
