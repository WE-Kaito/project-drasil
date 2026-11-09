import { describe, expect, it, vi } from 'vitest';
import {
  PLAYLISTS,
  RADIO_PREFS_KEY,
  nextIndex,
  parseRadioPrefs,
  playOrder,
  prevIndex,
} from '../../src/sound/playlists';
import { createRadio } from '../../src/sound/radio';
import {
  RADIO_RESUME_KEY,
  RADIO_RESUME_MAX_AGE_MS,
  parseRadioResume,
} from '../../src/sound/radioResume';

class FakeAudio extends EventTarget {
  paused = true;
  ended = false;
  currentTime = 0;
  readyState = 4;
  /** `play()` rejects with this DOMException name while set (autoplay policy). */
  reject: string | null = null;
  volume = 1;
  muted = false;
  preload = '';
  private srcAttr: string | null = null;
  plays = 0;
  get src() {
    return this.srcAttr ?? '';
  }
  set src(value: string) {
    this.srcAttr = value;
    this.currentTime = 0;
  }
  getAttribute(name: string) {
    return name === 'src' ? this.srcAttr : null;
  }
  play() {
    this.plays += 1;
    if (this.reject) return Promise.reject(new DOMException('blocked', this.reject));
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
  /** The track ran out: the browser pauses, then fires `ended`. */
  finish() {
    this.paused = true;
    this.ended = true;
    this.dispatchEvent(new Event('pause'));
    this.dispatchEvent(new Event('ended'));
    this.ended = false;
  }
}

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    data,
  };
}

const sadgatomon = PLAYLISTS[0].tracks;

const T0 = 1_800_000_000_000;

function setup(
  stored: Record<string, string> = {},
  { reject = null as string | null, storage = memoryStorage(stored) } = {},
) {
  let audio: FakeAudio | null = null;
  const clock = { now: T0 };
  const gestures = new EventTarget();
  const createAudio = vi.fn(() => {
    audio = new FakeAudio();
    audio.reject = reject;
    return audio;
  });
  const r = createRadio({
    storage: () => storage,
    createAudio,
    random: () => 0,
    now: () => clock.now,
    gestureTarget: () => gestures,
  });
  return { r, storage, createAudio, audio: () => audio!, clock, gestures };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const resumeEntry = (storage: ReturnType<typeof memoryStorage>) =>
  JSON.parse(storage.data.get(RADIO_RESUME_KEY) ?? 'null');

describe('playlist helpers', () => {
  it('next / previous wrap around (the playlist loops)', () => {
    expect(nextIndex(0, 12)).toBe(1);
    expect(nextIndex(11, 12)).toBe(0);
    expect(prevIndex(0, 12)).toBe(11);
    expect(prevIndex(5, 12)).toBe(4);
    expect(nextIndex(0, 0)).toBe(0);
  });

  it('play order: album order, or a Fisher–Yates permutation when shuffled', () => {
    expect(playOrder(4, false, () => 0)).toEqual([0, 1, 2, 3]);
    const shuffled = playOrder(12, true, () => 0.5);
    expect([...shuffled].sort((a, b) => a - b)).toEqual(Array.from({ length: 12 }, (_, i) => i));
    expect(shuffled).not.toEqual(Array.from({ length: 12 }, (_, i) => i));
  });

  it('only the Sadgatomon playlist, 12 tracks in the legacy order', () => {
    expect(PLAYLISTS.map((p) => p.id)).toEqual(['sadgatomon']);
    expect(sadgatomon).toHaveLength(12);
    expect(sadgatomon[0]!.src).toBe('/music/sadgatomon/avant.mp3');
    expect(sadgatomon[11]!.title).toBe('The Biggest Dreamer');
  });

  it('parses stored prefs field by field with defaults', () => {
    expect(parseRadioPrefs(null)).toEqual({
      playlist: 'sadgatomon',
      volume: 50,
      muted: false,
      shuffle: true,
    });
    expect(parseRadioPrefs('{nope')).toEqual(parseRadioPrefs(null));
    expect(
      parseRadioPrefs(
        JSON.stringify({ playlist: 'bgm', volume: 130, muted: true, shuffle: 'x', playing: true }),
      ),
    ).toEqual({ playlist: 'sadgatomon', volume: 100, muted: true, shuffle: true });
    expect(parseRadioPrefs(JSON.stringify({ volume: 20, shuffle: false }))).toMatchObject({
      volume: 20,
      shuffle: false,
    });
  });
});

describe('radio controller', () => {
  const albumOrder = { [RADIO_PREFS_KEY]: JSON.stringify({ shuffle: false }) };

  it('never creates the audio element before the first play (no autoplay)', () => {
    const { r, createAudio } = setup(albumOrder);
    expect(r.getState().playing).toBe(false);
    expect(r.getState().title).toBe('Avant');
    expect(createAudio).not.toHaveBeenCalled();
  });

  it('play / pause toggle; the volume is the slider × 0.75', async () => {
    const { r, audio } = setup(albumOrder);
    const listener = vi.fn();
    r.subscribe(listener);
    r.toggle();
    expect(r.getState().playing).toBe(true);
    expect(audio().getAttribute('src')).toBe('/music/sadgatomon/avant.mp3');
    expect(audio().volume).toBe(0.375);
    await Promise.resolve();
    r.toggle();
    expect(r.getState().playing).toBe(false);
    expect(audio().paused).toBe(true);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('a finished track plays the next one; after the last the playlist starts over', () => {
    const { r, audio } = setup(albumOrder);
    r.play();
    audio().finish();
    expect(r.getState().title).toBe('Brave Heart');
    expect(r.getState().playing).toBe(true);
    expect(audio().paused).toBe(false);
    for (let i = 0; i < 11; i++) audio().finish();
    expect(r.getState().title).toBe('Avant');
    expect(r.getState().playing).toBe(true);
  });

  it('next / previous wrap; previous more than 7 s in restarts the track (legacy)', () => {
    const { r, audio } = setup(albumOrder);
    r.prev();
    expect(r.getState().title).toBe('The Biggest Dreamer');
    r.next();
    expect(r.getState().title).toBe('Avant');
    r.play();
    audio().currentTime = 30;
    r.prev();
    expect(r.getState().title).toBe('Avant');
    expect(audio().currentTime).toBe(0);
    r.prev();
    expect(r.getState().title).toBe('The Biggest Dreamer');
  });

  it('volume and mute persist (not the playing state); moving the slider unmutes', () => {
    const { r, storage, audio } = setup(albumOrder);
    r.play();
    r.setMuted(true);
    expect(audio().muted).toBe(true);
    r.setVolume(80);
    expect(audio().muted).toBe(false);
    expect(audio().volume).toBeCloseTo(0.6);
    const saved = JSON.parse(storage.data.get(RADIO_PREFS_KEY)!);
    expect(saved).toEqual({ playlist: 'sadgatomon', volume: 80, muted: false, shuffle: false });
    const again = createRadio({
      storage: () => storage,
      createAudio: vi.fn(),
      random: () => 0,
      now: () => T0,
      gestureTarget: () => undefined,
    });
    expect(again.getState()).toMatchObject({ volume: 80, playing: false });
  });

  it('an outside pause (media keys) shows as paused; a track end does not flicker', () => {
    const { r, audio } = setup(albumOrder);
    r.play();
    const listener = vi.fn();
    r.subscribe(listener);
    audio().finish();
    expect(listener.mock.calls.length).toBe(1); // the title change only
    audio().paused = true;
    audio().dispatchEvent(new Event('pause'));
    expect(r.getState().playing).toBe(false);
  });

  it('shuffle on keeps the current track and permutes the rest', () => {
    const { r } = setup(albumOrder);
    r.next();
    r.next();
    expect(r.getState().title).toBe('Break up');
    r.setShuffle(true);
    expect(r.getState()).toMatchObject({ title: 'Break up', position: 0, shuffle: true });
    r.setShuffle(false);
    expect(r.getState()).toMatchObject({ title: 'Break up', position: 2, shuffle: false });
  });
});

describe('resume entry parsing', () => {
  const order = Array.from({ length: 12 }, (_, i) => 11 - i);
  const entry = { playing: true, playlist: 'sadgatomon', order, pos: 3, time: 42.5, savedAt: T0 };
  const raw = (patch: Record<string, unknown> = {}) => JSON.stringify({ ...entry, ...patch });

  it('accepts a fresh playing entry', () => {
    expect(parseRadioResume(raw(), T0 + 1000)).toEqual(entry);
  });

  it('expires after 30 minutes; a slightly future savedAt is tolerated', () => {
    expect(parseRadioResume(raw(), T0 + RADIO_RESUME_MAX_AGE_MS)).not.toBeNull();
    expect(parseRadioResume(raw(), T0 + RADIO_RESUME_MAX_AGE_MS + 1)).toBeNull();
    expect(parseRadioResume(raw(), T0 - 30_000)).not.toBeNull();
    expect(parseRadioResume(raw(), T0 - 120_000)).toBeNull();
  });

  it('rejects paused, broken or inconsistent entries', () => {
    expect(parseRadioResume(null, T0)).toBeNull();
    expect(parseRadioResume('{nope', T0)).toBeNull();
    expect(parseRadioResume(raw({ playing: false }), T0)).toBeNull();
    expect(parseRadioResume(raw({ playlist: 'bgm' }), T0)).toBeNull();
    expect(parseRadioResume(raw({ order: [0, 1, 2] }), T0)).toBeNull();
    expect(parseRadioResume(raw({ order: [...order.slice(1), 1] }), T0)).toBeNull();
    expect(parseRadioResume(raw({ pos: 12 }), T0)).toBeNull();
    expect(parseRadioResume(raw({ pos: 1.5 }), T0)).toBeNull();
    expect(parseRadioResume(raw({ time: -1 }), T0)).toBeNull();
    expect(parseRadioResume(raw({ time: 'x' }), T0)).toBeNull();
    expect(parseRadioResume(raw({ savedAt: null }), T0)).toBeNull();
  });
});

describe('radio resume', () => {
  const albumOrder = { [RADIO_PREFS_KEY]: JSON.stringify({ shuffle: false }) };

  it('saves on play / track change / pause, throttled timeupdate and persist()', () => {
    const { r, storage, audio, clock } = setup(albumOrder);
    r.play();
    expect(resumeEntry(storage)).toMatchObject({ playing: true, pos: 0, time: 0, savedAt: T0 });
    audio().currentTime = 3;
    clock.now = T0 + 4000;
    audio().dispatchEvent(new Event('timeupdate'));
    expect(resumeEntry(storage).time).toBe(0); // < 5 s since the last save
    clock.now = T0 + 5000;
    audio().dispatchEvent(new Event('timeupdate'));
    expect(resumeEntry(storage)).toMatchObject({ time: 3, savedAt: T0 + 5000 });
    audio().currentTime = 4.2;
    r.persist();
    expect(resumeEntry(storage).time).toBe(4.2);
    r.next();
    expect(resumeEntry(storage)).toMatchObject({ playing: true, pos: 1, time: 0 });
    r.pause();
    expect(resumeEntry(storage).playing).toBe(false);
    audio().currentTime = 9;
    r.persist(); // paused: nothing to save
    expect(resumeEntry(storage).time).toBe(0);
  });

  it('a reload within 30 minutes resumes the same track at the saved second', async () => {
    const first = setup({ [RADIO_PREFS_KEY]: JSON.stringify({ shuffle: true }) });
    first.r.play();
    first.r.next();
    first.audio().currentTime = 61.5;
    first.r.persist();
    const saved = resumeEntry(first.storage);
    expect(saved.order).toHaveLength(12);

    const again = setup({}, { storage: first.storage });
    again.clock.now = T0 + 29 * 60 * 1000;
    expect(again.r.getState().playing).toBe(false);
    again.r.resume();
    expect(again.r.getState().position).toBe(1);
    expect(again.r.getState().title).toBe(first.r.getState().title);
    expect(again.audio().currentTime).toBe(61.5);
    expect(again.audio().plays).toBe(1);
    expect(again.r.getState().playing).toBe(false); // the badge waits for play() to resolve
    await flush();
    expect(again.r.getState().playing).toBe(true);
    expect(resumeEntry(again.storage)).toMatchObject({ playing: true, time: 61.5, pos: 1 });
    again.r.resume(); // once per page load
    expect(again.audio().plays).toBe(1);
  });

  it('autoplay blocked: retries on the first gesture, then plays', async () => {
    const first = setup(albumOrder);
    first.r.play();
    first.audio().currentTime = 20;
    first.r.persist();

    const again = setup({}, { storage: first.storage, reject: 'NotAllowedError' });
    again.r.resume();
    await flush();
    expect(again.r.getState().playing).toBe(false);
    // the stored entry survives the blocked attempt
    expect(resumeEntry(again.storage)).toMatchObject({ playing: true, time: 20 });
    again.audio().reject = null;
    again.audio().currentTime = 0;
    again.gestures.dispatchEvent(new Event('pointerdown'));
    expect(again.audio().currentTime).toBe(20);
    await flush();
    expect(again.r.getState().playing).toBe(true);
    again.gestures.dispatchEvent(new Event('keydown')); // one-shot: disarmed
    expect(again.audio().plays).toBe(2);
  });

  it('a gesture that is still not enough re-arms the listener', async () => {
    const first = setup(albumOrder);
    first.r.play();
    first.r.persist();
    const again = setup({}, { storage: first.storage, reject: 'NotAllowedError' });
    again.r.resume();
    await flush();
    again.gestures.dispatchEvent(new Event('pointerdown'));
    await flush();
    again.audio().reject = null;
    again.gestures.dispatchEvent(new Event('pointerup'));
    await flush();
    expect(again.audio().plays).toBe(3);
    expect(again.r.getState().playing).toBe(true);
  });

  it('pausing (logout) while waiting for a gesture clears the resume flag', async () => {
    const first = setup(albumOrder);
    first.r.play();
    first.r.persist();
    const again = setup({}, { storage: first.storage, reject: 'NotAllowedError' });
    again.r.resume();
    await flush();
    again.r.pause();
    expect(resumeEntry(again.storage).playing).toBe(false);
    again.audio().reject = null;
    again.gestures.dispatchEvent(new Event('pointerdown'));
    await flush();
    expect(again.r.getState().playing).toBe(false);
  });

  it('no resume: expired, paused before reload, or a fresh visit', () => {
    const first = setup(albumOrder);
    first.r.play();
    first.r.persist();
    const expired = setup({}, { storage: first.storage });
    expired.clock.now = T0 + RADIO_RESUME_MAX_AGE_MS + 1;
    expired.r.resume();
    expect(expired.createAudio).not.toHaveBeenCalled();

    first.r.pause();
    const paused = setup({}, { storage: first.storage });
    paused.r.resume();
    expect(paused.createAudio).not.toHaveBeenCalled();

    const fresh = setup(albumOrder);
    fresh.r.resume();
    expect(fresh.createAudio).not.toHaveBeenCalled();
  });

  it('logout pause clears the flag even when nothing played on this page', () => {
    const first = setup(albumOrder);
    first.r.play();
    first.r.persist();
    const again = setup({}, { storage: first.storage });
    again.r.pause();
    expect(resumeEntry(again.storage).playing).toBe(false);
  });
});
