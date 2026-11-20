import type { NsfwPrediction } from '@drasil/shared';
import * as tf from '@tensorflow/tfjs';
import { load, type NSFWJS } from 'nsfwjs';
import { MODEL_INPUT } from './modelInput';

/*
 * NSFWJS on the pure-JS TensorFlow.js CPU backend (ADR-090; no tfjs-node native build). The
 * MobileNetV2 model ships inside the nsfwjs package (no CDN fetch). Runs in the classifier worker
 * (`nsfwWorker.ts`) so inference never blocks the rooms' event loop; the smoke test calls it
 * directly.
 */

let model: Promise<NSFWJS> | null = null;

/** Loads the bundled model once (lazy); a failed load is retried on the next call. */
export function loadNsfwModel(): Promise<NSFWJS> {
  if (!model) {
    model = (async () => {
      await tf.setBackend('cpu');
      await tf.ready();
      return load('MobileNetV2');
    })();
    model.catch(() => {
      model = null;
    });
  }
  return model;
}

/** Classifies `MODEL_INPUT`² RGB pixels (row-major, 3 bytes each); most likely class first. */
export async function classifyPixels(rgb: Uint8Array): Promise<NsfwPrediction[]> {
  const nsfw = await loadNsfwModel();
  const input = tf.tensor3d(rgb, [MODEL_INPUT, MODEL_INPUT, 3], 'int32');
  try {
    const predictions = await nsfw.classify(input, 5);
    return predictions.map((p) => ({
      className: p.className as NsfwPrediction['className'],
      probability: p.probability,
    }));
  } finally {
    input.dispose();
  }
}
