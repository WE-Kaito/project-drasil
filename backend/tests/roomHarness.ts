import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Room as ClientRoom } from '@colyseus/sdk';
import { vi } from 'vitest';

/* Shared by the room tests (ADR-020): real Server + transport, real SDK client. */

/**
 * token → user, for the mocked `validateSessionToken`. Discord avatar option (ADR-065): Amy has it
 * on and unlocked, bob on but locked, Cat unlocked but off.
 */
export const fakeUsers: Record<
  string,
  {
    id: string;
    discordId: string;
    displayName: string;
    avatarId: string;
    banned: boolean;
    discordAvatar?: string | null;
    winsStandard?: number;
    winsStarter?: number;
    useDiscordAvatar?: boolean;
  }
> = {
  'tok-amy': {
    id: 'u-amy',
    discordId: 'd2',
    displayName: 'Amy',
    avatarId: 'agumon',
    banned: false,
    discordAvatar: 'amyhash',
    winsStandard: 100,
    winsStarter: 0,
    useDiscordAvatar: true,
  },
  'tok-bob': {
    id: 'u-bob',
    discordId: 'd3',
    displayName: 'bob',
    avatarId: 'gabumon',
    banned: false,
    discordAvatar: null,
    winsStandard: 50,
    winsStarter: 49,
    useDiscordAvatar: true,
  },
  'tok-cat': {
    id: 'u-cat',
    discordId: 'd5',
    displayName: 'Cat',
    avatarId: 'patamon',
    banned: false,
    discordAvatar: 'cathash',
    winsStandard: 0,
    winsStarter: 100,
    useDiscordAvatar: false,
  },
  'tok-banned': {
    id: 'u-ban',
    discordId: 'd4',
    displayName: 'Banned',
    avatarId: 'agumon',
    banned: true,
  },
};

export async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
}

/** Collects every message of `type` a client room receives. */
export function collect<T>(room: ClientRoom, type: string): T[] {
  const out: T[] = [];
  room.onMessage(type, (message: T) => out.push(message));
  return out;
}

export const until = (check: () => void, timeout = 2000) =>
  vi.waitFor(check, { timeout, interval: 10 });

export const settle = (ms = 80) => new Promise((resolve) => setTimeout(resolve, ms));
