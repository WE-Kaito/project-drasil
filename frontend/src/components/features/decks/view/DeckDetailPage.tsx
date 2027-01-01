import { isStarterDeckId, starterDeckSlug } from '@drasil/shared';
import { Navigate, useParams } from 'react-router';
import { useCards } from '../../../../data/useCards';
import { useDeck } from '../../../../data/useDeck';
import { useMe } from '../../../../data/useMe';
import { PageBar } from '../../shell/PageBar';
import { DeckEditor } from '../editor/DeckEditor';
import { DeckIoButton } from '../io/DeckIoButton';
import { DeckLoadFailed, DeckLoading, DeckNotFoundNotice } from './DeckPageParts';
import { DeckView } from './DeckView';

// Every branch renders `<PageBar>` as the first child of its fragment, so React keeps the bar
// (and its title decode) mounted while the page moves from loading to the deck.

/** `/decks/new`: the editor on an empty deck (or the stored draft). */
function NewDeckPage() {
  const cards = useCards();
  if (cards.isError || cards.isPending) {
    return (
      <>
        <PageBar title="New Deck" to="/decks" />
        {cards.isError ? <DeckLoadFailed onRetry={() => void cards.refetch()} /> : <DeckLoading />}
      </>
    );
  }
  return <DeckEditor mode="new" index={cards.data} />;
}

/**
 * `/decks/:id` (`GET /api/decks/:id`): unknown ids and other users' unpublished (or blocked) decks
 * are "not found". Own decks open in the editor, other users' published decks (ADR-082) view-only,
 * with the export / add path. Back: a foreign deck returns to Browse, any other to My Decks.
 */
function ExistingDeckPage({ id }: { id: string }) {
  const result = useDeck(id);
  const cards = useCards();
  const { data: me } = useMe();
  const foreign = result.status === 'ok' && !!me && !me.banned && result.deck.ownerId !== me.id;
  const back = foreign ? '/decks?view=browse' : '/decks';

  if (result.status === 'notFound') {
    return (
      <>
        <PageBar title="Deck" to={back} />
        <DeckNotFoundNotice to={back} backText="Back to decks" />
      </>
    );
  }

  if (result.status === 'error' || cards.isError) {
    const retry = result.status === 'error' ? result.retry : () => void cards.refetch();
    return (
      <>
        <PageBar title="Deck" to={back} />
        <DeckLoadFailed onRetry={retry} />
      </>
    );
  }

  if (result.status === 'loading' || cards.isPending) {
    return (
      <>
        <PageBar title={result.status === 'ok' ? result.deck.name : 'Deck'} to={back} />
        <DeckLoading />
      </>
    );
  }

  const { deck } = result;
  const editable = !!me && !me.banned && deck.ownerId === me.id;
  if (editable) return <DeckEditor mode="edit" deck={deck} index={cards.data} />;
  return (
    <>
      <PageBar title={deck.name} to={back}>
        <DeckIoButton mode="view" deck={deck} index={cards.data} />
      </PageBar>
      <DeckView
        main={deck.main}
        egg={deck.egg}
        index={cards.data}
        allowedFormats={deck.allowedFormats}
      />
    </>
  );
}

/**
 * `/decks/new` (no id) and `/decks/:id`. Old links to a starter deck (`/decks/starter-…`) go to its
 * own page (human 2027-01-01).
 */
export function DeckDetailPage() {
  const { id } = useParams();
  if (id === undefined) return <NewDeckPage />;
  if (isStarterDeckId(id)) {
    return <Navigate to={`/starter-decks/${encodeURIComponent(starterDeckSlug(id))}`} replace />;
  }
  return <ExistingDeckPage key={id} id={id} />;
}
