import {
  deckReadiness,
  lobbyDeckEligible,
  lobbyFormatLabel,
  type DeckDto,
  type LobbyFormat,
  type StarterDeckDto,
} from '@drasil/shared';
import { useMyDecks } from '../../../data/useMyDecks';
import { useStarterDecks } from '../../../data/useStarterDecks';
import type { GlassDropdownOption, GlassDropdownProps } from '../../molecules/GlassDropdown';
import { searchBlocker, type QuickPlayDeck } from './quickPlayStore';

/** One entry of the lobby deck select (Quick Play and custom rooms). */
export interface DeckOption extends QuickPlayDeck {
  dto: DeckDto | StarterDeckDto;
  /**
   * May be chosen. Quick Play (no room format): like the test board's select, an incomplete deck
   * cannot. A custom room (ADR-080): only decks whose `allowedFormats` hold the room's format.
   */
  playable: boolean;
}

function toOption(
  kind: 'mine' | 'starter',
  dto: DeckDto | StarterDeckDto,
  format: LobbyFormat | undefined,
): DeckOption {
  return {
    key: `${kind}:${dto.id}`,
    kind,
    name: dto.name,
    main: dto.main,
    egg: dto.egg,
    mainSleeveId: dto.mainSleeveId,
    eggSleeveId: dto.eggSleeveId,
    allowedFormats: dto.allowedFormats,
    dto,
    playable:
      format === undefined
        ? deckReadiness(dto.main, dto.egg) !== 'incomplete'
        : lobbyDeckEligible(format, dto),
  };
}

const toItem =
  (format: LobbyFormat | undefined) =>
  (o: DeckOption): GlassDropdownOption => ({
    value: o.key,
    label: o.playable
      ? o.name
      : format === undefined
        ? `${o.name} (incomplete)`
        : `${o.name} (not ${lobbyFormatLabel(format)})`,
    disabled: !o.playable,
  });

/**
 * The user's own decks and the starters as select options, plus the load state. `format`: a
 * custom room's format — decks not allowed in it are marked and disabled (ADR-080).
 */
export function useDeckChoices(format?: LobbyFormat) {
  const myDecks = useMyDecks();
  const starters = useStarterDecks();
  const mine = (myDecks.data ?? []).map((d) => toOption('mine', d, format));
  const starter = (starters.data ?? []).map((d) => toOption('starter', d, format));
  const all = [...mine, ...starter];
  const pending = myDecks.isPending || starters.isPending;
  const failed = myDecks.isError && starters.isError;
  const item = toItem(format);
  const groups: GlassDropdownProps['groups'] = [
    ...(mine.length > 0 ? [{ label: 'My decks', options: mine.map(item) }] : []),
    ...(starter.length > 0 ? [{ label: 'Starter decks', options: starter.map(item) }] : []),
  ];
  return { mine, starter, all, pending, failed, groups };
}

/**
 * The deck shown by default: `preferredKey` when it is playable, else the first own deck that may
 * play Standard, else the first playable own deck, else the first starter.
 */
export function defaultDeck(
  choices: Pick<ReturnType<typeof useDeckChoices>, 'mine' | 'starter' | 'all'>,
  preferredKey: string | null,
): DeckOption | undefined {
  return (
    choices.all.find((o) => o.key === preferredKey && o.playable) ??
    choices.mine.find((o) => o.playable && searchBlocker('standard', o) === null) ??
    choices.mine.find((o) => o.playable) ??
    choices.starter.find((o) => o.playable)
  );
}

/** The select's placeholder for the load state. */
export const deckPlaceholder = (pending: boolean, count: number) =>
  pending ? 'Loading decks…' : count > 0 ? 'Pick a deck' : 'No decks';
