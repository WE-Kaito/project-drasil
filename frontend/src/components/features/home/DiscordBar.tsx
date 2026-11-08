import { faDiscord } from '@fortawesome/free-brands-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { GlassPanel } from '../../atoms/GlassPanel';
import { DISCORD_INVITE_URL, useDiscordWidget } from '../../../data/useDiscordWidget';

/**
 * Own compact Discord bar (ADR-072) in place of Discord's widget iframe: server name, "X online"
 * with a green dot, and Join (fixed invite, new tab). Data from the public widget.json, refetched
 * every 60 s; if it fails the bar shows "Discord" + Join without a count. One glass layer: the
 * Join link is a flat Discord-blurple pill, not glass.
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
      <div className="flex items-center gap-3 px-3 py-2">
        <FontAwesomeIcon icon={faDiscord} className="shrink-0 text-xl text-[#8b95ff]" />
        <div className="flex min-w-0 flex-1 flex-col">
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
          className="flex shrink-0 items-center gap-1.5 rounded-md bg-[#5865F2] px-3 py-1.5 text-sm font-semibold text-white outline-none hover:bg-[#4752c4] focus-visible:ring-2 focus-visible:ring-sky-300 max-sm:min-h-11"
        >
          <FontAwesomeIcon icon={faDiscord} />
          Join
        </a>
      </div>
    </GlassPanel>
  );
}
