import { describe, expect, it } from 'vitest';
import { buildTranscriptText, type TranscriptData } from '../src/reports/transcript';

/* Report transcript text (human 2026-11-11, ADR-084): format, order, day lines, size cap. */

const T0 = Date.UTC(2026, 10, 11, 23, 59, 58);

const game = (over: Partial<Extract<TranscriptData, { kind: 'game' }>> = {}): TranscriptData => ({
  kind: 'game',
  players: ['Amy', 'Bob'],
  format: 'Standard',
  capturedAt: T0 + 5000,
  log: [
    { seq: 1, at: T0, entry: { kind: 'draw', count: 1, seat: 0 } },
    { seq: 2, at: T0 + 3000, entry: { kind: 'memory', from: 0, to: -2, seat: 1 } },
  ],
  chat: [{ id: 'c', seat: 1, text: 'gg', at: T0 + 1000 }],
  ...over,
});

describe('buildTranscriptText', () => {
  it('header, then log and chat merged by time with UTC times and a line per new day', () => {
    const text = buildTranscriptText(game());
    expect(text.split('\n')).toEqual([
      "Drasil game transcript: players' chat and full game log",
      'Players: Seat 1 · Amy, Seat 2 · Bob',
      'Format: Standard',
      'Captured: 2026-11-12 00:00:03 UTC',
      'Times are UTC. Cards hidden from the other seat are named and marked "(hidden)".',
      '',
      '--- 2026-11-11 ---',
      '[23:59:58 UTC] Seat 1 · Amy: Draw Card',
      '[23:59:59 UTC] Bob (chat): gg',
      '--- 2026-11-12 ---',
      // memory from the acting seat's side
      '[00:00:01 UTC] Seat 2 · Bob: Memory 0 ➟ -2',
      '',
    ]);
  });

  it('spectator chat: only the messages, multi-line texts indented', () => {
    const text = buildTranscriptText({
      kind: 'spectatorChat',
      players: ['Amy', 'Bob'],
      format: 'Standard',
      capturedAt: T0,
      messages: [{ id: 'm', userId: 'u', displayName: 'Cat', text: 'a\nb', at: T0 }],
    });
    expect(text).toContain('Drasil spectator chat transcript');
    expect(text).toContain('[23:59:58 UTC] Cat (spectator chat): a\n    b');
    expect(text).not.toContain('Seat 1 · Amy:');
  });

  it('over the size cap: the oldest lines go, a note says how many', () => {
    const log = Array.from({ length: 200 }, (_, i) => ({
      seq: i + 1,
      at: T0,
      entry: { kind: 'draw' as const, count: i + 1, seat: 0 as const },
    }));
    const text = buildTranscriptText(game({ log, chat: [] }), 1500);
    expect(Buffer.byteLength(text, 'utf8')).toBeLessThanOrEqual(1500);
    expect(text).toMatch(/… \d+ older lines omitted \(size limit\)/);
    expect(text).toContain('Draw 200 Cards');
    expect(text).not.toContain('Draw 2 Cards\n');
  });
});
