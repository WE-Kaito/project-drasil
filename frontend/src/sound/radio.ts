/**
 * The radio (legacy SoundBar music player, human 2026-11-08, ADR-077): one `HTMLAudioElement`
 * outside React, a module singleton, so playback survives every route change (board included).
 * The element is created on the first play (a user gesture; never autoplays on load). A finished
 * track advances to the next one and the playlist loops. Volume / mute / playlist / shuffle are
 * remembered in `localStorage` (`drasil.radio`), the playing state is not.
 *
 * External store (`useSyncExternalStore`): the state only changes on user actions and track
 * changes (no time / progress updates), so nothing renders per frame.
 *
 * Legacy behaviour kept: the element volume is the slider × 0.75 (`musicElementVolume`); a
 * playlist plays shuffled (here a toggle, on by default); "previous" more than 7 s into a track
 * restarts it.
 */
import {
  DEFAULT_RADIO_PREFS,
  RADIO_PREFS_KEY,
  RESTART_AFTER_S,
  findPlaylist,
  nextIndex,
  parseRadioPrefs,
  playOrder,
  prevIndex,
  type PlaylistId,
  type RadioPrefs,
  type Track,
} from './playlists';
import { clampPercent, musicElementVolume } from './volume';

export interface RadioState extends RadioPrefs {
  playing: boolean;
  /** Title of the current track. */
  title: string;
  /** Position in the playlist's play order (0-based) and its length, for the "3 / 12" hint. */
  position: number;
  count: number;
}

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

/** The part of `HTMLAudioElement` the radio uses (a fake in unit tests). */
export interface RadioAudio extends EventTarget {
  src: string;
  preload: string;
  volume: number;
  muted: boolean;
  currentTime: number;
  readonly paused: boolean;
  readonly ended: boolean;
  getAttribute(name: string): string | null;
  play(): Promise<void>;
  pause(): void;
}

export interface Radio {
  subscribe(listener: () => void): () => void;
  getState(): RadioState;
  play(): void;
  pause(): void;
  toggle(): void;
  next(): void;
  prev(): void;
  setVolume(percent: number): void;
  setMuted(muted: boolean): void;
  setPlaylist(id: PlaylistId): void;
  setShuffle(shuffle: boolean): void;
}

export interface RadioDeps {
  storage: () => Storage | undefined;
  createAudio: () => RadioAudio;
  random: () => number;
}

export function createRadio({ storage, createAudio, random }: RadioDeps): Radio {
  const listeners = new Set<() => void>();
  let prefs: RadioPrefs;
  try {
    prefs = parseRadioPrefs(storage()?.getItem(RADIO_PREFS_KEY));
  } catch {
    prefs = DEFAULT_RADIO_PREFS;
  }
  const tracksOf = (id: PlaylistId): readonly Track[] => findPlaylist(id)?.tracks ?? [];
  let order = playOrder(tracksOf(prefs.playlist).length, prefs.shuffle, random);
  let pos = 0;
  let audio: RadioAudio | null = null;
  /** Failed loads in a row; stops skipping once every track failed. */
  let failures = 0;

  const track = (): Track | undefined => tracksOf(prefs.playlist)[order[pos] ?? 0];

  const snapshot = (playing: boolean): RadioState => ({
    ...prefs,
    playing,
    title: track()?.title ?? '',
    position: pos,
    count: order.length,
  });
  let state = snapshot(false);

  const emit = (playing = state.playing) => {
    state = snapshot(playing);
    for (const listener of listeners) listener();
  };

  const save = () => {
    try {
      storage()?.setItem(RADIO_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Private mode / blocked storage: the choice lasts for this page only.
    }
  };

  const applyVolume = () => {
    if (!audio) return;
    audio.volume = musicElementVolume(prefs.volume);
    audio.muted = prefs.muted;
  };

  /** Points the element at the current track (only when it changed: keeps the play position). */
  const load = () => {
    const src = track()?.src;
    if (!audio || !src) return;
    if (audio.getAttribute('src') !== src) audio.src = src;
  };

  const ensureAudio = (): RadioAudio => {
    if (audio) return audio;
    const a = createAudio();
    a.preload = 'auto';
    a.addEventListener('ended', () => {
      // The playlist loops: after the last track the first one plays again.
      pos = nextIndex(pos, order.length);
      load();
      radio.play();
    });
    a.addEventListener('pause', () => {
      // An outside pause (media keys, OS); the end of a track is handled by `ended`.
      if (!a.ended && state.playing) emit(false);
    });
    a.addEventListener('error', () => {
      if (!state.playing) return;
      failures += 1;
      if (failures >= order.length) {
        failures = 0;
        emit(false);
        return;
      }
      pos = nextIndex(pos, order.length);
      load();
      radio.play();
    });
    audio = a;
    applyVolume();
    return a;
  };

  const radio: Radio = {
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getState: () => state,
    play() {
      const a = ensureAudio();
      load();
      applyVolume();
      let result: Promise<void> | undefined;
      try {
        result = a.play();
      } catch {
        emit(false);
        return;
      }
      // Optimistic: the button flips at once (and a new title shows); a rejected play (blocked,
      // no source) flips back.
      emit(true);
      void Promise.resolve(result).then(
        () => {
          failures = 0;
        },
        (error: unknown) => {
          // A newer `src` / `play()` superseded this one: that call decides.
          if (error instanceof DOMException && error.name === 'AbortError') return;
          console.debug('[radio] play failed', error);
          if (a.paused) emit(false);
        },
      );
    },
    pause() {
      audio?.pause();
      if (state.playing) emit(false);
    },
    toggle() {
      if (state.playing) radio.pause();
      else radio.play();
    },
    next() {
      pos = nextIndex(pos, order.length);
      load();
      if (state.playing) radio.play();
      else emit();
    },
    prev() {
      if (audio && state.playing && audio.currentTime > RESTART_AFTER_S) {
        audio.currentTime = 0;
        return;
      }
      pos = prevIndex(pos, order.length);
      load();
      if (state.playing) radio.play();
      else emit();
    },
    setVolume(percent) {
      const volume = clampPercent(percent, prefs.volume);
      if (volume === prefs.volume) return;
      // Dragging the slider up from 0 unmutes, like most players.
      prefs = { ...prefs, volume, muted: volume === 0 ? prefs.muted : false };
      applyVolume();
      save();
      emit();
    },
    setMuted(muted) {
      if (muted === prefs.muted) return;
      prefs = { ...prefs, muted };
      applyVolume();
      save();
      emit();
    },
    setPlaylist(id) {
      if (id === prefs.playlist || !findPlaylist(id)) return;
      prefs = { ...prefs, playlist: id };
      order = playOrder(tracksOf(id).length, prefs.shuffle, random);
      pos = 0;
      save();
      load();
      if (state.playing) radio.play();
      else emit();
    },
    setShuffle(shuffle) {
      if (shuffle === prefs.shuffle) return;
      const current = order[pos] ?? 0;
      prefs = { ...prefs, shuffle };
      // The current track stays current: off → album order from it on; on → a fresh shuffle
      // with it in front.
      if (shuffle) {
        order = [current, ...playOrder(order.length, true, random).filter((i) => i !== current)];
        pos = 0;
      } else {
        order = playOrder(order.length, false, random);
        pos = current;
      }
      save();
      emit();
    },
  };
  return radio;
}

export const radio = createRadio({
  storage: () => globalThis.localStorage,
  createAudio: () => new (globalThis as unknown as { Audio: new () => RadioAudio }).Audio(),
  random: Math.random,
});
