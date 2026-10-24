import type { Action, Card, Seat, ServerAction, Snapshot } from '@drasil/shared';

type Of<T extends Action['type']> = Extract<Action, { type: T }>;

/**
 * What a client sends: an `Action` without the fields the server resolves (shuffle orders, uids,
 * indicator ids). `setup` and the boot actions are server-only.
 */
export type ClientAction =
  | Exclude<
      Action,
      {
        type:
          | 'setup'
          | 'mulligan'
          | 'shuffle'
          | 'createToken'
          | 'addIndicator'
          | 'dealStartingHand'
          | 'dealSecurity'
          | 'setBootStage'
          | 'setStartingPlayer';
      }
    >
  | Omit<Of<'shuffle'>, 'order'>
  | Omit<Of<'createToken'>, 'uid'>
  | Omit<Of<'addIndicator'>, 'id'>;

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
  /** Legacy `/mulligan:<bool>`: YES reshuffles hand + deck and redeals, then security is dealt. */
  decideMulligan(wanted: boolean): void;
  onAction(listener: (action: ServerAction) => void): () => void;
  getSnapshot(): Snapshot;
  /** Cancels every pending timer; the relay stays usable for a new `start`. */
  stop(): void;
}
