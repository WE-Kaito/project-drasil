import { faVolumeHigh, faVolumeXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useSyncExternalStore } from 'react';
import { cn } from '@/lib/utils';
import { unlockSfx } from '../../../sound/sfx';
import { sfxSettings } from '../../../sound/sfxSettings';
import { GlassButton } from '../../atoms/GlassButton';

/**
 * Legacy "Mute / Unmute SFX" button (the SoundBar's SFX switch; the radio beside it is not
 * ported). Muted: crossed speaker in the legacy red. Turning SFX on is the user gesture that
 * unlocks audio.
 */
export function SfxToggle({ className }: { className?: string }) {
  const enabled = useSyncExternalStore(sfxSettings.subscribe, sfxSettings.getEnabled);
  return (
    <GlassButton
      blur={false}
      size="icon"
      aria-label="Sound effects"
      aria-pressed={enabled}
      title="Mute / Unmute SFX"
      data-testid="sfx-toggle"
      data-enabled={enabled}
      onClick={() => {
        sfxSettings.toggle();
        unlockSfx();
      }}
      className={cn('data-[enabled=false]:text-[rgb(190,39,85)]', className)}
    >
      <FontAwesomeIcon icon={enabled ? faVolumeHigh : faVolumeXmark} />
    </GlassButton>
  );
}
