import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { nsfwRejected } from '@drasil/shared';
import { decodeForModel } from '../src/customCards/imageCheck';
import { classifyPixels } from '../src/customCards/nsfwModel';

/*
 * The real art check offline (ADR-090): the bundled NSFWJS model on the CPU backend, a generated
 * neutral image (no network, no fixture file). In-process (the worker is the same code); ~1–2 s.
 */

describe('NSFWJS smoke test', () => {
  it('classifies a plain generated image as allowed', async () => {
    const png = await sharp({
      create: { width: 320, height: 240, channels: 3, background: { r: 90, g: 140, b: 200 } },
    })
      .png()
      .toBuffer();
    const predictions = await classifyPixels(await decodeForModel(png));
    expect(predictions.map((p) => p.className).sort()).toEqual([
      'Drawing',
      'Hentai',
      'Neutral',
      'Porn',
      'Sexy',
    ]);
    const total = predictions.reduce((sum, p) => sum + p.probability, 0);
    expect(total).toBeCloseTo(1, 3);
    expect(nsfwRejected(predictions)).toBe(false);
  }, 30_000);

  it('decodes JPEG / WebP / GIF (first frame) and alpha PNG; rejects non-images and SVG', async () => {
    const base = sharp({
      create: {
        width: 64,
        height: 48,
        channels: 4,
        background: { r: 200, g: 50, b: 50, alpha: 0.5 },
      },
    });
    for (const buf of [
      await base.clone().jpeg().toBuffer(),
      await base.clone().webp().toBuffer(),
      await base.clone().gif().toBuffer(),
      await base.clone().png().toBuffer(),
    ]) {
      expect((await decodeForModel(buf)).length).toBe(224 * 224 * 3);
    }
    await expect(decodeForModel(Buffer.from('not an image'))).rejects.toMatchObject({
      code: 'not_image',
    });
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');
    await expect(decodeForModel(svg)).rejects.toMatchObject({ code: 'not_image' });
  });
});
