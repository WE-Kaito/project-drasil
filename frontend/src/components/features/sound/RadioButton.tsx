import {
  faBackwardStep,
  faForwardStep,
  faMusic,
  faPause,
  faPlay,
  faRadio,
  faShuffle,
  faVolumeHigh,
  faVolumeXmark,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useSyncExternalStore } from 'react';
import { cn } from '@/lib/utils';
import { PLAYLISTS, type PlaylistId } from '../../../sound/playlists';
import { radio } from '../../../sound/radio';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassRangeSlider } from '../../atoms/GlassRangeSlider';
import { IconButton } from '../../atoms/IconButton';
import { GlassDropdown } from '../../molecules/GlassDropdown';
import { SoundPopover, useSoundPopover } from './SoundPopover';

const PLAYLIST_GROUPS = [
  { label: 'Playlists', options: PLAYLISTS.map((p) => ({ value: p.id, label: p.label })) },
];

/**
 * The radio (legacy SoundBar music player, human 2026-11-08, ADR-077): a `faRadio` button that
 * opens a glass popover with the player controls (shuffle, previous, play / pause, next), the
 * current title, the playlist select and a volume slider with a mute button. Playback lives in
 * `sound/radio.ts` (outside React) and keeps going across pages. While it plays, a small neon
 * `faMusic` note glows in the button's top-right corner. The first mounted button resumes a saved
 * session after a reload (`radio.resume()`, once per page load; never on the login page).
 */
export function RadioButton({ className }: { className?: string }) {
  // Only what the button shows: volume / track changes re-render the popover body, not this
  // button in the header (human 2026-11-14).
  const playing = useSyncExternalStore(radio.subscribe, getPlaying);
  const title = useSyncExternalStore(radio.subscribe, getTitle);
  const popover = useSoundPopover();
  useEffect(() => radio.resume(), []);

  return (
    <>
      {/* Positioned against this untransformed wrapper: the button's hover lift / press scale must
          not move the open menu. */}
      <span ref={popover.refs.setPositionReference} className="inline-flex">
        <GlassButton
          ref={popover.refs.setReference}
          blur={false}
          size="icon"
          aria-label={playing ? `Radio, playing ${title}` : 'Radio'}
          title={playing ? title : 'Radio'}
          data-testid="radio-button"
          data-playing={playing}
          data-open={popover.open}
          className={cn('relative overflow-visible', className)}
          {...popover.getReferenceProps()}
        >
          <FontAwesomeIcon icon={faRadio} />
          {playing && (
            <FontAwesomeIcon
              icon={faMusic}
              aria-hidden
              data-testid="radio-badge"
              className="pointer-events-none absolute -top-1 -right-1 text-[10px] text-[#5ff6ff] drop-shadow-[0_0_3px_rgba(63,232,255,0.95)]"
            />
          )}
        </GlassButton>
      </span>
      <SoundPopover popover={popover} label="Radio" testId="radio-popover" className="w-72">
        <RadioPanel />
      </SoundPopover>
    </>
  );
}

const getPlaying = () => radio.getState().playing;
const getTitle = () => radio.getState().title;

/** The popover body: the only part that follows volume, mute, track and playlist changes. */
function RadioPanel() {
  const state = useSyncExternalStore(radio.subscribe, radio.getState);
  const silent = state.muted || state.volume === 0;
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="shrink-0 text-sm font-semibold">Radio</span>
        {/* Title between the caption and the track number (human 2026-11-08). */}
        <span
          data-testid="radio-title"
          title={state.title}
          className="min-w-0 flex-1 truncate text-center text-sm text-sky-100/90"
        >
          {state.title}
        </span>
        <span className="shrink-0 text-xs text-sky-100/60 tabular-nums">
          {state.position + 1} / {state.count}
        </span>
      </div>
      <div
        role="group"
        aria-label="Player controls"
        className="flex items-center justify-center gap-1"
      >
        <IconButton
          aria-label="Shuffle"
          aria-pressed={state.shuffle}
          title="Shuffle"
          data-testid="radio-shuffle"
          onClick={() => radio.setShuffle(!state.shuffle)}
          className="text-sky-100/50 aria-pressed:text-[#5ff6ff] aria-pressed:drop-shadow-[0_0_3px_rgba(63,232,255,0.7)]"
        >
          <FontAwesomeIcon icon={faShuffle} />
        </IconButton>
        <IconButton aria-label="Previous track" title="Previous" onClick={radio.prev}>
          <FontAwesomeIcon icon={faBackwardStep} />
        </IconButton>
        <IconButton
          aria-label={state.playing ? 'Pause' : 'Play'}
          title={state.playing ? 'Pause' : 'Play'}
          data-testid="radio-play"
          data-playing={state.playing}
          onClick={radio.toggle}
          className="size-10 rounded-full border border-[color:var(--glass-border)] text-base max-sm:size-11"
        >
          <FontAwesomeIcon icon={state.playing ? faPause : faPlay} />
        </IconButton>
        <IconButton aria-label="Next track" title="Next" onClick={radio.next}>
          <FontAwesomeIcon icon={faForwardStep} />
        </IconButton>
        {/* keeps play / pause centred under the shuffle button */}
        <span aria-hidden className="size-8 shrink-0 max-sm:size-10" />
      </div>
      <GlassDropdown
        label="Playlist"
        groups={PLAYLIST_GROUPS}
        value={state.playlist}
        onChange={(id) => radio.setPlaylist(id as PlaylistId)}
        popoverBlur={false}
        className="w-full"
      />
      <div className="flex items-center gap-2">
        <IconButton
          aria-label={state.muted ? 'Unmute radio' : 'Mute radio'}
          aria-pressed={state.muted}
          title={state.muted ? 'Unmute' : 'Mute'}
          data-testid="radio-mute"
          onClick={() => radio.setMuted(!state.muted)}
          className="aria-pressed:text-[rgb(190,39,85)]"
        >
          <FontAwesomeIcon icon={silent ? faVolumeXmark : faVolumeHigh} />
        </IconButton>
        <GlassRangeSlider
          label="Radio volume"
          data-testid="radio-volume"
          value={state.volume}
          onValueChange={radio.setVolume}
          className="flex-1"
        />
        <span
          data-testid="radio-volume-value"
          className="w-9 shrink-0 text-right text-xs text-sky-100/80 tabular-nums"
        >
          {state.volume} %
        </span>
      </div>
    </div>
  );
}
