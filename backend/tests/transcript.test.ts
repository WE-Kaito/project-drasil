import { describe, expect, it } from 'vitest';
import { buildTranscriptText, type TranscriptData } from '../src/reports/transcript';

/* Report transcript text (human 2026-11-11, ADR-084): format, order, name padding, size cap. */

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
  it('three header lines, then log and chat merged by time, names padded to line up', () => {
    const text = buildTranscriptText(game({ players: ['Kaitoukid', 'Kai2'] }));
    expect(text.split('\n')).toEqual([
      "Drasil game transcript: players' chat and full game log (Times in UTC)",
      'Players: Seat 1 · Kaitoukid, Seat 2 · Kai2',
      'Format: Standard',
      '',
      '[23:59:58] :joystick: Kaitoukid: Draw Card',
      '[23:59:59] :speech_balloon: Kai2:      gg',
      // memory from the acting seat's side
      '[00:00:01] :joystick: Kai2:      Memory 0 ➟ -2',
      '',
    ]);
  });

  it('spectator chat: only the messages, names padded, multi-line texts indented', () => {
    const text = buildTranscriptText({
      kind: 'spectatorChat',
      players: ['Amy', 'Bob'],
      format: 'Standard',
      capturedAt: T0,
      messages: [
        { id: 'm', userId: 'u', displayName: 'Cat', text: 'a\nb', at: T0 },
        { id: 'n', userId: 'v', displayName: 'Dominik', text: 'hi', at: T0 },
      ],
    });
    expect(text).toContain('Drasil spectator chat transcript (Times in UTC)');
    expect(text).toContain('[23:59:58] :speech_balloon: Cat:     a\n    b');
    expect(text).toContain('[23:59:58] :speech_balloon: Dominik: hi');
    expect(text).not.toContain('Amy:');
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
