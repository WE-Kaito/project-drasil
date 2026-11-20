import { createServer, type RequestListener } from 'node:http';
import { matchMaker, Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { getRequestListener } from '@hono/node-server';
import {
  GAME_ROOM,
  GLOBAL_CHAT_ROOM,
  PRESENCE_ROOM,
  QUICK_PLAY_ROOM,
  ROOM_LIST_ROOM,
} from '@drasil/shared';
import { env } from './env';
import { cardDb } from './cards/cardDb';
import { startCardSync } from './cards/cardSync';
import { reloadApprovedCustomCards } from './customCards/approvedCards';
import { refreshDeckFormats } from './db/deckFormats';
import { app } from './http/app';
import { installProcessGuards } from './process';
import { GameRoom } from './rooms/GameRoom';
import { GlobalChatRoom } from './rooms/GlobalChatRoom';
import { PresenceRoom } from './rooms/PresenceRoom';
import { QuickPlayRoom } from './rooms/QuickPlayRoom';
import { RoomListRoom } from './rooms/RoomListRoom';

// First statement: ESM evaluates imports before it, so env validation errors still crash loudly.
installProcessGuards();

const port = env.port;
const frontendOrigin = env.frontendOrigin;

// Colyseus' default CORS reflects any Origin with credentials; restrict it to the frontend.
matchMaker.controller.getCorsHeaders = () => ({
  'Access-Control-Allow-Origin': frontendOrigin,
  Vary: 'Origin',
});

/*
 * One http server, one port: Hono serves REST, Colyseus owns WebSocket upgrades and its
 * matchmaking routes. Colyseus prepends its own request listener (answering every path) during
 * listen(); we take that listener over so this dispatcher alone decides per path.
 */
const hono = getRequestListener(app.fetch);
let colyseusHttp: RequestListener | undefined;
const isColyseusRoute = (url = '') => url.startsWith(`/${matchMaker.controller.matchmakeRoute}/`);

const dispatch: RequestListener = (req, res) => {
  if (colyseusHttp && isColyseusRoute(req.url)) return colyseusHttp(req, res);
  return hono(req, res);
};
const httpServer = createServer(dispatch);

const gameServer = new Server({
  transport: new WebSocketTransport({ server: httpServer }),
  greet: false,
});
gameServer.define(PRESENCE_ROOM, PresenceRoom);
// Quick Play: one queue per format; matched pairs get a game room (ADR-060). Rooms live in this
// process's memory: one backend instance (Railway), a restart ends running games.
gameServer.define(QUICK_PLAY_ROOM, QuickPlayRoom).filterBy(['format']);
gameServer.define(GAME_ROOM, GameRoom);
// Custom rooms (ADR-078): the Play view's live room list.
gameServer.define(ROOM_LIST_ROOM, RoomListRoom);
// One shared home-page chat room (ADR-071); prunes the chat table on its clock.
gameServer.define(GLOBAL_CHAT_ROOM, GlobalChatRoom);

await gameServer.listen(port);

for (const listener of httpServer.listeners('request') as RequestListener[]) {
  if (listener === dispatch) continue;
  colyseusHttp = listener;
  httpServer.removeListener('request', listener);
}

console.log(`listening on ${port}`);

// ADR-091: the approved custom cards for the card index (never throws; retried on first read).
void reloadApprovedCustomCards();

// Non-blocking: the server answers (503 on /api/cards) until the stored cards are loaded.
startCardSync({
  fetch: globalThis.fetch,
  now: () => new Date(),
  db: cardDb,
  log: console,
  // ADR-080 / ADR-082: backfill / refresh the decks' stored formats and traits with the loaded card set.
  onCardsChanged: async () => {
    const written = await refreshDeckFormats();
    if (written > 0) console.info(`decks: refreshed the formats / traits of ${written} decks`);
  },
});
