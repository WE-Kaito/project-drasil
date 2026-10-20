import { DECK_NAME_MAX } from '@drasil/shared';
import { useDeckEditor } from '../../../../state/deckEditorStore';
import { GlassInput } from '../../../atoms/GlassInput';

/** The deck name in the page bar's title spot (max 35 characters), plus the page's hidden `h1`. */
export function DeckNameInput() {
  const name = useDeckEditor((state) => state.name);
  return (
    <>
      <h1 className="sr-only">{name || 'Deck'}</h1>
      <GlassInput
        compact
        aria-label="Deck name"
        maxLength={DECK_NAME_MAX}
        value={name}
        onChange={(event) => useDeckEditor.getState().setName(event.target.value)}
        className="h-8 w-[min(22rem,100%)] rounded-full [&_input]:text-[16px] [&_input]:font-semibold max-[499px]:[&_input]:text-[14px]"
      />
    </>
  );
}
