import { createServer, type RequestListener } from 'node:http';
import { matchMaker, Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { getRequestListener } from '@hono/node-server';
import { app } from './http/app';

const port = Number(process.env.PORT ?? 3000);
const frontendOrigin = process.env.FRONTEND_ORIGIN ?? '';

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
// Rooms (GameRoom) are defined in a later foundation step.

await gameServer.listen(port);

for (const listener of httpServer.listeners('request') as RequestListener[]) {
  if (listener === dispatch) continue;
  colyseusHttp = listener;
  httpServer.removeListener('request', listener);
}

console.log(`listening on ${port}`);
