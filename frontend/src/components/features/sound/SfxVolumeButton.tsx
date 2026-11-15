import { faVolumeHigh, faVolumeLow, faVolumeXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useSyncExternalStore } from 'react';
import { cn } from '@/lib/utils';
import { unlockSfx } from '../../../sound/sfx';
import { sfxSettings } from '../../../sound/sfxSettings';
import { volumeLevel } from '../../../sound/volume';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassRangeSlider } from '../../atoms/GlassRangeSlider';
import { SoundPopover, useSoundPopover } from './SoundPopover';

const ICONS = { off: faVolumeXmark, low: faVolumeLow, high: faVolumeHigh } as const;

/**
 * SFX volume (human 2026-11-08, ADR-077; was the legacy "Mute / Unmute SFX" toggle): the button
 * opens a small popover with a 0–100 % slider (default 80 % = the levels before the slider,
 * 0 % = muted). The icon shows off (crossed speaker in the legacy red) / low / high. Moving the
 * slider is the user gesture that unlocks audio.
 */
export function SfxVolumeButton({ className }: { className?: string }) {
  // Only the level (off / low / high): a slider tick re-renders the popover body, not this button
  // in the header (human 2026-11-14).
  const level = useSyncExternalStore(sfxSettings.subscribe, getLevel);
  const popover = useSoundPopover();

  return (
    <>
      {/* Positioned against this untransformed wrapper: the button's hover lift / press scale must
          not move the open menu. */}
      <span ref={popover.refs.setPositionReference} className="inline-flex">
        <GlassButton
          ref={popover.refs.setReference}
          blur={false}
          size="icon"
          aria-label={level === 'off' ? 'Sound effects volume, muted' : 'Sound effects volume'}
          title="Sound effects volume"
          data-testid="sfx-button"
          data-level={level}
          data-open={popover.open}
          className={cn('data-[level=off]:text-[rgb(190,39,85)]', className)}
          {...popover.getReferenceProps()}
        >
          <FontAwesomeIcon icon={ICONS[level]} />
        </GlassButton>
      </span>
      <SoundPopover popover={popover} label="Sound effects" testId="sfx-popover" className="w-60">
        <SfxVolumePanel />
      </SoundPopover>
    </>
  );
}

const getLevel = () => volumeLevel(sfxSettings.getVolume());

/** The popover body: the only part that follows every volume change. */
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
