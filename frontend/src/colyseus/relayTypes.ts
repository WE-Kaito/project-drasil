import type { Card, ChatMessage, ClientAction, Seat, ServerAction, Snapshot } from '@drasil/shared';

/**
 * What a client sends: an `Action` without the fields the relay resolves (shuffle orders, uids,
 * indicator ids); the relay-only boot actions excluded. Defined in shared since the game room
 * checks the same contract (ADR-060).
 */
export type { ClientAction };

export interface RelayStartOptions {
  seat: Seat;
  /** Main deck card ids, deck list order. */
  deck: readonly string[];
  egg: readonly string[];
  /** Catalog lookup for the reducer (deck cards; tokens come from the shared token catalog). */
  catalog: (cardId: string) => Card | undefined;
}

/**
 * The game connection seen by the board: the local test relay now, the Colyseus adapter later.
 * Both resolve randomness on the "server" side, assign `seq` and broadcast `ServerAction`s.
 */
export interface GameRelay {
  start(options: RelayStartOptions): void;
  sendAction(action: ClientAction): void;
  /**
   * Legacy `/mulligan:<bool>`: YES reshuffles hand + deck and redeals. Online only: the local relay
   * never asks (divergence #170) and ignores it.
   */
  decideMulligan(wanted: boolean): void;
  onAction(listener: (action: ServerAction) => void): () => void;
  /**
   * Chat beside the action stream (ADR-045): the room validates the text (`normalizeChatText`),
   * stamps seat, time and id, and broadcasts it to every seat, the sender included. Returns false
   * when the text was rejected locally (empty / too long) and nothing was sent.
   */
  sendChat(text: string): boolean;
  onChat(listener: (message: ChatMessage) => void): () => void;
  getSnapshot(): Snapshot;
  /** Cancels every pending timer; the relay stays usable for a new `start`. */
  stop(): void;
}
