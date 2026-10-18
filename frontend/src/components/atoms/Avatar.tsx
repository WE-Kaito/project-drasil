import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import { avatarUrl } from '../../data/avatars';

const sizes = {
  /** 36px, header */
  sm: 'size-9',
  /** 96px, profile page */
  lg: 'size-24',
} as const;

export type AvatarProps = Omit<ComponentProps<'img'>, 'src' | 'children'> & {
  /** Sprite id from the shared `AVATARS` list. */
  avatarId: string;
  alt: string;
  size?: keyof typeof sizes;
};

/**
 * Avatar sprite as-is: no crop, rounding, frame or background (sprites are mostly not square;
 * `object-contain` keeps the whole sprite inside the box). Dumb: no stores, no data fetching.
 */
export function Avatar({ avatarId, alt, size = 'sm', className, ...props }: AvatarProps) {
  return (
    <img
      src={avatarUrl(avatarId)}
      alt={alt}
      className={cn('shrink-0 object-contain', sizes[size], className)}
      {...props}
    />
  );
}
