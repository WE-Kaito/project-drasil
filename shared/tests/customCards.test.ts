import { describe, expect, it } from 'vitest';
import {
  CUSTOM_CARD_ART_URL_MAX,
  NSFW_REJECT_THRESHOLD,
  VERIFY_IMAGE_PER_WINDOW,
  VERIFY_IMAGE_WINDOW_MS,
  nsfwRejected,
  parseArtUrl,
  verifyImageRateLimited,
  type NsfwPrediction,
} from '../src';

const preds = (p: Partial<Record<NsfwPrediction['className'], number>>): NsfwPrediction[] =>
  (['Drawing', 'Hentai', 'Neutral', 'Porn', 'Sexy'] as const).map((className) => ({
    className,
    probability: p[className] ?? 0,
  }));

describe('nsfwRejected (ADR-090)', () => {
  it('accepts neutral, drawing and sexy images, however sure the model is', () => {
    expect(nsfwRejected(preds({ Neutral: 0.99, Porn: 0.01 }))).toBe(false);
    expect(nsfwRejected(preds({ Drawing: 0.95, Hentai: 0.05 }))).toBe(false);
    expect(nsfwRejected(preds({ Sexy: 0.97, Porn: 0.03 }))).toBe(false);
  });

  it('rejects when Porn or Hentai alone reaches the threshold', () => {
    expect(nsfwRejected(preds({ Porn: 0.8, Sexy: 0.2 }))).toBe(true);
    expect(nsfwRejected(preds({ Hentai: 0.8, Drawing: 0.2 }))).toBe(true);
  });

  it('adds Porn and Hentai: a split majority is rejected even when Sexy is the top class', () => {
    expect(nsfwRejected(preds({ Porn: 0.45, Hentai: 0.35, Sexy: 0.2 }))).toBe(true);
  });

  it('the threshold itself rejects, just below accepts', () => {
    expect(NSFW_REJECT_THRESHOLD).toBe(0.75);
    expect(nsfwRejected(preds({ Porn: 0.5, Hentai: 0.25, Neutral: 0.25 }))).toBe(true);
    expect(nsfwRejected(preds({ Porn: 0.5, Hentai: 0.249, Neutral: 0.251 }))).toBe(false);
  });

  it('topless (Porn just above the old 0.5) passes (human 2026-11-16)', () => {
    expect(nsfwRejected(preds({ Porn: 0.62, Sexy: 0.3, Neutral: 0.08 }))).toBe(false);
  });

  it('missing classes and non-finite values count as 0', () => {
    expect(nsfwRejected([])).toBe(false);
    expect(nsfwRejected([{ className: 'Porn', probability: Number.NaN }])).toBe(false);
    expect(nsfwRejected([{ className: 'Hentai', probability: 0.8 }])).toBe(true);
  });
});

describe('parseArtUrl', () => {
  it('accepts absolute https URLs (trimmed)', () => {
    expect(parseArtUrl(' https://example.com/a.png ')?.href).toBe('https://example.com/a.png');
  });

  it('rejects other schemes, credentials, garbage, empty and overlong URLs', () => {
    for (const bad of [
      '',
      'http://example.com/a.png',
      'ftp://example.com/a.png',
      'file:///etc/passwd',
      'data:image/png;base64,AAAA',
      'javascript:alert(1)',
      'https://user:pw@example.com/a.png',
      'not a url',
      `https://example.com/${'a'.repeat(CUSTOM_CARD_ART_URL_MAX)}`,
    ]) {
      expect(parseArtUrl(bad), bad).toBeNull();
    }
  });
});

describe('verifyImageRateLimited', () => {
  it('allows VERIFY_IMAGE_PER_WINDOW checks per window, then blocks until the oldest expires', () => {
    const now = 1_000_000_000;
    const times = Array.from({ length: VERIFY_IMAGE_PER_WINDOW }, (_, i) => now - i * 1000);
    expect(verifyImageRateLimited(times.slice(1), now)).toBe(false);
    expect(verifyImageRateLimited(times, now)).toBe(true);
    expect(verifyImageRateLimited(times, now + VERIFY_IMAGE_WINDOW_MS)).toBe(false);
  });
});
