import { faMoon, faSun } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useSyncExternalStore } from 'react';
import { themeStore } from '../../../state/themeStore';
import { GlassButton } from '../../atoms/GlassButton';

/**
 * Dark / light mode switch (human 2027-01-01): directly left of the logout button in the app
 * header, right of the sound button in the game pages' page bars. The icon shows the current mode: a moon with a faint silver-blue glow (dark, the default) or a sun with a
 * faint golden one (light); name and tooltip say what a click does.
 */
export function ThemeButton({ className }: { className?: string }) {
  const light = useSyncExternalStore(themeStore.subscribe, themeStore.getTheme) === 'nature';
  const label = light ? 'Switch to dark mode' : 'Switch to light mode';
  return (
    <GlassButton
      blur={false}
      size="icon"
      aria-label={label}
      title={label}
      data-testid="theme-button"
      className={className}
      onClick={themeStore.toggle}
    >
      <FontAwesomeIcon
        icon={light ? faSun : faMoon}
        className={
          light
            ? 'drop-shadow-[0_0_4px_rgba(255,200,70,0.6)]'
            : 'drop-shadow-[0_0_4px_rgba(170,200,255,0.6)]'
        }
      />
    </GlassButton>
  );
}
