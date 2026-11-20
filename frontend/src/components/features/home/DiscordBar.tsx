import { faDiscord } from '@fortawesome/free-brands-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { cn } from '@/lib/utils';
import { GlassPanel } from '../../atoms/GlassPanel';
import { PILL_ICON, PILL_LABEL, TILE_ICON, TILE_PILL } from './footerTile';
import { DISCORD_INVITE_URL, useDiscordWidget } from '../../../data/useDiscordWidget';

/**
 * Own compact Discord bar (ADR-072) in place of Discord's widget iframe: server name, "X online"
 * with a green dot, and Join (fixed invite, new tab). Data from the public widget.json, refetched
 * every 60 s; if it fails the bar shows "Discord" + Join without a count. One glass layer: the
 * Join link is a flat Discord-blurple pill, not glass. Below sm (human 2026-11-15) the bar is one
 * of the footer's four icon tiles: the whole tile is the Join link ("Join Discord"), only the
 * Discord mark shows; name and online count are hidden there (`footerTile`).
 */
export function DiscordBar() {
  const { data } = useDiscordWidget();
  return (
    <GlassPanel
      glare={false}
      data-testid="discord-bar"
      role="region"
      aria-label="Discord"
      className="rounded-md"
    >
      <div className="flex h-full items-center gap-3 px-3 py-2 max-sm:p-0">
        <span aria-hidden className={cn(TILE_ICON, 'text-[#8b95ff]')}>
          <FontAwesomeIcon icon={faDiscord} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col max-sm:hidden">
          <span data-testid="discord-name" className="truncate text-sm font-semibold">
            {data?.name ?? 'Discord'}
          </span>
          {data && (
            <span
              data-testid="discord-online"
              className="flex items-center gap-1.5 text-[11px] text-white/70"
            >
              <span aria-hidden="true" className="size-2 rounded-full bg-emerald-400" />
              {data.presenceCount} online
            </span>
          )}
        </div>
        <a
          href={DISCORD_INVITE_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Join Discord"
          className={cn(TILE_PILL, 'bg-[#5865F2] hover:bg-[#4752c4] focus-visible:ring-sky-300')}
        >
          <span aria-hidden className={cn(PILL_ICON, 'text-[#8b95ff]')}>
            <FontAwesomeIcon icon={faDiscord} />
          </span>
          <span className={PILL_LABEL}>Join</span>
        </a>
      </div>
    </GlassPanel>
  );
}
