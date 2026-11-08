/**
 * Radio playlists (ADR-077). Only the legacy "@SadGatomon Lo-Fi Covers" list for now (human
 * 2026-11-08); the legacy "Project Drasil BGM" list is not ported. The files are the legacy
 * `assets/music/sad_gatomon_lofi/*.mp3`, copied verbatim to `public/music/sadgatomon/` under
 * URL-safe names; the order is the legacy `sadgatomonPlaylist` array.
 */
import { DEFAULT_MUSIC_VOLUME, clampPercent } from './volume';

export interface Track {
  title: string;
  src: string;
}

export interface Playlist {
  id: string;
  label: string;
  tracks: readonly Track[];
}

const sadgatomon = (file: string, title: string): Track => ({
  title,
  src: `/music/sadgatomon/${file}.mp3`,
});

export const PLAYLISTS = [
  {
    id: 'sadgatomon',
    label: 'SadGatomon · Lo-Fi Covers',
    tracks: [
      sadgatomon('avant', 'Avant'),
      sadgatomon('brave-heart', 'Brave Heart'),
      sadgatomon('break-up', 'Break up'),
      sadgatomon('butter-fly', 'Butter-Fly'),
      sadgatomon('digimon-survive-main-theme', 'Digimon Survive – Main Theme'),
      sadgatomon('night-time-in-file-city', 'Digimon World – Night Time in File City'),
      sadgatomon('evo', 'EVO'),
      sadgatomon('fire', 'Fire'),
      sadgatomon('namida-no-yukue', 'Namida no Yukue'),
      sadgatomon('shouri-zen-no-theme', 'Shouri Zen no Theme'),
      sadgatomon('target', 'Target'),
      sadgatomon('the-biggest-dreamer', 'The Biggest Dreamer'),
    ],
  },
] as const satisfies readonly Playlist[];

export type PlaylistId = (typeof PLAYLISTS)[number]['id'];

export const DEFAULT_PLAYLIST: PlaylistId = 'sadgatomon';

export function findPlaylist(id: string): Playlist | undefined {
  return PLAYLISTS.find((p) => p.id === id);
}

/** Index after `index` in a list of `length`, wrapping to the start (the playlist loops). */
export function nextIndex(index: number, length: number): number {
  if (length <= 0) return 0;
  return (((index + 1) % length) + length) % length;
}

/** Index before `index`, wrapping to the end. */
export function prevIndex(index: number, length: number): number {
  if (length <= 0) return 0;
  return (((index - 1) % length) + length) % length;
}

/** Legacy `prevSong`: more than 7 s into a track, "previous" restarts it instead. */
export const RESTART_AFTER_S = 7;

/**
 * Play order: `0..length-1`, Fisher–Yates shuffled with `random` (0 ≤ r < 1) when `shuffle` is on
 * (legacy shuffled every playlist it set).
 */
export function playOrder(length: number, shuffle: boolean, random: () => number): number[] {
  const order = Array.from({ length }, (_, i) => i);
  if (!shuffle) return order;
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
}

export interface RadioPrefs {
  playlist: PlaylistId;
  /** 0–100. */
  volume: number;
  muted: boolean;
  shuffle: boolean;
}

export const RADIO_PREFS_KEY = 'drasil.radio';

export const DEFAULT_RADIO_PREFS: RadioPrefs = {
  playlist: DEFAULT_PLAYLIST,
  volume: DEFAULT_MUSIC_VOLUME,
  muted: false,
  shuffle: true,
};

/** Stored radio prefs (JSON); each missing / invalid field falls back to its default. */
export function parseRadioPrefs(raw: string | null | undefined): RadioPrefs {
  let data: unknown = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    data = null;
  }
  const o = data !== null && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  const playlist =
    typeof o.playlist === 'string' && findPlaylist(o.playlist)
      ? (o.playlist as PlaylistId)
      : DEFAULT_RADIO_PREFS.playlist;
  return {
    playlist,
    volume:
      typeof o.volume === 'number'
        ? clampPercent(o.volume, DEFAULT_MUSIC_VOLUME)
        : DEFAULT_RADIO_PREFS.volume,
    muted: typeof o.muted === 'boolean' ? o.muted : DEFAULT_RADIO_PREFS.muted,
    shuffle: typeof o.shuffle === 'boolean' ? o.shuffle : DEFAULT_RADIO_PREFS.shuffle,
  };
}
