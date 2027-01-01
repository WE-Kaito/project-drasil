import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { GlassButton } from '../../../atoms/GlassButton';
import { GlassPanel } from '../../../atoms/GlassPanel';
import { LoadingView } from '../../../molecules/LoadingView';

// What a deck's page shows instead of the deck, shared by `/decks/:id` and `/starter-decks/:slug`.
// The pages render `<PageBar>` themselves, as the first child of every branch's fragment, so React
// keeps the bar (and its title decode) mounted from loading to the deck.

function Notice({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-screen-xl flex-1 flex-col items-center p-4">
      <GlassPanel tone="neutral" className="w-fit rounded-2xl">
        <div className="flex flex-col items-center gap-3 p-6">{children}</div>
      </GlassPanel>
    </main>
  );
}

export function DeckLoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <Notice>
      <p role="alert" className="text-sm text-red-200">
        The deck could not be loaded right now.
      </p>
      <GlassButton size="sm" blur={false} onClick={onRetry}>
        Retry
      </GlassButton>
    </Notice>
  );
}

export function DeckLoading() {
  return (
    <main className="flex flex-1 flex-col">
      <LoadingView label="Loading deck…" />
    </main>
  );
}

/** "Deck not found" with a link back to the list `to`. */
export function DeckNotFoundNotice({ to, backText }: { to: string; backText: string }) {
  return (
    <Notice>
      <p role="alert" className="text-lg">
        Deck not found
      </p>
      <Link to={to} className="text-sm text-sky-200 underline underline-offset-4">
        {backText}
      </Link>
    </Notice>
  );
}
