import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installProcessGuards } from '../src/process';

const EVENTS = ['unhandledRejection', 'uncaughtException'] as const;

describe('installProcessGuards', () => {
  // Vitest has its own listeners for both events; park them so only our guards see the emits.
  let saved: Record<(typeof EVENTS)[number], ((...args: unknown[]) => void)[]>;

  beforeEach(() => {
    saved = {
      unhandledRejection: process.listeners('unhandledRejection') as never,
      uncaughtException: process.listeners('uncaughtException') as never,
    };
    for (const e of EVENTS) process.removeAllListeners(e);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    installProcessGuards();
  });

  afterEach(() => {
    for (const e of EVENTS) {
      process.removeAllListeners(e);
      for (const l of saved[e]) process.on(e, l);
    }
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('registers a listener for both events', () => {
    expect(process.listenerCount('unhandledRejection')).toBe(1);
    expect(process.listenerCount('uncaughtException')).toBe(1);
  });

  it('unhandledRejection is logged and the process keeps running', () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
    expect(() =>
      process.emit('unhandledRejection', new Error('x'), Promise.resolve()),
    ).not.toThrow();
    expect(console.error).toHaveBeenCalledWith('unhandledRejection', expect.any(Error));
    expect(exit).not.toHaveBeenCalled();
  });

  it('uncaughtException is logged, then the process exits with 1', () => {
    vi.useFakeTimers();
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
    process.emit('uncaughtException', new Error('boom'));
    expect(console.error).toHaveBeenCalledWith('uncaughtException', expect.any(Error));
    expect(exit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(exit).toHaveBeenCalledWith(1);
  });
});
