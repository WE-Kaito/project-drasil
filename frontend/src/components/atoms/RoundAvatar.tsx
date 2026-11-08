import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export type RoundAvatarProps = Omit<ComponentProps<'img'>, 'children'> & {
  src: string;
  alt: string;
};

/**
 * A remote profile picture (the Discord avatar, ADR-065) cropped to a circle. Never mirrored; no
 * referrer goes to the image host. Size, ring and position come from `className`. Dumb: no
 * stores, no data fetching.
 */
export function RoundAvatar({ className, ...props }: RoundAvatarProps) {
  return (
    <img
      referrerPolicy="no-referrer"
      draggable={false}
      className={cn('shrink-0 rounded-full object-cover', className)}
      {...props}
    />
  );
}
