import {
  STARTER_DECKS,
  colorStripeFromCounts,
  deckStatistics,
  expandDeck,
  statisticsColors,
  type CardIndex,
  type DeckStatistics,
  type Seat,
  type StarterDeck,
  type StarterDeckId,
} from '@drasil/shared';
import { faDice, faLock } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { cn } from '@/lib/utils';
import { useCards } from '../../../../data/useCards';
import { GlassButton } from '../../../atoms/GlassButton';
import { DECK_PANEL_FRAME, DeckPanel } from '../../decks/DeckPanel';
import { FILLED } from '../end/RematchButton';
import { useGameRelay, useGameSession } from '../useGameRelay';

interface PanelDeck {
  deck: StarterDeck;
  main: string[];
  egg: string[];
  statistics: DeckStatistics;
  /** Lower-case primary card colour (most copies; stripe tie order), for the glow. */
  color: string | null;
}

// Per card index (one per fetched card list): the starter decks as the deck panel shows them,
// computed once, like the server's starter DTOs (`getStarterDtos`).
const panelDecks = new WeakMap<CardIndex, Map<StarterDeckId, PanelDeck>>();

function panelDeck(index: CardIndex, id: StarterDeckId): PanelDeck | null {
  let byId = panelDecks.get(index);
  if (!byId) {
    byId = new Map();
    panelDecks.set(index, byId);
  }
  const cached = byId.get(id);
  if (cached) return cached;
  const deck = STARTER_DECKS.find((d) => d.id === id);
  if (!deck) return null;
  const main = expandDeck(deck.main);
  const egg = expandDeck(deck.egg);
  const statistics = deckStatistics(main, egg, index);
  const primary = colorStripeFromCounts(statisticsColors(statistics))[0]?.color ?? null;
  const entry = { deck, main, egg, statistics, color: primary?.toLowerCase() ?? null };
  byId.set(id, entry);
  return entry;
}

/** Same look as the chat's sender labels (`ChatList`): bold, upper case, seat colour. */
const TAG = 'rounded-full bg-black/45 px-2 py-0.5 text-[10px] leading-none font-bold uppercase';
const TAG_OWN = `${TAG} text-sky-300`;
const TAG_OPP = `${TAG} text-pink-300`;

/**
 * Starter Quick Play (human 2026-11-07, ADR-066): before rock-paper-scissors each seat logs in one
 * of the room's two matchup decks (the deck stat cards, left / right as the room orders them).
 * The own choice is lit with a pastel glow of the deck's primary colour, the other card ~15 %
 * darker; the opponent's live choice carries an "OPP" tag. "Ready" locks the own choice,
 * "Reroll" votes (x/2) for another matchup, once per stage. A live forced assignment (both chose
 * the same deck) stays here for `DECK_PICK_HOLD_MS` with the buttons disabled. Spectators see
 * both choices with the seat names, no buttons. No status text (human 2026-11-07): the cards, the
 * tags and the buttons carry the state. Hover / press / focus styles (`deckPick.css`) only on an
 * enabled card; CSS transitions only.
 */
export function DeckPickStage() {
  const pick = useGameSession((s) => s.deckPick);
  const spectator = useGameSession((s) => s.spectator);
  const bottomSeat = useGameSession((s) => s.bottomSeat);
  const bottomName = useGameSession((s) => s.bottomName);
  const topName = useGameSession((s) => s.topName);
  const { data: index } = useCards();
  const { deckPick } = useGameRelay();

  if (!pick) {
    return (
      <p role="status" className="m-auto text-sm text-neutral-200">
        Joining the game…
      </p>
    );
  }

  const resolved = pick.resolved;
  // Shown choices: the room's assignment once resolved (the forced hold), the live ones before.
  const choiceOf = (seat: Seat) => (resolved ? resolved.decks[seat] : pick.chosen[seat]);
  const own = spectator ? null : choiceOf(bottomSeat);
  const ownReady = !spectator && pick.ready[bottomSeat];
  const votes = Number(pick.reroll[0]) + Number(pick.reroll[1]);

  return (
    <section
      data-testid="deck-pick-stage"
      aria-label="Deck choice"
      data-resolved={resolved !== null}
      data-forced={resolved?.forced ?? false}
      className="m-auto flex w-full flex-col items-center gap-3 py-2 compact:gap-1.5 compact:py-0"
    >
      <h2 className="text-center font-pixel text-2xl text-neutral-50 [text-shadow:0_1px_6px_rgb(0_0_0/0.8)] sm:text-3xl compact:text-xl">
        Choose your deck
      </h2>
      {/* 48 px between the cards and the buttons (human 2026-11-07): this margin + the gap. */}
      <div
        data-testid="deck-pick-cards"
        className="mb-9 flex flex-col items-center gap-2 min-[640px]:flex-row min-[640px]:gap-4 compact:mb-[42px] compact:flex-row compact:gap-2"
      >
        {pick.matchup.map((id, slot) => {
          const holders = ([0, 1] as const).filter((seat) => choiceOf(seat) === id);
          const tags = holders.map((seat) => ({
            seat,
            label: spectator
              ? ((seat === bottomSeat ? bottomName : topName) ?? `Player ${seat + 1}`)
              : 'Opp',
            own: seat === bottomSeat,
            ready: pick.ready[seat],
          }));
          return (
            <DeckChoice
              key={`${slot}-${id}`}
              slot={slot}
              entry={index ? panelDeck(index, id) : null}
              id={id}
              // Players see their own choice as the glow; spectators the names only.
              tags={spectator ? tags : tags.filter((t) => !t.own)}
              mine={own === id}
              dim={!spectator && own !== id}
              disabled={spectator || ownReady || resolved !== null}
              spectator={spectator}
              onChoose={() => deckPick({ kind: 'choose', deckId: id })}
              vs={slot === 0}
            />
          );
        })}
      </div>
      {!spectator && (
        <div data-testid="deck-pick-buttons" className="flex items-center gap-12">
          <GlassButton
            blur={false}
            size="sm"
            data-testid="deck-pick-ready"
            aria-pressed={ownReady}
            disabled={own === null || ownReady || resolved !== null}
            icon={<FontAwesomeIcon icon={faLock} />}
            onClick={() => deckPick({ kind: 'ready' })}
            className={FILLED.green}
          >
            {ownReady ? 'Locked' : 'Ready'}
          </GlassButton>
          <GlassButton
            blur={false}
            size="sm"
            data-testid="deck-pick-reroll"
            aria-label={pick.rerolled ? 'Rerolled' : `Reroll (${votes}/2)`}
            aria-pressed={pick.rerolled ? undefined : pick.reroll[bottomSeat]}
            disabled={pick.rerolled || resolved !== null}
            icon={<FontAwesomeIcon icon={faDice} />}
            onClick={() => deckPick({ kind: 'reroll' })}
            className={cn(
              FILLED.yellow,
              pick.reroll[bottomSeat] && 'shadow-[inset_0_0_10px_rgb(255_255_255/0.45)]',
            )}
          >
            {pick.rerolled ? (
              'Rerolled'
            ) : (
              <span>
                Reroll<span className="ml-1 tabular-nums">({votes}/2)</span>
              </span>
            )}
          </GlassButton>
        </div>
      )}
    </section>
  );
}

function DeckChoice({
  slot,
  id,
  entry,
  tags,
  mine,
  dim,
  disabled,
  spectator,
  onChoose,
  vs,
}: {
  slot: number;
  id: StarterDeckId;
  entry: PanelDeck | null;
  tags: { seat: Seat; label: string; own: boolean; ready: boolean }[];
  mine: boolean;
  dim: boolean;
  disabled: boolean;
  spectator: boolean;
  onChoose: () => void;
  /** Draw the "VS" after this card (between the two). */
  vs: boolean;
}) {
  const name = entry?.deck.name ?? id;
  return (
    <>
      <div className="flex flex-col items-center gap-1">
        <div data-testid={`deck-pick-tags-${slot}`} className="flex h-5 items-center gap-1">
          {tags.map((t) => (
            <span
              key={t.seat}
              data-testid={spectator ? `deck-pick-name-${t.seat}` : 'deck-pick-opp'}
              className={cn('flex items-center gap-1', t.own ? TAG_OWN : TAG_OPP)}
            >
              {t.label}
              {t.ready && (
                <FontAwesomeIcon icon={faLock} aria-label="ready" className="text-[9px]" />
              )}
            </span>
          ))}
        </div>
        <div
          data-testid={`deck-pick-card-${slot}`}
          data-deck-id={id}
          data-chosen={mine}
          data-dim={dim}
          data-deck-color={entry?.color ?? undefined}
          data-interactive={!disabled}
          className={cn(
            'deck-choice relative w-[286px] max-w-full rounded-[12px] brightness-100',
            'data-[dim=true]:brightness-[0.85]',
            'data-[chosen=true]:shadow-[0_0_18px_3px_var(--deck-glow,var(--glass-glow))]',
          )}
        >
          {entry ? (
            <DeckPanel
              name={entry.deck.name}
              main={entry.main}
              egg={entry.egg}
              coverCardNumber={entry.deck.coverCardNumber}
              mainSleeveId={entry.deck.mainSleeveId}
              eggSleeveId={entry.deck.eggSleeveId}
              statistics={entry.statistics}
            />
          ) : (
            <div className={cn('box-content h-[180px] w-[280px] p-[3px]', DECK_PANEL_FRAME)} />
          )}
          {/* The whole card is the button (over the panel: a button may not hold an article). */}
          <button
            type="button"
            data-testid={`deck-pick-choose-${slot}`}
            aria-label={`Choose ${name}`}
            aria-pressed={spectator ? undefined : mine}
            disabled={disabled}
            onClick={onChoose}
            className="absolute inset-0 z-[5] cursor-pointer rounded-[12px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 disabled:cursor-default"
          />
        </div>
      </div>
      {vs && (
        <span
          data-testid="deck-pick-vs"
          aria-hidden
          className="deck-pick-vs font-pixel text-3xl leading-none compact:text-2xl"
        >
          VS
        </span>
      )}
    </>
  );
}
