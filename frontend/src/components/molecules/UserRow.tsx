import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface UserRowProps {
  /** The user's id (`data-user-id`). */
  userId: string;
  displayName: string;
  /** The avatar element (e.g. `FriendAvatar`); dimmed with the row. */
  avatar: ReactNode;
  /** A small second line under the name (e.g. the Discord id). */
  detail?: ReactNode;
  /** Offline look: avatar and name grey (`data-online=false`). */
  dimmed?: boolean;
  testId: string;
  /** `data-testid` of the name element. */
  nameTestId?: string;
  /** The actions, right-aligned. */
  children?: ReactNode;
  /** Content below the row inside the same tile (e.g. an expanded breakdown). */
  footer?: ReactNode;
  className?: string;
}

/**
 * One user row on a glass pane (friends panel, admin lists): avatar + name (+ detail) left,
 * actions right, an optional footer below. No surface of its own (one glass layer). Dumb.
 */
export function UserRow({
  userId,
  displayName,
  avatar,
  detail,
  dimmed = false,
  testId,
  nameTestId = 'user-name',
  children,
  footer,
  className,
}: UserRowProps) {
  return (
    <li
      data-testid={testId}
      data-user-id={userId}
      data-online={!dimmed}
      className={cn('group rounded-md px-1.5 py-1 hover:bg-white/5', className)}
    >
      <div className="flex min-h-10 items-center gap-2">
        {/* Dimmed on the avatar element itself (its filter / opacity, as before the extraction). */}
        <span className="flex shrink-0 *:transition-[filter,opacity] group-data-[online=false]:*:opacity-50 group-data-[online=false]:*:grayscale">
          {avatar}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span
            data-testid={nameTestId}
            title={displayName}
            className="truncate text-sm font-medium text-sky-50 group-data-[online=false]:text-white/45"
          >
            {displayName}
          </span>
          {detail !== undefined && (
            <span className="truncate text-[11px] text-white/50 tabular-nums">{detail}</span>
          )}
        </span>
        <span className="flex shrink-0 items-center">{children}</span>
      </div>
      {footer}
    </li>
  );
}

/** A loading placeholder with a `UserRow`'s height and shape (pulsing; still under reduced motion). */
export function UserRowSkeleton({ detail = false }: { detail?: boolean }) {
  return (
    <li
      aria-hidden="true"
      data-testid="user-row-skeleton"
      className="flex min-h-12 items-center gap-2 rounded-md px-1.5 py-1"
    >
      <span className="size-7 shrink-0 animate-pulse rounded-full bg-white/10 motion-reduce:animate-none" />
      <span className="flex flex-1 flex-col gap-1.5">
        <span className="h-3 w-2/5 animate-pulse rounded bg-white/10 motion-reduce:animate-none" />
        {detail && (
          <span className="h-2 w-1/3 animate-pulse rounded bg-white/5 motion-reduce:animate-none" />
        )}
      </span>
      <span className="h-6 w-14 animate-pulse rounded bg-white/5 motion-reduce:animate-none" />
    </li>
  );
}

/** A small section heading on a glass pane. */
export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h3 className="px-1.5 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-sky-200/80 uppercase select-none">
      {children}
    </h3>
  );
}
