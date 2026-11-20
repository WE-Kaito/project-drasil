import {
  DECK_FORMAT_PLACEHOLDER,
  DECK_FILE_FORMATS,
  deckHasCustomCards,
  exportDeck,
  exportOmitsCustomCards,
  parseDeck,
  type CardIndex,
  type DeckFileFormat,
} from '@drasil/shared';
import { faDownload, faFolderPlus, faUpDown, faUpload } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useId, useState } from 'react';
import { useNavigate } from 'react-router';
import type { ViewDeck } from '../../../../data/useDeck';
import { useCreateDeck } from '../../../../data/useDeckMutations';
import { quotaReached, useDeckQuota } from '../../../../data/useDeckQuota';
import { useDeckEditor } from '../../../../state/deckEditorStore';
import { GlassButton } from '../../../atoms/GlassButton';
import { GlassDialog } from '../../../atoms/GlassDialog';
import { GlassTextarea } from '../../../atoms/GlassTextarea';

export type DeckIoButtonProps =
  | { mode: 'edit'; index: CardIndex; deck?: undefined }
  | { mode: 'view'; index: CardIndex; deck: ViewDeck };

const FORMAT_LABEL: Record<DeckFileFormat, { label: string; title: string }> = {
  pd: { label: 'PD', title: 'Project Drasil (includes Alternate Arts)' },
  tts: { label: 'TTS', title: 'Tabletop Simulator (without Alt Arts)' },
  text: { label: 'Text', title: 'Text: digimoncard.dev text format' },
};

/** Old status timing: "Copied" / "Imported" / "INVALID!" show for 3.5s. */
const STATUS_MS = 3500;

function useFlash<T extends string>() {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    if (value === null) return;
    const timer = setTimeout(() => setValue(null), STATUS_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return [value, setValue] as const;
}

/**
 * Format choice as a segmented control of native radio inputs (keyboard and form semantics for
 * free); the chosen one is #00ffc3 with a double underline like the old labels.
 */
function FormatPicker({
  value,
  onChange,
}: {
  value: DeckFileFormat;
  onChange: (f: DeckFileFormat) => void;
}) {
  const name = useId();
  return (
    <div
      role="radiogroup"
      aria-label="Format"
      className="flex overflow-hidden rounded-[6px] border border-[color:var(--glass-border)]"
    >
      {DECK_FILE_FORMATS.map((format) => (
        <label
          key={format}
          title={FORMAT_LABEL[format].title}
          className="cursor-pointer border-r border-[color:var(--glass-border)] px-3 py-1 text-[15px] text-[ghostwhite] last:border-r-0 has-checked:bg-[rgba(0,255,195,0.12)] has-checked:text-[#00ffc3] has-checked:underline has-checked:decoration-double has-focus-visible:ring-2 has-focus-visible:ring-sky-300"
        >
          <input
            type="radio"
            name={name}
            value={format}
            checked={value === format}
            onChange={() => onChange(format)}
            className="sr-only"
          />
          {FORMAT_LABEL[format].label}
        </label>
      ))}
    </div>
  );
}

const ACTION = 'h-9 min-w-[9rem] gap-2 rounded-[6px] px-3 text-[14px] tracking-[0.1rem]';

/**
 * Page-bar button (dodgerblue `faUpDown`) with the Import / Export dialog (old DeckImport). Export
 * writes the deck in the chosen format into the textarea and the clipboard. In the editor, Import
 * parses the textarea (`parseDeck`) and replaces the lists (and the name for text with a "//"
 * line); on a deck the user cannot edit, "Add to my collection" saves a copy instead (new).
 */
export function DeckIoButton(props: DeckIoButtonProps) {
  const { mode, index } = props;
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<DeckFileFormat>('pd');
  const [text, setText] = useState('');
  /** The last export left custom cards out (ADR-091: TTS / Text). */
  const [omitted, setOmitted] = useState(false);
  const [copied, setCopied] = useFlash<'copied'>();
  const [imported, setImported] = useFlash<'imported' | 'invalid'>();
  const create = useCreateDeck();
  const quota = useDeckQuota();
  const navigate = useNavigate();
  const titleId = useId();
  const full = quotaReached(quota.data);

  function handleExport() {
    const deck = mode === 'edit' ? useDeckEditor.getState() : props.deck;
    const serialized = exportDeck(deck, index, format);
    setText(serialized);
    setOmitted(exportOmitsCustomCards(format) && deckHasCustomCards(deck));
    // Like the old panel, "Copied" only shows once the clipboard accepted the text.
    navigator.clipboard
      ?.writeText(serialized)
      .then(() => setCopied('copied'))
      .catch(() => undefined);
  }

  function handleImport() {
    const parsed = parseDeck(text, format, index);
    const store = useDeckEditor.getState();
    // The old text import set the name while parsing, so it sticks even when the import fails.
    if (parsed.name !== undefined) store.setName(parsed.name);
    if (!parsed.ok) {
      setImported('invalid');
      return;
    }
    store.replaceLists({ main: parsed.main, egg: parsed.egg }, index);
    setText('');
    setImported('imported');
  }

  function handleCopy() {
    if (mode !== 'view') return;
    const { deck } = props;
    create.mutate(
      {
        name: deck.name,
        main: deck.main,
        egg: deck.egg,
        coverCardNumber: deck.coverCardNumber,
        mainSleeveId: deck.mainSleeveId,
        eggSleeveId: deck.eggSleeveId,
      },
      { onSuccess: (created) => void navigate(`/decks/${created.id}`) },
    );
  }

  return (
    <>
      <GlassButton
        blur={false}
        size="icon"
        aria-label="Import / Export"
        title="Import / Export"
        onClick={() => setOpen(true)}
        className="size-9 shrink-0 max-sm:min-h-9 max-sm:min-w-9"
      >
        <FontAwesomeIcon icon={faUpDown} className="text-[dodgerblue]" />
      </GlassButton>
      <GlassDialog
        open={open}
        onClose={() => setOpen(false)}
        labelledBy={titleId}
        header={
          <h2 id={titleId} className="pl-2 text-base font-semibold">
            Import / Export
          </h2>
        }
      >
        <div className="flex flex-col gap-3 px-1 pt-1">
          <FormatPicker value={format} onChange={setFormat} />
          <GlassTextarea
            aria-label="Deck list"
            rows={7}
            value={text}
            placeholder={DECK_FORMAT_PLACEHOLDER[format]}
            onChange={(event) => setText(event.target.value)}
          />
          <div className="flex flex-wrap justify-between gap-2">
            <GlassButton blur={false} size="sm" onClick={handleExport} className={ACTION}>
              <FontAwesomeIcon icon={faUpload} className="text-[#2fb1ea]" />
              {copied ? 'Copied' : 'Export'}
            </GlassButton>
            {mode === 'edit' ? (
              imported === null ? (
                <GlassButton blur={false} size="sm" onClick={handleImport} className={ACTION}>
                  <FontAwesomeIcon icon={faDownload} className="text-[#e34e1f]" />
                  Import
                </GlassButton>
              ) : (
                <p
                  role="status"
                  className={`flex h-9 min-w-[9rem] items-center justify-center rounded-[6px] px-3 text-[14px] font-semibold tracking-[0.1rem] text-[#06121a] ${
                    imported === 'invalid' ? 'bg-[crimson] text-[ghostwhite]' : 'bg-[#32e7b7]'
                  }`}
                >
                  {imported === 'invalid' ? 'INVALID!' : 'Imported'}
                </p>
              )
            ) : (
              <GlassButton
                blur={false}
                size="sm"
                onClick={handleCopy}
                disabled={full || create.isPending}
                title={full ? `${quota.data!.count} / ${quota.data!.max} decks` : undefined}
                className={ACTION}
              >
                <FontAwesomeIcon icon={faFolderPlus} className="text-[#32e7b7]" />
                Add to my collection
              </GlassButton>
            )}
          </div>
          {omitted && (
            <p data-testid="export-custom-omitted" className="text-[13px] text-amber-200">
              Custom cards are left out of this format; PD keeps them.
            </p>
          )}
          {mode === 'view' && full && (
            <p className="text-right text-[13px] text-neutral-300">
              {`Your collection is full (${quota.data!.count} / ${quota.data!.max} decks).`}
            </p>
          )}
          {create.isError && (
            <p role="alert" className="text-right text-[13px] text-red-200">
              The deck could not be added. Try again.
            </p>
          )}
        </div>
      </GlassDialog>
    </>
  );
}
