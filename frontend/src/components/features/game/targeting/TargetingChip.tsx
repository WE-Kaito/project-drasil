import { faBurst, faWandMagicSparkles, faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useSyncExternalStore } from 'react';
import { cn } from '@/lib/utils';
import { targetingStore } from './targeting';

/**
 * The targeting mode's hint and cancel affordance (touch has no Escape / right-click): a small
 * pill at the top centre of the board (compact: just below the opponent's hand strip), "Choose a target" + ×. Any click that is not on a valid
 * target cancels (`useTargeting`), so the × needs no handler of its own. Not glass: it sits over
 * the glass zone tiles (one glass layer per pixel).
 */
export function TargetingChip() {
  const t = useSyncExternalStore(targetingStore.subscribe, targetingStore.getSnapshot);
  if (!t) return null;
  const attack = t.kind === 'attack';
  return (
    <div
      data-targeting-chip={t.kind}
      data-testid="targeting-chip"
      role="status"
      className={cn(
        'pointer-events-none absolute top-1 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border bg-black/75 py-1 pr-1 pl-3 text-xs text-[ghostwhite] shadow-lg compact:top-[calc(var(--opp-hand-reserve)+6px)] compact:text-[11px]',
        attack ? 'border-rose-400/60' : 'border-sky-300/60',
      )}
    >
      <FontAwesomeIcon
        icon={attack ? faBurst : faWandMagicSparkles}
        className={cn(attack ? 'text-rose-400' : 'text-sky-300')}
      />
      <span className="whitespace-nowrap">
        {attack ? 'Attack: choose a target' : 'Effect: choose a target'}
      </span>
      <button
        type="button"
        aria-label="Cancel targeting"
        data-testid="targeting-cancel"
        className="pointer-events-auto grid size-6 place-items-center rounded-full bg-white/10 hover:bg-white/20"
      >
        <FontAwesomeIcon icon={faXmark} />
      </button>
    </div>
  );
}
