import { EGG_SLEEVES, SLEEVES, coverCode, defaultCover, type CardIndex } from '@drasil/shared';
import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  CARD_BACK_URL,
  eggSleeveUrl,
  showCardBackOnError,
  sleeveUrl,
} from '../../../../data/sleeves';
import { coverImageUrl } from '../../../../data/useCards';
import { useDeckEditor } from '../../../../state/deckEditorStore';
import { CoverPickerDialog, type CoverOption } from './CoverPickerDialog';
import { SleevePickerDialog } from './SleevePickerDialog';

type Picker = 'cover' | 'sleeve' | 'egg';

function AssetButton({
  label,
  src,
  aspect,
  onClick,
}: {
  label: string;
  src: string;
  /** Picture ratio: 7:10 for the cover, 63:84 for sleeves. */
  aspect: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={`Choose ${label.toLowerCase()}`}
      onClick={onClick}
      className="group flex h-[116px] min-w-0 cursor-pointer flex-row items-stretch justify-between gap-1 rounded-lg border border-transparent bg-[image:var(--glass-gradient)] py-1.5 pr-0.5 pl-1.5 text-[22px] leading-none text-neutral-200 shadow-[inset_0_0_3px_0_rgba(148,224,255,0.4),inset_0_0_12px_rgba(148,224,255,0.12)] transition-colors hover:bg-[image:var(--glass-gradient-hover)] focus-visible:ring-2 focus-visible:ring-sky-300 focus-visible:outline-none"
    >
      <img
        src={src}
        alt=""
        onError={showCardBackOnError}
        className={`h-full min-h-0 w-auto min-w-0 rounded-[3px] object-contain group-hover:drop-shadow-[0_0_3px_rgba(87,160,255,0.6)] ${aspect}`}
      />
      {/* Sideways label, read top to bottom, flush with the right edge. */}
      <span
        aria-hidden
        className="shrink-0 self-center whitespace-nowrap [writing-mode:vertical-rl]"
      >
        {label}
      </span>
    </button>
  );
}

/**
 * First row of the editor column: the current cover, main sleeve and egg sleeve; each opens its
 * picker (old DeckPanel dialogs). Choices go into the editor state and are saved with the deck.
 */
export function DeckAssetsRow({ index }: { index: CardIndex }) {
  const { main, egg, cover, mainSleeveId, eggSleeveId } = useDeckEditor(
    useShallow((state) => ({
      main: state.main,
      egg: state.egg,
      cover: state.coverCardNumber,
      mainSleeveId: state.mainSleeveId,
      eggSleeveId: state.eggSleeveId,
    })),
  );
  const [open, setOpen] = useState<Picker | null>(null);
  const close = () => setOpen(null);
  // Without a chosen cover the deck gets the default cover on save; preview it.
  const shownCover = cover ?? defaultCover(main, egg, index);
  // Old ChooseDeckImage: the deck's unique ids in deck order, unknown ids left out.
  const covers: CoverOption[] = [...new Set([...main, ...egg])].flatMap((id) => {
    const card = index.byId.get(id);
    return card ? [{ code: coverCode(card), imgUrl: card.imgUrl, name: card.name, id }] : [];
  });
  const store = useDeckEditor.getState;

  return (
    <div
      aria-label="Cover and sleeves"
      role="group"
      className="grid shrink-0 grid-cols-3 gap-3 max-xl:order-4"
    >
      <AssetButton
        label="Cover"
        aspect="aspect-[7/10]"
        src={shownCover ? coverImageUrl(shownCover) : CARD_BACK_URL}
        onClick={() => setOpen('cover')}
      />
      <AssetButton
        label="Sleeve"
        aspect="aspect-[63/84]"
        src={sleeveUrl(mainSleeveId)}
        onClick={() => setOpen('sleeve')}
      />
      <AssetButton
        label="Egg sleeve"
        aspect="aspect-[63/84]"
        src={eggSleeveUrl(eggSleeveId)}
        onClick={() => setOpen('egg')}
      />
      <CoverPickerDialog
        open={open === 'cover'}
        onClose={close}
        options={covers}
        selected={shownCover}
        onSelect={(code) => store().setCover(code)}
      />
      <SleevePickerDialog
        open={open === 'sleeve'}
        onClose={close}
        title="Main deck sleeve"
        sleeves={SLEEVES}
        urlOf={sleeveUrl}
        selected={mainSleeveId}
        onSelect={(id) => store().setMainSleeve(id)}
      />
      <SleevePickerDialog
        open={open === 'egg'}
        onClose={close}
        title="Egg deck sleeve"
        sleeves={EGG_SLEEVES}
        urlOf={eggSleeveUrl}
        selected={eggSleeveId}
        onSelect={(id) => store().setEggSleeve(id)}
      />
    </div>
  );
}
