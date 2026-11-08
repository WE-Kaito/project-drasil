/**
 * Sound effect playback, outside React (ADR-051). Web Audio: one `AudioContext`, each file fetched
 * and decoded once (lazily, `decodeAudioData` runs off the main thread), every play a fresh
 * fire-and-forget `AudioBufferSourceNode` → `GainNode`, so plays overlap freely like the legacy
 * `new Audio(src).play()`. The gain is the sound's own volume × the SFX slider factor
 * (`sfxGainFactor`, read at play time; ADR-077). The context is created / resumed on a user
 * gesture (autoplay policy): the first pointer / key press while the volume is above 0, or the
 * volume slider itself. Plays
 * before that are dropped, as the browser would drop them. A sound that is still loading plays
 * once decoded (legacy `canplay`), unless it would be more than `STALE_MS` late.
 *
 * Automated browsers (`navigator.webdriver`, i.e. Playwright) never make a sound and never create
 * an `AudioContext`; each play that would have happened is recorded in
 * `globalThis.__drasilSfx.played` instead. A test opts into real audio by setting
 * `globalThis.__drasilSfxAudio = true` before the app loads.
 */
import { SOUNDS, SOUND_IDS, soundUrl, type SoundId } from './sounds';
import { sfxSettings } from './sfxSettings';
import { sfxGainFactor } from './volume';

const STALE_MS = 1000;

interface SfxTestHook {
  played: SoundId[];
}

const g = globalThis as typeof globalThis & {
  __drasilSfx?: SfxTestHook;
  __drasilSfxAudio?: boolean;
  webkitAudioContext?: typeof AudioContext;
};

const automated = typeof navigator !== 'undefined' && navigator.webdriver === true;
const hook: SfxTestHook | null = automated ? (g.__drasilSfx ??= { played: [] }) : null;
const audible = () => !automated || g.__drasilSfxAudio === true;

let ctx: AudioContext | null = null;
const buffers = new Map<SoundId, AudioBuffer>();
const loading = new Map<SoundId, Promise<AudioBuffer | null>>();
/** Nesting depth of `silenced()`: plays inside it are dropped (the game start burst). */
let silence = 0;

function context(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor = g.AudioContext ?? g.webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
  } catch {
    return null;
  }
  return ctx;
}

function load(c: AudioContext, id: SoundId): Promise<AudioBuffer | null> {
  const ready = buffers.get(id);
  if (ready) return Promise.resolve(ready);
  let pending = loading.get(id);
  if (!pending) {
    pending = fetch(soundUrl(id))
      .then((res) => {
        if (!res.ok) throw new Error(`${res.status}`);
        return res.arrayBuffer();
      })
      .then((data) => c.decodeAudioData(data))
      .then((buffer) => {
        buffers.set(id, buffer);
        return buffer;
      })
      .catch((error: unknown) => {
        console.debug('[sfx] could not load', id, error);
        return null;
      })
      .finally(() => loading.delete(id));
    loading.set(id, pending);
  }
  return pending;
}

function start(c: AudioContext, buffer: AudioBuffer, id: SoundId) {
  const { volume, delayMs = 0 }: { volume: number; delayMs?: number } = SOUNDS[id];
  const source = c.createBufferSource();
  source.buffer = buffer;
  const gain = c.createGain();
  // The slider (ADR-077): × 1 at the 80 % default, so 80 % is exactly the pre-slider level; a
  // GainNode may go above 1, so 100 % is louder (× 1.25).
  gain.gain.value = volume * sfxGainFactor(sfxSettings.getVolume());
  source.connect(gain).connect(c.destination);
  source.onended = () => gain.disconnect();
  source.start(c.currentTime + delayMs / 1000);
}

/** Fetches and decodes every sound one after another in idle time (no burst of decodes). */
let warmed = false;
function warm(c: AudioContext) {
  if (warmed) return;
  warmed = true;
  const idle = (run: () => void) =>
    'requestIdleCallback' in g
      ? g.requestIdleCallback(run, { timeout: 2000 })
      : setTimeout(run, 50);
  let i = 0;
  const step = () => {
    const id = SOUND_IDS[i++];
    if (!id) return;
    void load(c, id).then(() => idle(step));
  };
  idle(step);
}

/**
 * Creates / resumes the audio context. Call it from a user gesture (the toggle does); the module
 * also calls it on every pointer / key press until the context runs.
 */
export function unlockSfx() {
  if (!audible() || !sfxSettings.getEnabled()) return;
  const c = context();
  if (!c) return;
  if (c.state === 'suspended') void c.resume().catch(() => {});
  warm(c);
}

if (typeof window !== 'undefined' && audible()) {
  const GESTURES = ['pointerdown', 'keydown', 'touchend'] as const;
  const onGesture = () => {
    unlockSfx();
    if (ctx?.state === 'running') {
      for (const type of GESTURES) window.removeEventListener(type, onGesture, true);
    }
  };
  for (const type of GESTURES) window.addEventListener(type, onGesture, true);
}

/** Plays one sound effect (no-op while SFX are off). Fire and forget; never throws. */
export function playSfx(id: SoundId) {
  if (silence > 0 || !sfxSettings.getEnabled()) return;
  hook?.played.push(id);
  if (!audible()) return;
  const c = ctx;
  // No context yet: no gesture since SFX were turned on; the browser would block the play.
  if (!c || c.state === 'closed') return;
  if (c.state === 'suspended') void c.resume().catch(() => {});
  const buffer = buffers.get(id);
  if (buffer) {
    start(c, buffer, id);
    return;
  }
  const asked = performance.now();
  void load(c, id).then((loaded) => {
    if (loaded && performance.now() - asked <= STALE_MS) start(c, loaded, id);
  });
}

/** Runs `fn` with every sound dropped (the game start burst, snapshots). */
export function silenced<T>(fn: () => T): T {
  silence += 1;
  try {
    return fn();
  } finally {
    silence -= 1;
  }
}
