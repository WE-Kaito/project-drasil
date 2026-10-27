import { randomUUID } from 'node:crypto';
import { Room, type AuthContext, type Client } from '@colyseus/core';
import { CHAT_MESSAGE, normalizeChatText, type ChatMessage, type Seat } from '@drasil/shared';
import { authenticateRoomJoin, type RoomAuth } from './roomAuth';

/**
 * Two-seat game room. So far it only seats players and relays chat (ADR-045); the deterministic
 * action relay (`GameState` + `seq`, snapshot on join) follows in foundation step F4, which also
 * registers the room in `server.ts`.
 *
 * Chat is a room message beside the action stream, never game state: a `CHAT_MESSAGE` with
 * `{ text }` is validated (`normalizeChatText`: trimmed, non-empty, at most 500), stamped with the
 * sender's seat, the server time and an id, and broadcast to every client (the sender included).
 * Invalid messages and messages from a client without a seat are dropped silently.
 */
export class GameRoom extends Room {
  /** sessionId → seat. */
  private readonly seats = new Map<string, Seat>();

  static override async onAuth(
    token: string,
    options: { token?: unknown } | undefined,
    _context: AuthContext,
  ): Promise<RoomAuth> {
    return authenticateRoomJoin(token, options);
  }

  override onCreate() {
    this.maxClients = 2;
    this.onMessage(CHAT_MESSAGE, (client, payload: unknown) => this.chat(client, payload));
  }

  override onJoin(client: Client) {
    const taken = new Set(this.seats.values());
    const seat: Seat = taken.has(0) ? 1 : 0;
    this.seats.set(client.sessionId, seat);
  }

  override onLeave(client: Client) {
    this.seats.delete(client.sessionId);
  }

  /** The seat of a connected client (tests, later the action relay's authority check). */
  seatOf(sessionId: string): Seat | undefined {
    return this.seats.get(sessionId);
  }

  private chat(client: Client, payload: unknown) {
    const seat = this.seats.get(client.sessionId);
    if (seat === undefined) return;
    const raw =
      typeof payload === 'object' && payload !== null
        ? (payload as { text?: unknown }).text
        : undefined;
    const text = normalizeChatText(raw);
    if (text === null) return;
    const message: ChatMessage = { id: randomUUID(), seat, text, at: Date.now() };
    this.broadcast(CHAT_MESSAGE, message);
  }
}
