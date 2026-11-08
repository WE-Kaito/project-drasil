import { randomInt, randomUUID } from 'node:crypto';
import type { RelayRandom, Seat } from '@drasil/shared';

/** Fisher–Yates permutation of 0..n-1 from the platform CSPRNG. */
export function shuffledOrder(n: number): number[] {
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
}

/** The rooms' server-side randomness (shuffles, uids, ids). */
export const relayRandom: RelayRandom = { id: randomUUID, order: shuffledOrder };

/** A fair coin: seat 0 or seat 1. */
export const randomSeat = (): Seat => (randomInt(2) === 0 ? 0 : 1);

/** A uniform index in [0, n) from the platform CSPRNG. */
export const randomIndex = (n: number): number => randomInt(n);
