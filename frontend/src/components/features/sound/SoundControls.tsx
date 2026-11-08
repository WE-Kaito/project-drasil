import { RadioButton } from './RadioButton';
import { SfxVolumeButton } from './SfxVolumeButton';

/**
 * The SFX volume and radio buttons side by side (app header and the game shells' page bars,
 * ADR-077). A fragment: the parent row's gap spaces them. `className` styles both buttons.
 */
export function SoundControls({ className }: { className?: string }) {
  return (
    <>
      <SfxVolumeButton className={className} />
      <RadioButton className={className} />
    </>
  );
}
