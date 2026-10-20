import {
  FALLBACK_CARD,
  groupStacks,
  isStarterDeckId,
  sortDeck,
  sortStacks,
  type CardIndex,
} from '@drasil/shared';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { useCards } from '../../../../data/useCards';
import { useDeck, type ViewDeck } from '../../../../data/useDeck';
import { useMe } from '../../../../data/useMe';
import { GlassButton } from '../../../atoms/GlassButton';
import { GlassPanel } from '../../../atoms/GlassPanel';
import { LoadingView } from '../../../molecules/LoadingView';
import { GlassWindow } from '../../../organisms/GlassWindow';
import { CardDetailsDialog } from '../../cards/CardDetailsDialog';
import { CardDetailsPanel } from '../../cards/CardDetailsPanel';
import { PageBar } from '../../shell/PageBar';
import { DeckSortButtons, type DeckSort } from './DeckSortButtons';
import { DeckStacks } from './DeckStacks';
import { DeckStatsBar } from './DeckStatsBar';

/** Deck entry → card, as the old deckbuilder loaded decks: exact unique number, else fallback. */
const resolveExact = (index: CardIndex, id: string) => index.byId.get(id) ?? FALLBACK_CARD;

function Notice({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-screen-xl flex-1 flex-col items-center p-4">
      <GlassPanel tone="neutral" className="w-fit rounded-2xl">
        <div className="flex flex-col items-center gap-3 p-6">{children}</div>
      </GlassPanel>
    </main>
  );
}

function DeckView({
  deck,
  index,
  editable,
}: {
  deck: ViewDeck;
  index: CardIndex;
  editable: boolean;
}) {
  const main = deck.main.map((id) => resolveExact(index, id));
  const egg = deck.egg.map((id) => resolveExact(index, id));
  const stacks = groupStacks(sortDeck([...egg, ...main]));
  // View-local, not persisted: neutral = legacy order (divergence #13).
  const [sort, setSort] = useState<DeckSort>({ key: null, dir: null });

  return (
    // Max width 1292px = 7 desktop stack columns in the deck window: tiles 7·110 (100px card + 2·4px
    // padding + 2·1px border) + 6·10 gaps + 12 left padding + 8 scrollbar = 850 content, + 2·6 frame
    // + 2·1 border = 864 window; + 380 details + 16 gap + 2·16 padding = 1292.
    // The page itself never scrolls: in the shell's flex column (min-h-dvh) this main takes
    // exactly the remaining height (basis 0, min-h 0); the deck window fills its column down to the
    // bottom and its stack area scrolls inside; from md the details column fills the same height.
    <main className="mx-auto flex w-full max-w-[1292px] min-h-0 flex-1 basis-0 flex-col gap-4 pt-4 md:grid md:grid-cols-[380px_1fr] md:grid-rows-1 md:p-4">
      <CardDetailsPanel className="hidden h-full min-h-0 md:block" />
      <section aria-label="Deck" className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* TODO(editor): DeckNameInput (GlassInput); view mode shows the name in the PageBar only */}
        <GlassWindow
          data-testid="deck-window"
          className="min-h-0 flex-1"
          title={<DeckStatsBar main={main} egg={egg} />}
          controls={<DeckSortButtons sort={sort} onChange={setSort} />}
        >
          <DeckStacks stacks={sortStacks(stacks, sort.key, sort.dir)} />
        </GlassWindow>
        {/* TODO(editor): DeckImportExport */}
        {editable && null /* TODO(editor): SaveDeleteButtons */}
      </section>
      {/* TODO(editor): CardSearchPanel (third column) */}
      <CardDetailsDialog />
    </main>
  );
}

/**
 * `/decks/:id`: view-only deck (old Deckbuilder with an id, minus the editing parts). Starter ids
 * come from code, other ids from `GET /api/decks/:id`; unknown and foreign ids are "not found".
 */
export function DeckDetailPage() {
  const { id = '' } = useParams();
  const starter = isStarterDeckId(id);
  const back = starter ? '/decks?view=starter' : '/decks';
  const result = useDeck(id);
  const cards = useCards();
  const { data: me } = useMe();

  if (result.status === 'notFound') {
    return (
      <>
        <PageBar title="Deck" to={back} />
        <Notice>
          <p role="alert" className="text-lg">
            Deck not found
          </p>
          <Link to={back} className="text-sm text-sky-200 underline underline-offset-4">
            Back to decks
          </Link>
        </Notice>
      </>
    );
  }

  if (result.status === 'error' || cards.isError) {
    const retry = result.status === 'error' ? result.retry : () => void cards.refetch();
    return (
      <>
        <PageBar title="Deck" to={back} />
        <Notice>
          <p role="alert" className="text-sm text-red-200">
            The deck could not be loaded right now.
          </p>
          <GlassButton size="sm" blur={false} onClick={retry}>
            Retry
          </GlassButton>
        </Notice>
      </>
    );
  }

  if (result.status === 'loading' || cards.isPending) {
    return (
      <>
        <PageBar title={result.status === 'ok' ? result.deck.name : 'Deck'} to={back} />
        <main className="flex flex-1 flex-col">
          <LoadingView label="Loading deck…" />
        </main>
      </>
    );
  }

  const { deck } = result;
  const editable = !starter && !!me && !me.banned && deck.ownerId === me.id;
  return (
    <>
      <PageBar title={deck.name} to={back} />
      <DeckView deck={deck} index={cards.data} editable={editable} />
    </>
  );
}
