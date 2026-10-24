import { TOKENS, type CardInstance, type Modifiers } from '@drasil/shared';
import { faMinus, faPlus } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '../../../../state/gameStore';
import { GlassButton } from '../../../atoms/GlassButton';
import { GlassCheckbox } from '../../../atoms/GlassCheckbox';
import { GlassDialog } from '../../../atoms/GlassDialog';
import { useBoardDialogHost } from '../boardDialogHost';
import { boardUi, useBoardUi } from '../boardUiStore';
import { localCard } from '../cardFace';
import { formatLogLine } from '../log/describeAction';
import { useGameRelay } from '../useGameRelay';
import { colorEmoji } from '../zones/TopBadges';
import { CardListDialog } from './CardListDialog';
import { activateEffect, moveEntries, targetCard } from './menuEntries';

/** Legacy trash dialog: every trash card; move it on from its menu. */
function TrashDialog() {
  const open = useBoardUi((s) => s.trashOpen);
  const trash = useGameStore((s) => s.trash);
  const seat = useGameStore((s) => s.seat);
  const { sendAction } = useGameRelay();
  return (
    <CardListDialog
      open={open}
      onClose={() => boardUi.set({ trashOpen: false })}
      title="Trash"
      testId="trash-list"
      cards={[...trash].reverse()}
      entriesFor={(card) => [
        {
          id: 'effect',
          label: 'Activate Effect',
          onSelect: () => activateEffect(sendAction, seat, card.uid),
        },
        ...moveEntries(sendAction, seat, { uid: card.uid, zone: 'trash' }, { battle: true }).filter(
          (e) => e.id !== 'to-trash',
        ),
      ]}
    />
  );
}

/** Legacy StackDialog: one stack's cards top first, with the field actions. */
function StackDialog() {
  const stackId = useBoardUi((s) => s.stackDialog);
  const stack = useGameStore((s) =>
    stackId
      ? (s.battleArea.find((x) => x.id === stackId) ??
        (s.breedingArea?.id === stackId ? s.breedingArea : null))
      : null,
  );
  const seat = useGameStore((s) => s.seat);
  const { sendAction } = useGameRelay();
  const cards: CardInstance[] = stack ? [...stack.cards].reverse().concat(stack.linked) : [];
  const zone =
    stack && useGameStore.getState().breedingArea?.id === stack.id ? 'breedingArea' : 'battleArea';
  return (
    <CardListDialog
      open={stack !== null && cards.length > 0}
      onClose={() => boardUi.set({ stackDialog: null })}
      title="Stack"
      testId="stack-list"
      faceUp={false}
      cards={cards}
      entriesFor={(card) => [
        {
          id: 'effect',
          label: 'Activate Effect',
          onSelect: () => activateEffect(sendAction, seat, card.uid),
        },
        {
          id: 'target',
          label: 'Target Card',
          onSelect: () => targetCard(sendAction, seat, card.uid),
        },
        {
          id: 'flip',
          label: 'Flip Card',
          separatorBefore: true,
          onSelect: () => sendAction({ type: 'flip', seat, uid: card.uid }),
        },
        ...moveEntries(sendAction, seat, {
          uid: card.uid,
          zone,
          linked: stack?.linked.some((c) => c.uid === card.uid) ?? false,
        }),
      ]}
    />
  );
}

/** Legacy TokenModal: the 19 tokens; a pick spawns a token stack at the end of the battle area. */
function TokenDialog() {
  const open = useBoardUi((s) => s.tokenOpen);
  const seat = useGameStore((s) => s.seat);
  const { sendAction } = useGameRelay();
  const titleId = useId();
  const host = useBoardDialogHost();
  return (
    <GlassDialog
      container={host}
      open={open}
      onClose={() => boardUi.set({ tokenOpen: false })}
      labelledBy={titleId}
      size="lg"
      header={
        <h2 id={titleId} className="pl-2 text-base font-semibold">
          Choose a token to place
        </h2>
      }
    >
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-2">
        {TOKENS.map((t) => (
          <li key={t.uniqueCardNumber}>
            <button
              type="button"
              onClick={() => {
                boardUi.set({ tokenOpen: false });
                // TODO(sounds): playPlaceCardSfx
                sendAction({ type: 'createToken', seat, tokenId: t.uniqueCardNumber });
              }}
              className="flex w-full cursor-pointer flex-col items-center gap-1 rounded-lg p-1 text-xs hover:bg-white/10"
            >
              <img src={t.imgUrl} alt="" className="h-[98px] w-[70px] rounded-[5px] object-cover" />
              <span className="line-clamp-2 text-center">{t.name}</span>
            </button>
          </li>
        ))}
      </ul>
    </GlassDialog>
  );
}

/** Legacy ModifierMenu battle keywords, verbatim order. */
const BATTLE_KEYWORDS = [
  'Alliance',
  'Alliance ×2',
  'Arm. Purge',
  'Ascension',
  'Barrier',
  'Blitz',
  'Blocker',
  'Collision',
  'Decoy',
  'Decode',
  'Evade',
  'Engage',
  'Execute',
  'Fortitude',
  'Fragment',
  'Guard',
  'Ice Armor',
  'Ice Clad',
  'Jamming',
  'Mat. Save',
  'Overclock',
  'Partition',
  'Piercing',
  'Progress',
  'Raid',
  'Reboot',
  'Retaliation',
  'Retal. ×2',
  'Scapegoat',
  'Vortex',
];
const COLORS = ['Red', 'Green', 'Blue', 'Yellow', 'Purple', 'White', 'Black'];
const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

function ModifierForm({ uid, initial }: { uid: string; initial: Modifiers }) {
  const seat = useGameStore((s) => s.seat);
  const { sendAction } = useGameRelay();
  const [m, setM] = useState<Modifiers>(initial);
  const toggleMarker = (k: string) =>
    setM({
      ...m,
      keywords: m.keywords.includes(k) ? m.keywords.filter((x) => x !== k) : [...m.keywords, k],
    });
  const changed =
    m.plusDp !== initial.plusDp ||
    m.plusSecurityAttacks !== initial.plusSecurityAttacks ||
    m.keywords.join('|') !== initial.keywords.join('|') ||
    m.colors.join('|') !== initial.colors.join('|');
  const stepper = (label: string, value: string, minus: () => void, plus: () => void) => (
    <div className="flex items-center gap-2">
      <span className="w-32 text-sm">{label}</span>
      <GlassButton
        blur={false}
        size="icon"
        aria-label={`${label} minus`}
        className="size-8 text-[#ff5e70] max-sm:min-h-9 max-sm:min-w-9"
        onClick={minus}
      >
        <FontAwesomeIcon icon={faMinus} />
      </GlassButton>
      <output className="w-14 text-center font-awsum">{value}</output>
      <GlassButton
        blur={false}
        size="icon"
        aria-label={`${label} plus`}
        className="size-8 text-[#49fcbd] max-sm:min-h-9 max-sm:min-w-9"
        onClick={plus}
      >
        <FontAwesomeIcon icon={faPlus} />
      </GlassButton>
    </div>
  );
  return (
    <form
      className="flex flex-col gap-3 px-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (!changed || m.colors.length === 0) return;
        boardUi.set({ modifierUid: null });
        // TODO(sounds): playModifyCardSfx
        sendAction({ type: 'setModifiers', seat, uid, modifiers: m });
      }}
    >
      {stepper(
        'DP',
        signed(m.plusDp),
        () => setM({ ...m, plusDp: m.plusDp - 1000 }),
        () => setM({ ...m, plusDp: m.plusDp + 1000 }),
      )}
      {stepper(
        'Security Attack',
        signed(m.plusSecurityAttacks),
        () => setM({ ...m, plusSecurityAttacks: m.plusSecurityAttacks - 1 }),
        () => setM({ ...m, plusSecurityAttacks: m.plusSecurityAttacks + 1 }),
      )}
      <div className="flex flex-wrap items-center gap-1">
        <span className="w-32 text-sm">Treated as:</span>
        {COLORS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={c}
            aria-pressed={m.colors.includes(c)}
            onClick={() =>
              setM({
                ...m,
                colors: m.colors.includes(c)
                  ? m.colors.filter((x) => x !== c)
                  : m.colors.length < 3
                    ? [...m.colors, c]
                    : m.colors,
              })
            }
            className="grid size-8 cursor-pointer place-items-center rounded-md opacity-40 aria-pressed:bg-white/15 aria-pressed:opacity-100"
          >
            {colorEmoji(c)}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-1" aria-label="Active keywords">
        {m.keywords
          .filter((k) => k !== 'SICK' && k !== 'TAUNT' && k !== 'IMMUNE')
          .map((k) => (
            <button
              key={k}
              type="button"
              title="Remove"
              onClick={() => setM({ ...m, keywords: m.keywords.filter((x) => x !== k) })}
              className="cursor-pointer rounded-full bg-[rgba(110,48,5,0.9)] px-2 py-0.5 text-xs"
            >
              {k} ✕
            </button>
          ))}
      </div>
      <GlassCheckbox
        label="(Un)Mark as sick / stunned 💫"
        checked={m.keywords.includes('SICK')}
        onChange={() => toggleMarker('SICK')}
      />
      <GlassCheckbox
        label="(Un)Mark as taunted 💢"
        checked={m.keywords.includes('TAUNT')}
        onChange={() => toggleMarker('TAUNT')}
      />
      <GlassCheckbox
        label="(Un)Mark as immune"
        checked={m.keywords.includes('IMMUNE')}
        onChange={() => toggleMarker('IMMUNE')}
      />
      <fieldset className="rounded-lg border border-white/15 p-2">
        <legend className="px-1 text-xs text-white/70">Add Keyword Tag</legend>
        <div className="flex max-h-40 flex-wrap gap-1 overflow-y-auto">
          {BATTLE_KEYWORDS.filter((k) => !m.keywords.includes(k)).map((k) => (
            <button
              key={k}
              type="button"
              // Legacy: the 6-tag limit counted the SICK / TAUNT / IMMUNE markers too.
              disabled={m.keywords.length >= 6}
              onClick={() => setM({ ...m, keywords: [...m.keywords, k] })}
              className="cursor-pointer rounded-full border border-white/15 px-2 py-0.5 text-xs hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {k}
            </button>
          ))}
        </div>
      </fieldset>
      <GlassButton blur={false} type="submit" disabled={!changed || m.colors.length === 0}>
        SAVE VALUES
      </GlassButton>
    </form>
  );
}

/** Legacy "Set Modifiers" submenu as a dialog (DP, sec. attack, colours, keyword tags, markers). */
function ModifierDialog() {
  const uid = useBoardUi((s) => s.modifierUid);
  const titleId = useId();
  const host = useBoardDialogHost();
  const found = uid ? localCard(uid) : null;
  return (
    <GlassDialog
      container={host}
      open={found !== null}
      onClose={() => boardUi.set({ modifierUid: null })}
      labelledBy={titleId}
      header={
        <h2 id={titleId} className="pl-2 text-base font-semibold">
          Modifiers
        </h2>
      }
    >
      {found && uid && <ModifierForm key={uid} uid={uid} initial={found.card.modifiers} />}
    </GlassDialog>
  );
}

/** Log lines (legacy GameChatLog field updates), newest last. */
export function LogList() {
  const log = useGameStore(useShallow((s) => s.log));
  const seat = useGameStore((s) => s.seat);
  return (
    <ol
      data-testid="log"
      className="flex max-h-64 flex-col gap-1 overflow-y-auto px-3 pb-3 text-sm"
    >
      {log.length === 0 && <li className="text-white/40">Nothing yet.</li>}
      {log.map((e) => (
        <li key={e.id} className="rounded bg-white/5 px-2 py-1">
          {formatLogLine(e.text, e.seat === seat)}
        </li>
      ))}
    </ol>
  );
}

function LogDialog() {
  const open = useBoardUi((s) => s.logOpen);
  const titleId = useId();
  const host = useBoardDialogHost();
  return (
    <GlassDialog
      container={host}
      open={open}
      onClose={() => boardUi.set({ logOpen: false })}
      labelledBy={titleId}
      header={
        <h2 id={titleId} className="pl-2 text-base font-semibold">
          Log
        </h2>
      }
    >
      {open && <LogList />}
    </GlassDialog>
  );
}

/** Every board dialog; each subscribes to its own UI flag only. */
export function BoardDialogs() {
  return (
    <>
      <TrashDialog />
      <StackDialog />
      <TokenDialog />
      <ModifierDialog />
      <LogDialog />
    </>
  );
}
