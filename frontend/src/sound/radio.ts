/**
 * The radio (legacy SoundBar music player, human 2026-11-08, ADR-077): one `HTMLAudioElement`
 * outside React, a module singleton, so playback survives every route change (board included).
 * The element is created on the first play (a user gesture; never autoplays on load). A finished
 * track advances to the next one and the playlist loops. Volume / mute / playlist / shuffle are
 * remembered in `localStorage` (`drasil.radio`).
 *
 * Resume across reloads (human 2026-11-09): while playing, `drasil.radioResume` holds the playing
 * flag, play order, position and playback second (`radioResume.ts`). It is written on every
 * play / pause / track change, from `timeupdate` at most every 5 s, and on pagehide /
 * beforeunload / visibilitychange→hidden (`persist`). `resume()` (called once by the mounted radio
 * button, so never on the login page) restarts the same track at exactly the saved second when
 * the entry is at most 30 minutes old; if the browser blocks `play()` without a gesture
 * (NotAllowedError) it retries on the first pointer / key / touch activation anywhere. Pausing
 * (also on logout) saves `playing: false`; without a fresh entry the radio never autoplays.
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
import {
  RADIO_RESUME_KEY,
  RADIO_RESUME_SAVE_EVERY_MS,
  parseRadioResume,
  type RadioResume,
} from './radioResume';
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
  readonly readyState: number;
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
  /** Saves the resume entry now if playing (page lifecycle events). */
  persist(): void;
  /** Resumes a fresh saved session once per page load (no-op afterwards / without one). */
  resume(): void;
}

export interface RadioDeps {
  storage: () => Storage | undefined;
  createAudio: () => RadioAudio;
  random: () => number;
  /** Epoch ms (resume `savedAt` / expiry). */
  now: () => number;
  /** Where the one-shot "first gesture" listeners go when autoplay is blocked (the document). */
  gestureTarget: () => EventTarget | undefined;
}

/** Events that grant user activation (touchstart / touch pointerdown do not). */
const GESTURE_EVENTS = ['pointerdown', 'pointerup', 'keydown', 'touchend', 'click'] as const;

/** `HTMLMediaElement.HAVE_METADATA`: below it a seek must wait for `loadedmetadata`. */
const HAVE_METADATA = 1;

export function createRadio({
  storage,
  createAudio,
  random,
  now,
  gestureTarget,
}: RadioDeps): Radio {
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
  /** A saved session is being resumed (play in flight or waiting for a gesture): no saves. */
  let resumePending = false;
  let resumeRan = false;
  let lastResumeSave = Number.NEGATIVE_INFINITY;
  let disarmGesture: (() => void) | null = null;

  const track = (): Track | undefined => tracksOf(prefs.playlist)[order[pos] ?? 0];

  const snapshot = (playing: boolean): RadioState => ({
    ...prefs,
    playing,
    title: track()?.title ?? '',
    position: pos,
    count: order.length,
  });
  let state = snapshot(false);

  const writeResume = (playing: boolean) => {
    if (resumePending) return;
    const entry: RadioResume = {
      playing,
      playlist: prefs.playlist,
      order,
      pos,
      time: audio?.currentTime ?? 0,
      savedAt: now(),
    };
    lastResumeSave = entry.savedAt;
    try {
      storage()?.setItem(RADIO_RESUME_KEY, JSON.stringify(entry));
    } catch {
      // Blocked storage: no resume after a reload.
    }
  };

  const emit = (playing = state.playing) => {
    const prev = state;
    state = snapshot(playing);
    if (
      (prev.playing || state.playing) &&
      (prev.playing !== state.playing ||
        prev.position !== state.position ||
        prev.playlist !== state.playlist ||
        prev.shuffle !== state.shuffle)
    ) {
      writeResume(state.playing);
    }
    for (const listener of listeners) listener();
  };

  /** Drops a pending resume (the user took over); the stored entry becomes `playing: false`. */
  const cancelResume = () => {
    if (!resumePending) return;
    resumePending = false;
    disarmGesture?.();
    disarmGesture = null;
    writeResume(false);
  };

  const seek = (a: RadioAudio, time: number) => {
    try {
      a.currentTime = time;
    } catch {
      // Not seekable yet: `loadedmetadata` below retries.
    }
    if (a.readyState < HAVE_METADATA) {
      a.addEventListener(
        'loadedmetadata',
        () => {
          if (resumePending || state.playing) a.currentTime = time;
        },
        { once: true },
      );
    }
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
    a.addEventListener('timeupdate', () => {
      if (state.playing && now() - lastResumeSave >= RADIO_RESUME_SAVE_EVERY_MS) writeResume(true);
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

  const armGesture = (time: number) => {
    const target = gestureTarget();
    if (disarmGesture || !target) return;
    const onGesture = () => {
      disarmGesture?.();
      disarmGesture = null;
      attemptResume(time);
    };
    const options = { capture: true, passive: true } as const;
    for (const type of GESTURE_EVENTS) target.addEventListener(type, onGesture, options);
    disarmGesture = () => {
      for (const type of GESTURE_EVENTS) target.removeEventListener(type, onGesture, options);
    };
  };

  /** Plays the restored track from `time`; the badge shows only once `play()` resolved. */
  const attemptResume = (time: number) => {
    if (!resumePending) return;
    const a = ensureAudio();
    load();
    applyVolume();
    seek(a, time);
    let result: Promise<void> | undefined;
    try {
      result = a.play();
    } catch {
      armGesture(time);
      return;
    }
    void Promise.resolve(result).then(
      () => {
        if (!resumePending) return;
        resumePending = false;
        failures = 0;
        emit(true);
      },
      (error: unknown) => {
        if (!resumePending) return;
        if (error instanceof DOMException && error.name === 'NotAllowedError') {
          // Autoplay blocked: try again on the first user gesture anywhere.
          armGesture(time);
          return;
        }
        console.debug('[radio] resume failed', error);
        resumePending = false;
      },
    );
  };

  const radio: Radio = {
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getState: () => state,
    play() {
      cancelResume();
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
      cancelResume();
      audio?.pause();
      // Always clears the resume flag (logout pauses too).
      if (state.playing) emit(false);
      else writeResume(false);
    },
    toggle() {
      if (state.playing) radio.pause();
      else radio.play();
    },
    next() {
      cancelResume();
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
      cancelResume();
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
      cancelResume();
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
      cancelResume();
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
    persist() {
      if (state.playing) writeResume(true);
    },
    resume() {
      if (resumeRan) return;
      resumeRan = true;
      if (state.playing) return;
      let saved: RadioResume | null;
      try {
        saved = parseRadioResume(storage()?.getItem(RADIO_RESUME_KEY), now());
      } catch {
        saved = null;
      }
      if (!saved || saved.playlist !== prefs.playlist) return;
      order = saved.order;
      pos = saved.pos;
      resumePending = true;
      emit(); // the restored title / position
      attemptResume(saved.time);
    },
  };
  return radio;
}

const pageGlobals = globalThis as unknown as {
  addEventListener?: (type: string, listener: () => void) => void;
  document?: EventTarget & { visibilityState: string };
};

export const radio = createRadio({
  storage: () => globalThis.localStorage,
  createAudio: () => new (globalThis as unknown as { Audio: new () => RadioAudio }).Audio(),
  random: Math.random,
  now: Date.now,
  gestureTarget: () => pageGlobals.document,
});

// Page lifecycle saves (no React): the last moment before a reload / tab close / app switch.
{
  const { document } = pageGlobals;
  if (pageGlobals.addEventListener && document) {
    const persist = () => radio.persist();
    pageGlobals.addEventListener('pagehide', persist);
    pageGlobals.addEventListener('beforeunload', persist);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') persist();
    });
  }
}
