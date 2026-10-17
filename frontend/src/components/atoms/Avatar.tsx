import { useState, type ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export type AvatarProps = Omit<ComponentProps<'span'>, 'children'> & {
  src: string | null;
  alt: string;
  /** Shown when there is no `src` or the image fails to load, e.g. initials. */
  fallback: string;
};

/** Round user picture with a text fallback. Dumb: no stores, no data fetching. */
export function Avatar({ src, alt, fallback, className, ...props }: AvatarProps) {
  const [failed, setFailed] = useState(false);
  const showImage = src !== null && !failed;
  return (
    <span
      className={cn(
        'inline-grid size-9 shrink-0 place-items-center overflow-hidden rounded-full',
        'bg-neutral-700 text-sm font-semibold text-neutral-100 ring-1 ring-white/25',
        className,
      )}
      {...props}
    >
      {showImage ? (
        <img
          src={src}
          alt={alt}
          className="size-full object-cover"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <span role="img" aria-label={alt}>
          {fallback}
        </span>
      )}
    </span>
  );
}
