import { useParams } from 'react-router';
import { useCards } from '../../../data/useCards';
import { starterViewDeck } from '../../../data/useStarterDecks';
import { DeckLoadFailed, DeckLoading, DeckNotFoundNotice } from '../decks/view/DeckPageParts';
import { DeckIoButton } from '../decks/io/DeckIoButton';
import { DeckView } from '../decks/view/DeckView';
import { PageBar } from '../shell/PageBar';

const LIST = '/starter-decks';

/**
 * `/starter-decks/:slug` (human 2027-01-01): one starter deck, view-only, with the export / add
 * path. The deck comes from code; only the card list is loaded.
 */
export function StarterDeckPage() {
  const { slug = '' } = useParams();
  const deck = starterViewDeck(slug);
  const cards = useCards();

  if (!deck) {
    return (
      <>
        <PageBar title="Deck" to={LIST} />
        <DeckNotFoundNotice to={LIST} backText="Back to starter decks" />
      </>
    );
  }
  if (cards.isError || cards.isPending) {
    return (
      <>
        <PageBar title={deck.name} to={LIST} />
        {cards.isError ? <DeckLoadFailed onRetry={() => void cards.refetch()} /> : <DeckLoading />}
      </>
    );
  }
  return (
    <>
      <PageBar title={deck.name} to={LIST}>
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
