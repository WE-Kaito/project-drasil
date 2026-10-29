/**
 * The board's business boundary to the game connection. Components call this hook (or the
 * functions it returns); only this module touches the relay. In test mode the relay is the local
 * single-player `LocalRelay`; multiplayer will swap in the Colyseus adapter behind the same calls.
 */
import { describeAction, resolveCard, type CardIndex, type ReducerContext } from '@drasil/shared';
import { create } from 'zustand';
import { LocalRelay } from '../../../colyseus/localRelay';
import type { ClientAction } from '../../../colyseus/relayTypes';
import { useChatStore } from '../../../state/chatStore';
import { useGameStore } from '../../../state/gameStore';
import { playSfx, silenced } from '../../../sound/sfx';
import { soundForAction } from '../../../sound/soundForAction';
import { boardUi } from './boardUiStore';

export interface SessionDeck {
  name: string;
  main: readonly string[];
  egg: readonly string[];
  mainSleeveId: string;
  eggSleeveId: string;
}

interface SessionState {
  status: 'idle' | 'playing';
  deckName: string;
  mainSleeveId: string;
  eggSleeveId: string;
  /** The opponent's avatar sprite; null until a game runs (then the placeholder icon shows). */
  opponentAvatarId: string | null;
}

/** The test-mode solo opponent's sprite (human 2026-10-25); real opponents bring their own. */
export const TEST_OPPONENT_AVATAR = 'elizamon';

/** Session metadata outside `GameState` (deck name, sleeves, opponent avatar). */
export const useGameSession = create<SessionState>()(() => ({
  status: 'idle',
  deckName: '',
  mainSleeveId: 'default',
  eggSleeveId: 'default',
  opponentAvatarId: null,
}));

const relay = new LocalRelay();
let unsubscribe: (() => void) | null = null;
let unsubscribeChat: (() => void) | null = null;
/** Running reveal-flight id (`boardUi.revealing.id`). */
let revealCount = 0;

function startGame(deck: SessionDeck, index: CardIndex) {
  endGame();
  const catalog = (id: string) => resolveCard(index, id);
  const ctx: ReducerContext = { catalog };
  useGameStore.getState().init({ seat: 0, ctx, describe: describeAction });
  const apply = useGameStore.getState().applyServerAction;
  unsubscribe = relay.onAction((action) => {
    const { reveal: before, security: securityBefore, game: prevGame } = useGameStore.getState();
    apply(action);
    const { reveal: after, game: nextGame, seat } = useGameStore.getState();
    // Sounds (ADR-051): the one place game sounds come from, per applied action.
    const sound = soundForAction(prevGame, action, nextGame, seat);
    if (sound) playSfx(sound);
    // Reveal flight: a card that just entered the own reveal area flips big in the centre first.
    if (after !== before && after.length > before.length) {
      const known = new Set(before.map((c) => c.uid));
      const added = after.find((c) => !known.has(c.uid));
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      // A card that came out of the own security (menu "Reveal") gets the security timing and glow.
      const source = added && securityBefore.some((c) => c.uid === added.uid) ? 'security' : 'deck';
      if (added && !reduced)
        boardUi.set({ revealing: { uid: added.uid, source, id: ++revealCount } });
    }
  });
  // Chat (ADR-045): a second channel beside the actions, into its own store.
  unsubscribeChat = relay.onChat((message) => useChatStore.getState().add(message));
  useGameSession.setState({
    status: 'playing',
    deckName: deck.name,
    mainSleeveId: deck.mainSleeveId,
    eggSleeveId: deck.eggSleeveId,
    opponentAvatarId: TEST_OPPONENT_AVATAR,
  });
  // The start burst (setup, deals, solo opponent, starting player) is silent.
  silenced(() => relay.start({ seat: 0, deck: deck.main, egg: deck.egg, catalog }));
}

function endGame() {
  relay.stop();
  unsubscribe?.();
  unsubscribe = null;
  unsubscribeChat?.();
  unsubscribeChat = null;
  useGameStore.getState().reset();
  useChatStore.getState().reset();
  boardUi.set({ revealing: null });
  useGameSession.setState({ status: 'idle', deckName: '', opponentAvatarId: null });
}

function sendAction(action: ClientAction) {
  relay.sendAction(action);
}

function decideMulligan(wanted: boolean) {
  if (!wanted) useGameStore.getState().appendLog({ kind: 'mulligan', taken: false });
  relay.decideMulligan(wanted);
}

/** False when the text was rejected (empty / too long); the input keeps it then. */
function sendChat(text: string): boolean {
  return relay.sendChat(text);
}

const api = { startGame, endGame, sendAction, decideMulligan, sendChat } as const;
export type GameRelayApi = typeof api;

/** Stable functions; the hook exists so components never import the relay. */
export function useGameRelay(): GameRelayApi {
  return api;
}

// Dev/e2e only: scripted setups (perf fixture, deterministic hands). Stripped from production.
if (import.meta.env.DEV) {
  (globalThis as Record<string, unknown>).__drasilGame = {
    relay,
    sendAction,
    getState: () => useGameStore.getState(),
    getSession: () => useGameSession.getState(),
  };
}
