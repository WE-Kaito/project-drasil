import type { Page } from '@playwright/test';

/*
 * Friends (ADR-075) without a backend: a stateful `page.route` fake of REST `/api/friends` (same
 * rules as the real routes for the cases the specs use) and the presence room mock
 * (`joinPresence` on `__drasilColyseusMock`, ADR-076): the online list and friends events can be
 * pushed from the spec through `window.__drasilPresence.handlers`.
 */

export interface FakeFriend {
  id: string;
  displayName: string;
  avatarId: string;
  discordAvatarUrl: string | null;
}

export const friend = (id: string, displayName: string, avatarId = 'coronamon'): FakeFriend => ({
  id,
  displayName,
  avatarId,
  discordAvatarUrl: null,
});

export interface FriendsState {
  friends: FakeFriend[];
  incoming: FakeFriend[];
  outgoing: FakeFriend[];
  blocked: FakeFriend[];
  /** Every other user the fake knows by name (request / block targets). */
  directory: FakeFriend[];
}

export interface FriendsCall {
  method: string;
  path: string;
  body: unknown;
}

const json = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

/** Installs the REST fake; returns the live state and the recorded calls (not GETs). */
export async function installFriendsApi(page: Page, initial: Partial<FriendsState> = {}) {
  const state: FriendsState = {
    friends: [],
    incoming: [],
    outgoing: [],
    blocked: [],
    directory: [],
    ...initial,
  };
  const calls: FriendsCall[] = [];
  const all = () => [
    ...state.directory,
    ...state.friends,
    ...state.incoming,
    ...state.outgoing,
    ...state.blocked,
  ];
  const remove = (list: FakeFriend[], id: string) => {
    const at = list.findIndex((u) => u.id === id);
    if (at >= 0) list.splice(at, 1);
    return at >= 0;
  };
  const resolve = (body: { name?: string; userId?: string }) =>
    all().find((u) =>
      body.userId !== undefined
        ? u.id === body.userId
        : u.displayName.toLowerCase() === (body.name ?? '').trim().toLowerCase(),
    );

  await page.route(/\/api\/friends(\/.*)?$/, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^\/api\/friends/, '');
    const method = request.method();
    if (method === 'GET') {
      // Sorted by name like the server.
      const sorted = (list: FakeFriend[]) =>
        [...list].sort((a, b) => a.displayName.localeCompare(b.displayName));
      return route.fulfill(
        json({
          friends: sorted(state.friends),
          incoming: sorted(state.incoming),
          outgoing: sorted(state.outgoing),
          blocked: sorted(state.blocked),
        }),
      );
    }
    const body = request.postData() ? (request.postDataJSON() as Record<string, string>) : null;
    calls.push({ method, path, body });
    if (method === 'POST' && path === '/requests') {
      const target = resolve(body ?? {});
      if (!target) return route.fulfill(json({ error: 'not_found' }, 404));
      if (state.blocked.some((u) => u.id === target.id))
        return route.fulfill(json({ error: 'blocked' }, 403));
      if (state.friends.some((u) => u.id === target.id))
        return route.fulfill(json({ error: 'already_friends' }, 409));
      if (state.outgoing.some((u) => u.id === target.id))
        return route.fulfill(json({ error: 'already_requested' }, 409));
      if (remove(state.incoming, target.id)) {
        state.friends.push(target);
        return route.fulfill(json({ status: 'accepted', user: target }));
      }
      remove(state.directory, target.id);
      state.outgoing.push(target);
      return route.fulfill(json({ status: 'pending', user: target }, 201));
    }
    let m = /^\/requests\/([^/]+)\/(accept|decline)$/.exec(path);
    if (method === 'POST' && m) {
      const user = state.incoming.find((u) => u.id === m![1]);
      if (!user) return route.fulfill(json({ error: 'no_request' }, 404));
      remove(state.incoming, user.id);
      if (m[2] === 'accept') state.friends.push(user);
      else state.directory.push(user);
      return route.fulfill({ status: 204, body: '' });
    }
    m = /^\/requests\/([^/]+)$/.exec(path);
    if (method === 'DELETE' && m) {
      const user = state.outgoing.find((u) => u.id === m![1]);
      if (!user) return route.fulfill(json({ error: 'no_request' }, 404));
      remove(state.outgoing, user.id);
      state.directory.push(user);
      return route.fulfill({ status: 204, body: '' });
    }
    if (method === 'POST' && path === '/blocks') {
      const target = resolve(body ?? {});
      if (!target) return route.fulfill(json({ error: 'not_found' }, 404));
      for (const list of [state.friends, state.incoming, state.outgoing, state.directory])
        remove(list, target.id);
      if (!state.blocked.some((u) => u.id === target.id)) state.blocked.push(target);
      return route.fulfill(json(target));
    }
    m = /^\/blocks\/([^/]+)$/.exec(path);
    if (method === 'DELETE' && m) {
      const user = state.blocked.find((u) => u.id === m![1]);
      if (!user) return route.fulfill(json({ error: 'not_blocked' }, 404));
      remove(state.blocked, user.id);
      state.directory.push(user);
      return route.fulfill({ status: 204, body: '' });
    }
    m = /^\/([^/]+)$/.exec(path);
    if (method === 'DELETE' && m) {
      const user = state.friends.find((u) => u.id === m![1]);
      if (!user) return route.fulfill(json({ error: 'not_friends' }, 404));
      remove(state.friends, user.id);
      state.directory.push(user);
      return route.fulfill({ status: 204, body: '' });
    }
    return route.fulfill(json({ error: 'not_found' }, 404));
  });
  return { state, calls };
}

export interface PresenceEntry {
  id: string;
  displayName: string;
  inGame: boolean;
}

/**
 * Presence room mock: joining sends `users` at once; the spec pushes later lists / friends
 * events through `window.__drasilPresence.handlers`. Client → room messages (private chat sends,
 * ADR-079) are recorded in `window.__drasilPresence.sent`.
 */
export async function installPresenceMock(page: Page, users: PresenceEntry[]) {
  await page.addInitScript((users) => {
    type Handlers = Record<string, (...args: unknown[]) => void>;
    const w = globalThis as unknown as Record<string, unknown>;
    const state = {
      handlers: null as Handlers | null,
      sent: [] as Array<{ type: string; payload: unknown }>,
    };
    w.__drasilPresence = state;
    w.__drasilColyseusMock = {
      ...((w.__drasilColyseusMock as object | undefined) ?? {}),
      joinPresence(handlers: Handlers) {
        state.handlers = handlers;
        setTimeout(() => handlers.onPresence!(users), 0);
        return Promise.resolve({
          leave() {},
          send(type: string, payload: unknown) {
            state.sent.push({ type, payload });
          },
        });
      },
    };
  }, users);
}

/** Calls one presence handler (`onDirectMessages`, `onDirectMessagesDelivered`, …) as the room. */
export const pushPresenceEvent = (page: Page, handler: string, payload: unknown) =>
  page.evaluate(
    ([h, p]) => {
      (
        globalThis as unknown as {
          __drasilPresence: { handlers: Record<string, (p: unknown) => void> };
        }
      ).__drasilPresence.handlers[h as string]!(p);
    },
    [handler, payload] as const,
  );

/** Client → presence room messages so far (private chat sends). */
export const presenceSent = (page: Page) =>
  page.evaluate(
    () =>
      (
        globalThis as unknown as {
          __drasilPresence: { sent: Array<{ type: string; payload: unknown }> };
        }
      ).__drasilPresence.sent,
  );

/** Pushes a presence list as the room would broadcast it. */
export const pushPresence = (page: Page, users: PresenceEntry[]) =>
  page.evaluate((u) => {
    (
      globalThis as unknown as {
        __drasilPresence: { handlers: { onPresence(u: unknown): void } };
      }
    ).__drasilPresence.handlers.onPresence(u);
  }, users);

/** Pushes a friends event to this user's connection. */
export const pushFriendsEvent = (page: Page, event: { kind: string; userId: string }) =>
  page.evaluate((e) => {
    (
      globalThis as unknown as {
        __drasilPresence: { handlers: { onFriendsEvent(e: unknown): void } };
      }
    ).__drasilPresence.handlers.onFriendsEvent(e);
  }, event);
