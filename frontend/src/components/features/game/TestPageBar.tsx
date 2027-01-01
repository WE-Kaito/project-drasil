import {
  deckHasCustomCards,
  deckReadiness,
  type DeckDto,
  type StarterDeckDto,
} from '@drasil/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { CardsUnavailable, loadCardIndex } from '../../../data/useCards';
import { useMyDecks } from '../../../data/useMyDecks';
import { useStarterDecks } from '../../../data/useStarterDecks';
import { GlassButton } from '../../atoms/GlassButton';
import { customCardMark } from '../gameLobby/customCardMark';
import { PageBar } from '../shell/PageBar';
import { ThemeButton } from '../shell/ThemeButton';
import { SoundButton } from '../sound/SoundButton';
import { boardUi } from './boardUiStore';
import { RematchButton } from './end/RematchButton';
import { PlaygroundDeckDialog, type PlaygroundDeck } from './PlaygroundDeckDialog';
import { useGameRelay, type SessionDeck } from './useGameRelay';

const toOption = (kind: 'mine' | 'starter', deck: DeckDto | StarterDeckDto): PlaygroundDeck => ({
  value: `${kind}:${deck.id}`,
  deck,
  playable: deckReadiness(deck.main, deck.egg) !== 'incomplete',
});

const toSessionDeck = (d: DeckDto | StarterDeckDto): SessionDeck => ({
  name: d.name,
  main: d.main,
  egg: d.egg,
  mainSleeveId: d.mainSleeveId,
  eggSleeveId: d.eggSleeveId,
});

/**
 * `/playground` page bar (human 2026-10-24, replaces the start screen): back + title at the left edge,
 * in the centre a button with the current deck's name (human 2027-01-01; before: a dropdown) that
 * opens `PlaygroundDeckDialog` (my decks, then the starter decks; default = the first playable own
 * deck, else the first starter), "Restart" (the rematch button,
 * human 2026-11-15; before: "Rematch?", human 2026-11-07, ADR-063: replaces "New game"; no vote
 * in single player, one click restarts the selected deck with the rematch sound) at the right
 * edge. No "Surrender" here (human 2026-11-15).
 * Once both deck lists are known the default deck starts automatically; card data is loaded by a
 * deck choice (that automatic one, a pick, or "Restart"), never by the page before the lists.
 * Picking another deck restarts the game with it at once (silently); picking the current one only
 * closes the dialog.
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
  const [choosing, setChoosing] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);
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
      startGame(toSessionDeck(option.deck), index, { rematch });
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
    setChoosing(false);
    if (next === value) return;
    setChoice(next);
    refocus.current = true;
    void start(next);
  };

  // A pick disables the button while the game starts, so the closing dialog cannot give the focus
  // back to it: done here once it is enabled again, unless the focus went elsewhere meanwhile.
  useEffect(() => {
    if (!refocus.current || loading) return;
    refocus.current = false;
    if (document.activeElement === document.body) button.current?.focus({ preventScroll: true });
  });

  const current = all.find((o) => o.value === value)?.deck;
  const label = decksPending
    ? 'Loading decks…'
    : (current?.name ?? (all.length > 0 ? 'Choose a deck' : 'No decks'));

  return (
    <PageBar
      title="Playground"
      pinned
      center={
        <>
          <GlassButton
            ref={button}
            blur={false}
            size="sm"
            data-testid="deck-button"
            aria-label={`Deck: ${label}`}
            aria-haspopup="dialog"
            aria-expanded={choosing}
            title={current?.name}
            disabled={decksPending || loading || all.length === 0}
            onClick={() => setChoosing(true)}
            className="h-9 max-w-[7.5rem] min-w-0 text-sm max-sm:min-h-9 max-sm:px-3 sm:max-w-56 [&>span:last-child]:min-w-0"
          >
            {/* Custom cards are allowed here (ADR-091); the wrench marks the deck like everywhere. */}
            {current && !decksPending && deckHasCustomCards(current) && customCardMark()}
            <span className="min-w-0 truncate">{label}</span>
          </GlassButton>
          <PlaygroundDeckDialog
            open={choosing}
            onClose={() => setChoosing(false)}
            groups={[
              { label: 'My decks', decks: mine },
              { label: 'Starter decks', decks: starter },
            ]}
            value={value}
            onChoose={pick}
          />
        </>
      }
    >
      {failed && (
        <span role="alert" className="text-xs text-red-200 max-sm:sr-only">
          {failed === 'cards' ? 'Card data is unavailable' : 'Could not start the game'}
        </span>
      )}
      <SoundButton className="size-9 max-sm:min-h-9 max-sm:min-w-9" />
      <ThemeButton className="size-9 max-sm:min-h-9 max-sm:min-w-9" />
      <RematchButton
        compactLabel
        label="Restart"
        disabled={!value || loading}
        onClick={() => void start(value, true)}
      />
    </PageBar>
  );
}
