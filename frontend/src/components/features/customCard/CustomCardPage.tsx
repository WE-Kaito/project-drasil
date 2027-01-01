import { normalizeEffectTexts } from '@drasil/shared';
import { useState } from 'react';
import { useMe } from '../../../data/useMe';
import { createSplitStore } from '../../../state/detailsSplitStore';
import { CardDetails } from '../cards/CardDetails';
import { SplitColumn } from '../cards/SplitColumn';
import { PageBar } from '../shell/PageBar';
import { CustomCardEditor, CustomCardResetButton, CustomCardTypeSelect } from './CustomCardEditor';
import { CustomCardPreview } from './CustomCardPreview';
import { CustomCardFeedback } from './CustomCardSave';
import { useCustomCardStore } from './customCardStore';
import { MyCustomCards } from './MyCustomCards';
import { useCustomCardSave } from './useCustomCardSave';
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
 * /custom-card (ADR-088, ADR-091), built like the deckbuilder (human 2026-12-31): the list of the
 * own saved cards and, as a view switch on the same route, the editor. There any Digimon Card Game
 * card is configured and rendered live, with its card details below; the page bar holds the card
 * type (centred) and Reset (right) instead of a title, Save ends the form. The draft is a `Card` numbered
 * `CUSTOM-XXX` until its first save; it outlives the page, the view does not (it opens as list).
 */
export function CustomCardPage() {
  const [editing, setEditing] = useState(false);
  const saving = useCustomCardSave();
  const show = (editor: boolean) => {
    setEditing(editor);
    window.scrollTo({ top: 0 });
  };
  return (
    <>
      {editing ? (
        <PageBar onBack={() => show(false)} center={<CustomCardTypeSelect />}>
          <CustomCardResetButton />
        </PageBar>
      ) : (
        <PageBar title="Custom Card" />
      )}
      {editing ? (
        <main className="mx-auto grid w-full max-w-screen-xl gap-4 p-4 max-sm:px-3 lg:grid-cols-[minmax(0,28rem)_minmax(0,1fr)] compact:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
          <h1 className="sr-only">Custom card editor</h1>
          <PreviewColumn />
          <CustomCardEditor saving={saving} />
        </main>
      ) : (
        <main className="mx-auto flex w-full max-w-screen-xl flex-1 flex-col gap-4 p-4">
          <MyCustomCards onOpen={() => show(true)} />
        </main>
      )}
      <CustomCardFeedback saving={saving} onUndo={() => show(true)} />
    </>
  );
}
