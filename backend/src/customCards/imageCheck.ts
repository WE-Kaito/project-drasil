import {
  CUSTOM_CARD_ART_EMBED_MAX,
  CUSTOM_CARD_IMAGE_MAX_BYTES,
  customCardImageSizeOk,
  type NsfwPrediction,
} from '@drasil/shared';
import sharp from 'sharp';
import { Worker } from 'node:worker_threads';
import { fetchImage } from './imageFetch';
import { MODEL_INPUT } from './modelInput';

/*
 * The art check pipeline (ADR-090): download (`fetchImage`, SSRF-guarded) → decode the first frame
 * with sharp (JPEG / PNG / WebP / GIF only, pixel cap against decompression bombs, alpha flattened
 * on white, resized to the model's 224²) → NSFWJS in a worker thread (lazy: started and the model
 * loaded on the first check, then kept). At most `MAX_QUEUED` checks wait; beyond that `busy`.
 * A crashed worker fails its jobs (`unavailable`) and is restarted on the next check.
 */

const FORMATS = new Set(['jpeg', 'png', 'webp', 'gif']);
/** Largest decoded image (pixels): 50 MP, far above any card art. */
export const MAX_INPUT_PIXELS = 50_000_000;
export const MAX_QUEUED = 8;
/** One classification (first one includes the model load). */
export const CLASSIFY_TIMEOUT_MS = 60_000;

/** A check that could not run; `code` maps to the endpoint's error. */
export class ImageCheckError extends Error {
  constructor(readonly code: 'not_image' | 'busy' | 'unavailable') {
    super(code);
  }
}

sharp.cache(false);

/** The first frame as `MODEL_INPUT`² RGB bytes. Throws `ImageCheckError('not_image')`. */
export async function decodeForModel(bytes: Buffer): Promise<Uint8Array> {
  try {
    const options = { limitInputPixels: MAX_INPUT_PIXELS, animated: false, pages: 1 } as const;
    const { format } = await sharp(bytes, options).metadata();
    if (!format || !FORMATS.has(format)) throw new ImageCheckError('not_image');
    const { data, info } = await sharp(bytes, options)
      .flatten({ background: '#ffffff' })
      .toColourspace('srgb')
      .resize(MODEL_INPUT, MODEL_INPUT, { fit: 'fill' })
      .raw()
      .toBuffer({ resolveWithObject: true });
    if (info.channels !== 3 || data.length !== MODEL_INPUT * MODEL_INPUT * 3) {
      throw new ImageCheckError('not_image');
    }
    return new Uint8Array(data.buffer, data.byteOffset, data.length);
  } catch (error) {
    if (error instanceof ImageCheckError) throw error;
    throw new ImageCheckError('not_image');
  }
}

type Pending = {
  resolve: (p: NsfwPrediction[]) => void;
  reject: (e: Error) => void;
  timer: NodeJS.Timeout;
};

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, Pending>();

function failAll(error: Error) {
  for (const [id, job] of pending) {
    clearTimeout(job.timer);
    job.reject(error);
    pending.delete(id);
  }
}

function getWorker(): Worker {
  if (worker) return worker;
  // `.ts` under tsx: the worker inherits the parent's loader flags (execArgv).
  const w = new Worker(new URL('./nsfwWorker.ts', import.meta.url));
  w.on('message', (msg: { id: number; predictions?: NsfwPrediction[]; error?: string }) => {
    const job = pending.get(msg.id);
    if (!job) return;
    pending.delete(msg.id);
    clearTimeout(job.timer);
    if (msg.predictions) job.resolve(msg.predictions);
    else {
      console.error('nsfw classify failed', msg.error);
      job.reject(new ImageCheckError('unavailable'));
    }
  });
  w.on('error', (error) => {
    console.error('nsfw worker error', error);
    if (worker === w) worker = null;
    failAll(new ImageCheckError('unavailable'));
  });
  w.on('exit', (code) => {
    if (worker === w) worker = null;
    if (code !== 0) console.error('nsfw worker exited with', code);
    failAll(new ImageCheckError('unavailable'));
  });
  // Idle between checks: the worker must not keep the process alive on shutdown.
  w.unref();
  worker = w;
  return w;
}

/** Classifies the decoded pixels in the worker. */
export function classifyInWorker(rgb: Uint8Array): Promise<NsfwPrediction[]> {
  if (pending.size >= MAX_QUEUED) return Promise.reject(new ImageCheckError('busy'));
  return new Promise<NsfwPrediction[]>((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new ImageCheckError('unavailable'));
      // A hung worker is replaced.
      const w = worker;
      worker = null;
      void w?.terminate().catch(() => undefined);
    }, CLASSIFY_TIMEOUT_MS);
    pending.set(id, { resolve, reject, timer });
    try {
      getWorker().postMessage({ id, rgb });
    } catch (error) {
      pending.delete(id);
      clearTimeout(timer);
      console.error('nsfw worker start failed', error);
      reject(new ImageCheckError('unavailable'));
    }
  });
}

/** A checked image: the model's verdict and the downloaded bytes (for the art embed). */
export interface CheckedImage {
  predictions: NsfwPrediction[];
  bytes: Buffer;
}

/**
 * Download, decode and classify one URL. Throws `ImageFetchError` / `ImageCheckError` only.
 * The route calls it through the `imageCheck` seam (tests replace `classifyUrl`).
 */
export async function classifyImageUrl(url: string): Promise<CheckedImage> {
  const { bytes } = await fetchImage(url);
  const rgb = await decodeForModel(bytes);
  return { predictions: await classifyInWorker(rgb), bytes };
}

/** Decode and classify image bytes already in memory (the uploaded card image, ADR-091). */
export async function classifyImageBytes(bytes: Buffer): Promise<NsfwPrediction[]> {
  return classifyInWorker(await decodeForModel(bytes));
}

/**
 * The checked art as a WebP data URL for the client's card render (ADR-091): first frame, at
 * most `CUSTOM_CARD_ART_EMBED_MAX` px on the longest side, alpha kept. Throws
 * `ImageCheckError('not_image')`.
 */
export async function embedArt(bytes: Buffer): Promise<string> {
  try {
    const webp = await sharp(bytes, {
      limitInputPixels: MAX_INPUT_PIXELS,
      animated: false,
      pages: 1,
    })
      .rotate()
      .resize(CUSTOM_CARD_ART_EMBED_MAX, CUSTOM_CARD_ART_EMBED_MAX, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 85 })
      .toBuffer();
    return `data:image/webp;base64,${webp.toString('base64')}`;
  } catch {
    throw new ImageCheckError('not_image');
  }
}

/** Why an uploaded card image was refused. */
export class CardImageError extends Error {
  constructor() {
    super('invalid_image');
  }
}

/**
 * The uploaded card image (ADR-091), checked and re-encoded: at most
 * `CUSTOM_CARD_IMAGE_MAX_BYTES`, a real WebP or PNG (sharp's own detection, not the client's
 * word), a single frame, card-shaped (`customCardImageSizeOk`); re-encoded as WebP so nothing of
 * the upload but its pixels is stored. Throws `CardImageError`.
 */
export async function prepareCardImage(bytes: Buffer): Promise<{ image: Buffer; mime: string }> {
  if (bytes.length === 0 || bytes.length > CUSTOM_CARD_IMAGE_MAX_BYTES) throw new CardImageError();
  try {
    const options = { limitInputPixels: MAX_INPUT_PIXELS, animated: false, pages: 1 } as const;
    const { format, width, height, pages } = await sharp(bytes, options).metadata();
    if ((format !== 'webp' && format !== 'png') || (pages ?? 1) > 1) throw new CardImageError();
    if (!width || !height || !customCardImageSizeOk(width, height)) throw new CardImageError();
    const image = await sharp(bytes, options).webp({ quality: 82 }).toBuffer();
    return { image, mime: 'image/webp' };
  } catch {
    throw new CardImageError();
  }
}

export const imageCheck = {
  classifyUrl: classifyImageUrl,
  classifyBytes: classifyImageBytes,
};
