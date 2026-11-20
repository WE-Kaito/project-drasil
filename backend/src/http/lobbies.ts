import { matchMaker } from '@colyseus/core';
import {
  GAME_ROOM,
  LOBBIES_PER_LEADER,
  isLobbyFormat,
  isLobbyVisibility,
  normalizeLobbyPassword,
  normalizeLobbyTitle,
  type BannedResponse,
  type CreateLobbyResult,
} from '@drasil/shared';
import { Hono } from 'hono';
import { requireSession, type SessionVariables } from '../auth/middleware';
import { getCardIndex } from '../cards/cardIndex';
import { registerGameSetup, takeGameSetup } from '../rooms/gameSetups';
import { lobbiesLedBy } from '../rooms/lobbyRegistry';

/*
 * REST `/api/lobbies` (ADR-078), cookie auth. `POST` opens a custom room (a game room in its lobby
 * stage) led by the signed-in user and answers its id; the client then joins it like any game
 * (`/game/:id`). Only this route and the Quick Play queue register game setups, so nobody opens a
 * game room with forged seats.
 */
export const lobbyRoutes = new Hono<{ Variables: SessionVariables }>();

lobbyRoutes.use(requireSession);

lobbyRoutes.use(async (c, next) => {
  const user = c.get('user');
  if (user.banned) {
    return c.json<BannedResponse>({ error: 'banned', reason: user.banReason }, 403);
  }
  await next();
});

lobbyRoutes.post('/', async (c) => {
  const user = c.get('user');
  const body: unknown = await c.req.json().catch(() => null);
  const { format, visibility, title, spectatorsAllowed, customCardsAllowed, password } = (
    typeof body === 'object' && body !== null ? body : {}
  ) as Partial<
    Record<
      'format' | 'visibility' | 'title' | 'spectatorsAllowed' | 'customCardsAllowed' | 'password',
      unknown
    >
  >;
  // Title: omitted / blank → the default; spectators: default allowed; password: optional.
  const blankTitle = title === undefined || (typeof title === 'string' && title.trim() === '');
  const roomTitle = blankTitle ? null : normalizeLobbyTitle(title);
  const roomPassword = normalizeLobbyPassword(password);
  if (
    !isLobbyFormat(format) ||
    !isLobbyVisibility(visibility) ||
    (!blankTitle && roomTitle === null) ||
    (spectatorsAllowed !== undefined && typeof spectatorsAllowed !== 'boolean') ||
    (customCardsAllowed !== undefined && typeof customCardsAllowed !== 'boolean') ||
    roomPassword === undefined
  )
    return c.json({ error: 'invalid_request' }, 400);
  if (!getCardIndex()) return c.json({ error: 'cards_unavailable' }, 503);
  if (lobbiesLedBy(user.id) >= LOBBIES_PER_LEADER)
    return c.json({ error: 'too_many_lobbies' }, 429);
  const setupId = registerGameSetup({
    lobby: {
      leaderId: user.id,
      leaderName: user.displayName,
      format,
      visibility,
      title: roomTitle,
      spectatorsAllowed: spectatorsAllowed ?? true,
      // ADR-091: off unless asked for.
      customCardsAllowed: customCardsAllowed ?? false,
      password: roomPassword,
    },
  });
  try {
    const { roomId } = await matchMaker.createRoom(GAME_ROOM, { setupId });
    return c.json<CreateLobbyResult>({ gameId: roomId }, 201);
  } catch (error) {
    takeGameSetup(setupId);
    console.error('lobbies: creating the room failed', error);
    return c.json({ error: 'unavailable' }, 503);
  }
});
