import { useRef } from 'react';
import { cn } from '@/lib/utils';
import { useStickToBottom } from '../../../../hooks/useStickToBottom';
import { useGameStore } from '../../../../state/gameStore';
import { LogEntryView } from './LogEntryView';

/**
 * The game log (divergence #67): structured entries derived from the applied actions, oldest on
 * top, newest at the bottom; follows new entries unless the reader scrolled up. Subscribes to the
 * log slice only, so the board never renders for it.
 */
export function LogList({ className }: { className?: string }) {
  const log = useGameStore((s) => s.log);
  const seat = useGameStore((s) => s.seat);
  const ref = useRef<HTMLDivElement>(null);
  const onScroll = useStickToBottom(ref, log.length);
  return (
    <div
      ref={ref}
      role="log"
      aria-label="Game log"
      onScroll={onScroll}
      className={cn(
        'scrollbar-glass min-h-0 overflow-y-auto overscroll-contain p-1.5 text-[13px]',
        className,
      )}
    >
      {log.length === 0 ? (
        <p className="px-1 text-white/40">Nothing yet.</p>
      ) : (
        <ol data-testid="log" className="flex flex-col gap-1">
          {log.map((item) => (
            <LogEntryView key={item.id} entry={item.entry} viewer={seat} at={item.at} />
          ))}
        </ol>
      )}
    </div>
  );
}
