import {
  faRadio,
  faVolumeHigh,
  faVolumeLow,
  faVolumeXmark,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useSyncExternalStore } from 'react';
import { cn } from '@/lib/utils';
import { radio } from '../../../sound/radio';
import { unlockSfx } from '../../../sound/sfx';
import { sfxSettings } from '../../../sound/sfxSettings';
import { volumeLevel } from '../../../sound/volume';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassRangeSlider } from '../../atoms/GlassRangeSlider';
import { RadioPanel } from './RadioPanel';
import { SoundPopover, useSoundPopover } from './SoundPopover';

const ICONS = { off: faVolumeXmark, low: faVolumeLow, high: faVolumeHigh } as const;

/**
 * The sound button (app header and the game pages' page bars, ADR-077). Its popover holds the SFX
 * volume (human 2026-11-08; 0–100 %, default 80 % = the levels before the slider, 0 % = muted;
 * moving the slider is the user gesture that unlocks audio) and, below a divider, the radio (human
 * 2027-01-01; before: a button of its own). The icon shows the SFX level: off (crossed speaker in
 * the legacy red) / low / high. While the radio plays, a small neon `faRadio` glows in the top-right
 * corner, muted or not. The first mounted button resumes a saved radio session after a reload
 * (`radio.resume()`, once per page load; never on the login page).
 */
export function SoundButton({ className }: { className?: string }) {
  // Only what the button shows: a slider tick re-renders the popover body, not this button in the
  // header (human 2026-11-14).
  const level = useSyncExternalStore(sfxSettings.subscribe, getLevel);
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
          aria-label={`Sound${level === 'off' ? ', effects muted' : ''}${playing ? `, radio playing ${title}` : ''}`}
          title={playing ? `Sound · ${title}` : 'Sound'}
          data-testid="sound-button"
          data-level={level}
          data-playing={playing}
          data-open={popover.open}
          className={cn(
            'relative overflow-visible data-[level=off]:text-[rgb(190,39,85)]',
            className,
          )}
          {...popover.getReferenceProps()}
        >
          <FontAwesomeIcon icon={ICONS[level]} />
          {playing && (
            <FontAwesomeIcon
              icon={faRadio}
              aria-hidden
              data-testid="radio-badge"
              className="pointer-events-none absolute -top-2 -right-2.5 text-[10px] text-[#5ff6ff] drop-shadow-[0_0_3px_rgba(63,232,255,0.95)]"
            />
          )}
        </GlassButton>
      </span>
      <SoundPopover popover={popover} label="Sound" testId="sound-popover" className="w-72">
        <SfxVolumePanel />
        <hr className="my-3 border-[color:var(--glass-border)]" />
        <RadioPanel />
      </SoundPopover>
    </>
  );
}

const getPlaying = () => radio.getState().playing;
const getTitle = () => radio.getState().title;
const getLevel = () => volumeLevel(sfxSettings.getVolume());

/** The popover's upper part: the only one that follows every SFX volume change. */
function SfxVolumePanel() {
  const volume = useSyncExternalStore(sfxSettings.subscribe, sfxSettings.getVolume);
  return (
    <>
      <div className="mb-1.5 flex items-center justify-between text-sm">
        <span className="font-semibold">Sound effects</span>
        <span data-testid="sfx-volume-value" className="text-sky-100/80 tabular-nums">
          {volume === 0 ? 'Muted' : `${volume} %`}
        </span>
      </div>
      <GlassRangeSlider
        label="Sound effects volume"
        data-testid="sfx-volume"
        value={volume}
        onValueChange={(v) => {
          sfxSettings.setVolume(v);
          unlockSfx();
        }}
      />
    </>
  );
}
