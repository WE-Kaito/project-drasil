/** Edge of the NSFWJS model's square input; the decoder resizes to it (ADR-090). Own module: the
 * main thread must not import TensorFlow.js (it lives in the classifier worker only). */
export const MODEL_INPUT = 224;
