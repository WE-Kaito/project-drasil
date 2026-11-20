import { deckHasCustomCards, deckReadiness } from '@drasil/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { CardsUnavailable, loadCardIndex } from '../../../data/useCards';
import { useMyDecks } from '../../../data/useMyDecks';
import { useStarterDecks } from '../../../data/useStarterDecks';
import { GlassDropdown, type GlassDropdownOption } from '../../molecules/GlassDropdown';
import { customCardMark } from '../gameLobby/customCardMark';
import { PageBar } from '../shell/PageBar';
import { SoundControls } from '../sound/SoundControls';
import { boardUi } from './boardUiStore';
import { RematchButton } from './end/RematchButton';
import { useGameRelay, type SessionDeck } from './useGameRelay';

interface DeckOption {
  /** `mine:<id>` / `starter:<id>`. */
  value: string;
  deck: SessionDeck;
  /** Legacy ready chip: an incomplete deck cannot be played ("Must be full to play"). */
  playable: boolean;
}

function toOption(kind: 'mine' | 'starter', d: SessionDeck & { id: string }): DeckOption {
  return {
    value: `${kind}:${d.id}`,
    deck: {
      name: d.name,
      main: d.main,
      egg: d.egg,
      mainSleeveId: d.mainSleeveId,
      eggSleeveId: d.eggSleeveId,
    },
    playable: deckReadiness(d.main, d.egg) !== 'incomplete',
  };
}

/**
 * `/playground` page bar (human 2026-10-24, replaces the start screen): back + title at the left edge,
 * the deck dropdown in the centre (`GlassDropdown`: my decks first, then the starter decks;
 * default = the first playable own deck, else the first starter), "Restart" (the rematch button,
 * human 2026-11-15; before: "Rematch?", human 2026-11-07, ADR-063: replaces "New game"; no vote
 * in single player, one click restarts the selected deck with the rematch sound) at the right
 * edge. No "Surrender" here (human 2026-11-15).
 * Once both deck lists are known the default deck starts automatically; card data is loaded by a
 * deck choice (that automatic one, a pick, or "Restart"), never by the page before the lists.
 * Picking another deck restarts the game with it at once (silently).
 */
export function TestPageBar() {
  const myDecks = useMyDecks();
  const starters = useStarterDecks();
  const queryClient = useQueryClient();
  const { startGame } = useGameRelay();
  const [choice, setChoice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  /** Why the last start failed: missing card data, or anything else (logged to the console). */
  const [failed, setFailed] = useState<'cards' | 'start' | null>(null);
  const autoStarted = useRef(false);
  // A start still loading cards when the page is left must not start a game afterwards.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const mine = (myDecks.data ?? []).map((d) => toOption('mine', d));
  const starter = (starters.data ?? []).map((d) => toOption('starter', d));
  const all = [...mine, ...starter];
  const fallback = mine.find((o) => o.playable) ?? starter.find((o) => o.playable);
  const value = choice ?? fallback?.value ?? '';
  const decksPending = myDecks.isPending || starters.isPending;

  const start = async (next: string, rematch = false) => {
    const option = all.find((o) => o.value === next);
    if (!option?.playable) return;
    setLoading(true);
    setFailed(null);
    try {
      const index = await loadCardIndex(queryClient);
      if (!mounted.current) return;
      boardUi.reset();
      startGame(option.deck, index, { rematch });
    } catch (error) {
      console.error('[test] starting the game failed', error);
      setFailed(error instanceof CardsUnavailable ? 'cards' : 'start');
    } finally {
      setLoading(false);
    }
  };

  // The default deck is chosen and started as soon as both deck lists are known (once).
  const fallbackValue = fallback?.value;
  useEffect(() => {
    if (autoStarted.current || decksPending || !fallbackValue) return;
    autoStarted.current = true;
    setChoice(fallbackValue);
    void start(fallbackValue);
  });

  const pick = (next: string) => {
    setChoice(next);
    void start(next);
  };

  const toItem = (o: DeckOption): GlassDropdownOption => ({
    value: o.value,
    label: o.playable ? o.deck.name : `${o.deck.name} (incomplete)`,
    disabled: !o.playable,
    // Custom cards are allowed here (ADR-091); the © marks the deck like everywhere else.
    ...(deckHasCustomCards(o.deck) && { icon: customCardMark() }),
  });

  return (
    <PageBar
      title="Playground"
      pinned
      center={
        <GlassDropdown
          label="Deck"
          value={value}
          onChange={pick}
          disabled={decksPending || loading || all.length === 0}
          placeholder={decksPending ? 'Loading decks…' : 'No decks'}
          groups={[
            ...(mine.length > 0 ? [{ label: 'My decks', options: mine.map(toItem) }] : []),
            ...(starter.length > 0
              ? [{ label: 'Starter decks', options: starter.map(toItem) }]
              : []),
          ]}
          className="w-[7.5rem] sm:w-56"
        />
      }
    >
      {failed && (
        <span role="alert" className="text-xs text-red-200 max-sm:sr-only">
          {failed === 'cards' ? 'Card data is unavailable' : 'Could not start the game'}
        </span>
      )}
      <SoundControls className="size-9 max-sm:min-h-9 max-sm:min-w-9" />
      <RematchButton
        compactLabel
        label="Restart"
        disabled={!value || loading}
        onClick={() => void start(value, true)}
      />
    </PageBar>
  );
}
