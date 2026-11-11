import { describe, expect, it } from 'vitest';
import { endReasonLine } from '../../src/components/features/game/end/endReasonLine';

describe('end screen reason line', () => {
  const view = { spectator: false, leftWins: true, loserName: 'Neo' };

  it('a leave / timeout as before (#105, ADR-067)', () => {
    expect(endReasonLine('left', view)).toBe('Opponent left');
    expect(endReasonLine('timeout', { ...view, leftWins: false })).toBe('You timed out');
    expect(endReasonLine('surrendered', view)).toBeNull();
  });

  it('a live ban (ADR-083) names the ban', () => {
    expect(endReasonLine('left', { ...view, banned: true })).toBe('Your opponent was banned');
    expect(endReasonLine('left', { ...view, leftWins: false, banned: true })).toBe(
      'You were banned',
    );
    expect(endReasonLine('left', { ...view, spectator: true, banned: true })).toBe(
      'Neo was banned',
    );
  });
});
