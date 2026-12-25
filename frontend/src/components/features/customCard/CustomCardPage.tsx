import { normalizeEffectTexts } from '@drasil/shared';
import { useMe } from '../../../data/useMe';
import { createSplitStore } from '../../../state/detailsSplitStore';
import { CardDetails } from '../cards/CardDetails';
import { SplitColumn } from '../cards/SplitColumn';
import { PageBar } from '../shell/PageBar';
import { CustomCardEditor } from './CustomCardEditor';
import { CustomCardPreview } from './CustomCardPreview';
import { CustomCardSaveButton } from './CustomCardSave';
import { ArtPanel } from './CustomCardSidePanels';
import { useCustomCardStore } from './customCardStore';
import { MyCustomCards } from './MyCustomCards';
import { UserCredit } from './UserCredit';

/** Own split share: the creator's column must not move the deckbuilder's details split. */
const customCardSplitStore = createSplitStore('drasil.customCardSplit');

/**
 * The card details column of the deckbuilder for the draft: the rendered card on top (fitted to
 * the pane by width and height, 63:88), the live `CardDetails` text below, one split window.
 */
function PreviewColumn() {
  // Card and details show the effect texts tidy (trimmed, no empty lines) while a textarea may
  // still hold a trailing blank or an empty line; the store tidies on blur and before a save.
  const card = normalizeEffectTexts(useCustomCardStore((s) => s.card));
  const art = useCustomCardStore((s) => s.art);
  const setOverflow = useCustomCardStore((s) => s.setOverflow);
  // The logged-in creator, credited after the entered illustrator (human 2026-11-16).
  const me = useMe().data;
  const creator = me && !me.banned ? me.displayName : null;
  return (
    // Phone: a fixed share of the screen above the editor. Desktop / compact: beside it, sticky
    // below the header and page bar (~130 px), filling the rest of the viewport.
    <aside
      aria-label="Preview"
      className="h-[78dvh] min-w-0 lg:sticky lg:top-[130px] lg:h-[calc(100dvh-146px)] lg:self-start compact:sticky compact:top-[130px] compact:h-[calc(100dvh-146px)] compact:self-start"
    >
      <SplitColumn
        store={customCardSplitStore}
        testIds={{
          window: 'custom-card-window',
          top: 'custom-card-preview-pane',
          bottom: 'custom-card-details',
        }}
        separatorLabel="Resize card and details"
        topClassName="flex min-h-0 items-center justify-center p-2 [container-type:size]"
        top={
          <div className="w-[min(100cqw,calc(100cqh*63/88))]">
            <CustomCardPreview
              card={card}
              art={art}
              src={card.imgUrl}
              creator={creator}
              onFit={setOverflow}
            />
          </div>
        }
        bottom={
          <CardDetails
            card={card}
            illustratorSuffix={creator ? <UserCredit name={creator} /> : undefined}
          />
        }
      />
    </aside>
  );
}

/**
 * /custom-card (test route, ADR-088): configure any Digimon Card Game card and see it rendered
 * live, with its card details below. The draft is a `Card` numbered `CUSTOM-XXX` until its first
 * save; "Save" in the page bar checks the art (ADR-090), renders the card to an image and saves it
 * (ADR-091). "My custom cards" lists the saved ones (status, quota, edit, delete).
 */
export function CustomCardPage() {
  return (
    <>
      <PageBar title="Custom Card">
        <CustomCardSaveButton />
      </PageBar>
      <main className="mx-auto grid w-full max-w-screen-xl gap-4 p-4 max-sm:px-3 lg:grid-cols-[minmax(0,28rem)_minmax(0,1fr)] compact:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <PreviewColumn />
        <div className="flex min-w-0 flex-col gap-4">
          <CustomCardEditor />
          <ArtPanel />
          <MyCustomCards />
        </div>
      </main>
    </>
  );
}
