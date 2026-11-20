import { parentPort } from 'node:worker_threads';
import { classifyPixels } from './nsfwModel';

/*
 * The classifier worker (ADR-090): owns TensorFlow.js and the model; one job at a time, in order.
 * Message in: `{ id, rgb }`; out: `{ id, predictions }` or `{ id, error }`.
 */

parentPort?.on('message', (job: { id: number; rgb: Uint8Array }) => {
  classifyPixels(job.rgb).then(
    (predictions) => parentPort?.postMessage({ id: job.id, predictions }),
    (error: unknown) => parentPort?.postMessage({ id: job.id, error: String(error) }),
  );
});
