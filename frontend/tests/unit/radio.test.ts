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

class FakeAudio extends EventTarget {
  paused = true;
  ended = false;
  currentTime = 0;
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

function setup(stored: Record<string, string> = {}) {
  const storage = memoryStorage(stored);
  let audio: FakeAudio | null = null;
  const createAudio = vi.fn(() => (audio = new FakeAudio()));
  const r = createRadio({
    storage: () => storage,
    createAudio,
    random: () => 0,
  });
  return { r, storage, createAudio, audio: () => audio! };
}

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
    const again = createRadio({ storage: () => storage, createAudio: vi.fn(), random: () => 0 });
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
