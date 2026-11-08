import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export type CountBadgeProps = Omit<ComponentProps<'span'>, 'children'> & { count: number };

/**
 * A small counter bubble for the corner of an icon button (position it with `className`);
 * renders nothing at 0, "99+" above 99. Dumb.
 */
export function CountBadge({ count, className, ...props }: CountBadgeProps) {
  if (count <= 0) return null;
  return (
    <span
      className={cn(
        'pointer-events-none grid h-4 min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[10px] leading-none font-bold text-white shadow-[0_0_6px_rgba(244,63,94,0.7)]',
        className,
      )}
      {...props}
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}
