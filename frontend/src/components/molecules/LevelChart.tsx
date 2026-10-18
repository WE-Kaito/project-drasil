import { CHART_LEVELS } from '@drasil/shared';
import { cn } from '@/lib/utils';

/**
 * Level 3–7 bars (old LevelDistribution): 3px white lines at x 5/16/27/38/49 in a 50×20 box,
 * heights from `levelBarHeights`, level numbers below. Position it with `className`.
 */
export function LevelChart({ heights, className }: { heights: number[]; className?: string }) {
  return (
    <div className={cn('relative', className)}>
      <svg
        className="absolute left-[2px] h-[20px] w-[50px]"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="Level distribution"
        role="img"
      >
        {heights.map((height, i) => (
          <line
            key={CHART_LEVELS[i]}
            x1={5 + i * 11}
            y1={20}
            x2={5 + i * 11}
            y2={20 - height}
            stroke="white"
            strokeWidth="3"
          />
        ))}
      </svg>
      <div className="absolute top-[22px] left-[4px] flex w-[50px] justify-between text-[12px] text-white">
        {CHART_LEVELS.map((level) => (
          <span key={level}>{level}</span>
        ))}
      </div>
    </div>
  );
}
