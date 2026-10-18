import { describe, expect, it, vi } from 'vitest';
import { pool } from '../src/db/client';

describe('pg pool', () => {
  it('is configured to recycle idle connections before Neon drops them', () => {
    expect(pool.options.idleTimeoutMillis).toBe(30_000);
    expect(pool.options.max).toBe(10);
    expect(pool.options.keepAlive).toBe(true);
  });

  it("has an 'error' listener, so a dropped idle connection does not crash the process", () => {
    expect(pool.listenerCount('error')).toBeGreaterThanOrEqual(1);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => pool.emit('error', new Error('Connection terminated unexpectedly'))).not.toThrow();
    expect(log).toHaveBeenCalledWith(
      'pg pool: idle client error (connection will be recycled)',
      'Connection terminated unexpectedly',
    );
    log.mockRestore();
  });
});
