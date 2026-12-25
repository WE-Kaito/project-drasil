import { cn } from '@/lib/utils';
import { CARD_COLORS } from './cardColors';

/**
 * Fills its positioned parent with a card's colours (`colorKey`): one plain area, or all colours
 * side by side, left → right, in equal parts. Hand name banner and Option cost circle.
 */
export function CardColorFill({ colors, className }: { colors: string; className?: string }) {
  return (
    <span className={cn('absolute inset-0 flex overflow-hidden', className)}>
      {colors.split(',').map((color, i) => (
        <span
          key={color + i}
          data-color={color}
          className={cn('h-full min-w-0 flex-1', CARD_COLORS[color]?.[0])}
        />
      ))}
    </span>
  );
}
