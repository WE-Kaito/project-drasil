/**
 * Radio resume state (human request 2026-11-09, ADR-077 note): what a reload needs to carry on
 * seamlessly — playing flag, playlist, play order (the shuffled permutation itself, not a seed),
 * position in that order, the playback second and when it was saved. Stored as JSON under its own
 * key, apart from the prefs (`drasil.radio`), so a broken resume entry never resets the volume.
 *
 * Pure helpers only; `radio.ts` decides when to save.
 */
import { findPlaylist, type PlaylistId } from './playlists';

export const RADIO_RESUME_KEY = 'drasil.radioResume';

/** A resume entry older than this is ignored (no music blasting days later). */
export const RADIO_RESUME_MAX_AGE_MS = 30 * 60 * 1000;

/** Saved at most this often from `timeupdate` while playing (no timers). */
export const RADIO_RESUME_SAVE_EVERY_MS = 5000;

/** A `savedAt` this far in the future still counts (clock adjustments between tabs). */
const FUTURE_TOLERANCE_MS = 60 * 1000;

export interface RadioResume {
  playing: boolean;
  playlist: PlaylistId;
  /** Play order: a permutation of the playlist's track indices. */
  order: number[];
  /** Position in `order` (0-based). */
  pos: number;
  /** Playback position in seconds. */
  time: number;
  /** Epoch ms of the save. */
  savedAt: number;
}

function isPermutation(order: unknown, length: number): order is number[] {
  if (!Array.isArray(order) || order.length !== length) return false;
  const seen = new Set<number>();
  for (const i of order) {
    if (!Number.isInteger(i) || i < 0 || i >= length || seen.has(i)) return false;
    seen.add(i);
  }
  return true;
}

/**
 * The stored entry if it should resume playback now: valid JSON, `playing` true, a known
 * playlist with a matching permutation, an in-range position, a finite non-negative second and a
 * `savedAt` within the last 30 minutes. Anything else → `null` (start fresh, never autoplay).
 */
export function parseRadioResume(raw: string | null | undefined, now: number): RadioResume | null {
  let data: unknown;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
  if (data === null || typeof data !== 'object') return null;
  const o = data as Record<string, unknown>;
  if (o.playing !== true) return null;
  if (typeof o.playlist !== 'string') return null;
  const playlist = findPlaylist(o.playlist);
  if (!playlist) return null;
  if (!isPermutation(o.order, playlist.tracks.length)) return null;
  const { pos, time, savedAt } = o;
  if (typeof pos !== 'number' || !Number.isInteger(pos) || pos < 0 || pos >= o.order.length) {
    return null;
  }
  if (typeof time !== 'number' || !Number.isFinite(time) || time < 0) return null;
  if (typeof savedAt !== 'number' || !Number.isFinite(savedAt)) return null;
  const age = now - savedAt;
  if (age > RADIO_RESUME_MAX_AGE_MS || age < -FUTURE_TOLERANCE_MS) return null;
  return {
    playing: true,
    playlist: playlist.id as PlaylistId,
    order: [...o.order],
    pos,
    time,
    savedAt,
  };
}
