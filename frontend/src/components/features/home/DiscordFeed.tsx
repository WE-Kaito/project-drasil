import type { DiscordFeedMessage } from '@drasil/shared';
import { cn } from '@/lib/utils';
import { GlassPanel } from '../../atoms/GlassPanel';
import { useDiscordFeed } from '../../../data/useDiscordFeed';
import { formatTime } from './chat/ChatRow';
import { renderDiscordText } from './discordText';

/**
 * TODO(cleanup): fixed cut-off in the frontend (human 2026-11-13). Until 1 Dec 2026 (local
 * midnight) every post is shown (for testing); from then on only posts from 1 Dec 2026 on, so
 * everything posted before is dropped. The backend still sends the last 10 posts of any age.
 * Revisit: move the cut-off to the backend or config, or remove it once the old posts are gone
 * from the channel.
 */
const FEED_SINCE = new Date(2026, 11, 1).getTime();
const isShown = (message: DiscordFeedMessage) =>
  Date.now() < FEED_SINCE || Date.parse(message.timestamp) >= FEED_SINCE;

function FeedItem({ message }: { message: DiscordFeedMessage }) {
  const at = Date.parse(message.timestamp);
  return (
    <li data-testid="discord-feed-item" className="flex rounded-md px-1.5 py-1.5">
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
        <span
          data-testid="discord-feed-date"
          className="self-stretch border-b border-white/[0.225] text-[10px] text-white/45"
        >
          <time dateTime={message.timestamp}>{Number.isNaN(at) ? '' : formatTime(at)}</time>
          {message.editedTimestamp && ' (edited)'}
        </span>
        {message.content && (
          <p className="max-w-full text-[13px] leading-snug whitespace-pre-wrap text-white/90 [overflow-wrap:anywhere] select-text">
            {renderDiscordText(message.content)}
          </p>
        )}
        {message.images.length > 0 && (
          <div className="flex max-w-full flex-wrap gap-1.5">
            {message.images.map((image, i) => (
              <a
                key={`${image.url}-${i}`}
                href={image.url}
                target="_blank"
                rel="noopener noreferrer"
                className="block overflow-hidden rounded-md outline-none focus-visible:ring-1 focus-visible:ring-sky-300"
              >
                <img
                  src={image.url}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  width={image.width}
                  height={image.height}
                  className="h-auto max-h-[120px] w-auto max-w-[200px] rounded-md object-cover"
                />
              </a>
            ))}
          </div>
        )}
      </div>
    </li>
  );
}

function Status({ children, testId }: { children: string; testId?: string }) {
  return (
    <p data-testid={testId} className="px-1.5 py-1 text-[13px] text-white/45">
      {children}
    </p>
  );
}

/**
 * Home news feed (ADR-086): the newest posts of the Drasil Discord's news channel, read by the
 * backend's bot. One glass panel (nothing glass inside), neutral (human 2026-11-13: no Discord
 * mark, no Discord links, no author or avatar): header "News", then a scrolling list (date over a
 * 1 px rule in the date's colour at half its opacity, light markdown, image thumbnails opening the full image). Height
 * comes from the parent (`className`).
 */
export function DiscordFeed({ className }: { className?: string }) {
  const { data: all, isPending } = useDiscordFeed();
  const data = all?.filter(isShown);
  return (
    <GlassPanel
      glare={false}
      data-testid="discord-feed"
      role="region"
      aria-label="News"
      className={cn('flex min-h-0 flex-col rounded-md', className)}
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex shrink-0 items-center gap-2 border-b border-white/10 px-3 py-1.5">
          <h2 className="flex-1 text-sm font-semibold tracking-wide">News</h2>
        </div>
        <div className="scrollbar-glass min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5">
          {isPending ? (
            <div aria-label="Loading news" className="flex flex-col gap-2 p-1.5">
              <span className="h-3 w-1/3 animate-pulse rounded bg-white/10" />
              <span className="h-3 w-2/3 animate-pulse rounded bg-white/10" />
            </div>
          ) : !data ? (
            <Status testId="discord-feed-error">Feed not available</Status>
          ) : data.length === 0 ? (
            <Status>No news yet</Status>
          ) : (
            <ol className="flex flex-col gap-0.5">
              {data.map((message) => (
                <FeedItem key={message.id} message={message} />
              ))}
            </ol>
          )}
        </div>
      </div>
    </GlassPanel>
  );
}
