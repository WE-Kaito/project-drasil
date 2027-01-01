import { GlassButton } from '../../atoms/GlassButton';
import { GlassPanel } from '../../atoms/GlassPanel';

/** The centred, wrapping grid of deck tiles (`/decks`, `/starter-decks`). */
export const DECK_TILES = 'flex flex-wrap justify-center gap-4';

/** A deck list that could not be loaded: the message and a retry button. */
export function DeckListError({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <GlassPanel tone="neutral" className="flex items-center justify-between gap-4 rounded-2xl p-4">
      <p role="alert" className="text-sm text-red-200">
        {text}
      </p>
      <GlassButton size="sm" blur={false} onClick={onRetry}>
        Retry
      </GlassButton>
    </GlassPanel>
  );
}
