import {
  MARKER_KEYWORDS,
  MAX_KEYWORDS,
  TOKENS,
  battleAreaModifierTargets,
  detectStackKeywords,
  resolveGameCard,
  type CardInstance,
  type MarkerChanges,
  type MarkerKeyword,
  type Modifiers,
} from '@drasil/shared';
import { faMinus, faPlus } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId, useState, type ReactNode } from 'react';
import { useGameStore } from '../../../../state/gameStore';
import { GlassButton } from '../../../atoms/GlassButton';
import { GlassCheckbox } from '../../../atoms/GlassCheckbox';
import { GlassDialog } from '../../../atoms/GlassDialog';
import { useBoardDialogHost } from '../boardDialogHost';
import { boardUi, useBoardUi } from '../boardUiStore';
import { localCard } from '../cardFace';
import { useGameRelay, useGameSession } from '../useGameRelay';
import { colorEmoji } from '../zones/TopBadges';
import { CardListDialog } from './CardListDialog';
import { batchMoveEntries, dialogCardEntries, targetEntry } from './menuEntries';

/**
 * Legacy trash dialog: every trash card. Card menu: Activate Effect, Target Card; cards move
 * through choose mode (human 2026-10-29, divergence #77).
 */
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
      entriesFor={(card) => dialogCardEntries(sendAction, seat, card.uid)}
      batchEntries={(selected) => batchMoveEntries(sendAction, seat, selected, ['to-trash'])}
    />
  );
}

/**
 * The other seat's trash (left-click on its pile, human 2026-11-05, divergence #92): read-only,
 * newest first like the own; a card is inspectable (hover / tap: details) and its menu has only
 * "Target Card" (none for spectators). No choose mode, nothing moves.
 */
function OpponentTrashDialog({ side = 'top' }: { side?: 'top' | 'bottom' }) {
  const bottom = side === 'bottom';
  const open = useBoardUi((s) => (bottom ? s.specTrashOpen : s.oppTrashOpen));
  const trash = useGameStore((s) => s.game.players[bottom ? s.seat : s.seat === 0 ? 1 : 0].trash);
  const seat = useGameStore((s) => s.seat);
  const spectator = useGameSession((s) => s.spectator);
  const topName = useGameSession((s) => s.topName);
  const bottomName = useGameSession((s) => s.bottomName);
  const { sendAction } = useGameRelay();
  // Spectators (ADR-081): both trashes read-only, titled with the player's name.
  const title = spectator
    ? `${(bottom ? bottomName : topName) ?? 'Player'}'s Trash`
    : 'Opponent Trash';
  return (
    <CardListDialog
      open={open}
      onClose={() => boardUi.set(bottom ? { specTrashOpen: false } : { oppTrashOpen: false })}
      title={title}
      testId={bottom ? 'spec-trash-list' : 'opp-trash-list'}
      cards={[...trash].reverse()}
      menus={!spectator}
      entriesFor={(card) => [targetEntry(sendAction, seat, card.uid)]}
    />
  );
}

/**
 * Legacy StackDialog: one stack's cards top first. Card menu (every card): Activate Effect, Target
 * Card, Flip Card; cards move through choose mode (human 2026-10-29, divergence #77). Flipping
 * stays a single-card action (human 2026-11-03): the choose-mode bar has no Flip.
 */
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
  return (
    <CardListDialog
      open={stack !== null && cards.length > 0}
      onClose={() => boardUi.set({ stackDialog: null })}
      title="Stack"
      testId="stack-list"
      faceUp={false}
      cards={cards}
      entriesFor={(card) => dialogCardEntries(sendAction, seat, card.uid, { flip: true })}
      batchEntries={(selected) => batchMoveEntries(sendAction, seat, selected, ['to-battle'])}
    />
  );
}

/**
 * "Show Stack" of the own hand or security (human 2026-11-05, divergence #90): the zone in the
 * board's order (hand newest first as on the board, security top first), with the stack dialog's
 * card menu and choose mode. Visibility mirrors the board for the owner: hand faces shown (a
 * spectator, who has no menus anyway, would see only cards shown to it); security cards face
 * down unless face up or "Look at stack" is on. The card's own zone is omitted from the batch
 * moves for the hand; security keeps Security Top / Bottom (reorder, as on the board menu).
 */
function ZoneDialog() {
  const zone = useBoardUi((s) => s.zoneDialog);
  const peek = useBoardUi((s) => s.securityPeek);
  const hand = useGameStore((s) => s.hand);
  const security = useGameStore((s) => s.security);
  const seat = useGameStore((s) => s.seat);
  const spectator = useGameSession((s) => s.spectator);
  const { sendAction } = useGameRelay();
  const cards: CardInstance[] =
    zone === 'hand' ? [...hand].reverse() : zone === 'security' ? [...security] : [];
  return (
    <CardListDialog
      open={zone !== null && cards.length > 0}
      onClose={() => boardUi.set({ zoneDialog: null })}
      title={zone === 'hand' ? 'Hand' : 'Security'}
      testId={zone === 'hand' ? 'hand-list' : 'security-list'}
      faceUp={zone === 'hand' ? !spectator : peek}
      cards={cards}
      entriesFor={(card) =>
        dialogCardEntries(sendAction, seat, card.uid, { flip: zone === 'security' })
      }
      batchEntries={(selected) =>
        batchMoveEntries(sendAction, seat, selected, zone === 'hand' ? ['to-hand'] : [])
      }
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

/** Legacy ModifierMenu battle keywords, verbatim order, plus Rush (human 2026-11-11, #121). */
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
  'Rush',
  'Scapegoat',
  'Vortex',
];
const COLORS = ['Red', 'Green', 'Blue', 'Yellow', 'Purple', 'White', 'Black'];
const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/** The DP / security-attack row of the modifier dialogs: label, minus, value, plus. */
function ModifierStepper({
  label,
  value,
  onMinus,
  onPlus,
}: {
  label: string;
  value: string;
  onMinus: () => void;
  onPlus: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-32 text-sm">{label}</span>
      <GlassButton
        blur={false}
        size="icon"
        // The glass button defaults to a submit button: a step must never save the form.
        type="button"
        aria-label={`${label} minus`}
        className="size-8 text-[#ff5e70] max-sm:min-h-9 max-sm:min-w-9"
        onClick={onMinus}
      >
        <FontAwesomeIcon icon={faMinus} />
      </GlassButton>
      <output className="w-14 text-center font-awsum">{value}</output>
      <GlassButton
        blur={false}
        size="icon"
        type="button"
        aria-label={`${label} plus`}
        className="size-8 text-[#49fcbd] max-sm:min-h-9 max-sm:min-w-9"
        onClick={onPlus}
      >
        <FontAwesomeIcon icon={faPlus} />
      </GlassButton>
    </div>
  );
}

/**
 * The three marker toggles, legacy order; short labels with their emoji (human 2026-11-15; legacy:
 * "(Un)Mark as sick / stunned 💫", "(Un)Mark as taunted 💢", "(Un)Mark as immune").
 */
const MARKERS: { key: MarkerKeyword; name: string; emoji: ReactNode }[] = [
  { key: 'SICK', name: 'Sick', emoji: '💫' },
  { key: 'TAUNT', name: 'Taunted', emoji: '💢' },
  { key: 'IMMUNE', name: 'Immune', emoji: <span className="text-[cornflowerblue]">⛨</span> },
];

const markerLabel = (name: string, emoji: ReactNode) => (
  <>
    {name} {emoji}
  </>
);

function ModifierForm({
  uid,
  initial,
  auto,
}: {
  uid: string;
  initial: Modifiers;
  /** Keywords the board already shows by itself on this card; not offered as tags (human 2026-10-30). */
  auto: readonly string[];
}) {
  const seat = useGameStore((s) => s.seat);
  const { sendAction } = useGameRelay();
  const [m, setM] = useState<Modifiers>(initial);
  const tagCount = m.keywords.filter((k) => !MARKER_KEYWORDS.includes(k)).length;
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
  return (
    <form
      className="flex flex-col gap-3 px-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (!changed || m.colors.length === 0) return;
        boardUi.set({ modifierUid: null });
        sendAction({ type: 'setModifiers', seat, uid, modifiers: m });
      }}
    >
      <ModifierStepper
        label="DP"
        value={signed(m.plusDp)}
        onMinus={() => setM({ ...m, plusDp: m.plusDp - 1000 })}
        onPlus={() => setM({ ...m, plusDp: m.plusDp + 1000 })}
      />
      <ModifierStepper
        label="Security Attack"
        value={signed(m.plusSecurityAttacks)}
        onMinus={() => setM({ ...m, plusSecurityAttacks: m.plusSecurityAttacks - 1 })}
        onPlus={() => setM({ ...m, plusSecurityAttacks: m.plusSecurityAttacks + 1 })}
      />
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
      {/* Stored tags stay removable, also one the card now shows by itself (human 2026-10-30). */}
      <div className="flex flex-wrap gap-1" aria-label="Active keywords">
        {m.keywords
          .filter((k) => k !== 'SICK' && k !== 'TAUNT' && k !== 'IMMUNE')
          .map((k) => (
            <button
              key={k}
              type="button"
              title="Remove"
              onClick={() => setM({ ...m, keywords: m.keywords.filter((x) => x !== k) })}
              className="keyword-tag cursor-pointer bg-[rgba(110,48,5,0.9)] text-xs"
            >
              {k} ✕
            </button>
          ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        {MARKERS.map(({ key, name, emoji }) => (
          <GlassCheckbox
            key={key}
            label={markerLabel(name, emoji)}
            checked={m.keywords.includes(key)}
            onChange={() => toggleMarker(key)}
          />
        ))}
      </div>
      <fieldset className="rounded-lg border border-white/15 p-2">
        <legend className="px-1 text-xs text-white/70">Add Keyword Tag</legend>
        <div className="flex max-h-40 flex-wrap gap-1 overflow-y-auto">
          {BATTLE_KEYWORDS.filter((k) => !m.keywords.includes(k) && !auto.includes(k)).map((k) => (
            <button
              key={k}
              type="button"
              // At most MAX_KEYWORDS (10) tags, the SICK / TAUNT / IMMUNE markers not counted
              // (human 2026-11-15, divergence #134; legacy: 6, markers counted).
              disabled={tagCount >= MAX_KEYWORDS}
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

/**
 * Keywords the board shows by itself on `uid` (`detectStackKeywords`, the same source as the
 * badges): only a stack's top card has them. Non-React, read when the dialog opens.
 */
function autoKeywords(uid: string): string[] {
  const { game, seat, ctx } = useGameStore.getState();
  if (!ctx) return [];
  const p = game.players[seat];
  const stacks = p.breedingArea ? [...p.battleArea, p.breedingArea] : p.battleArea;
  const stack = stacks.find((x) => x.cards.at(-1)?.uid === uid);
  return stack ? detectStackKeywords(stack.cards, (id) => resolveGameCard(ctx, id)) : [];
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
      {found && uid && (
        <ModifierForm key={uid} uid={uid} initial={found.card.modifiers} auto={autoKeywords(uid)} />
      )}
    </GlassDialog>
  );
}

const MARKER_CHOICES: { value: boolean | undefined; label: string }[] = [
  { value: undefined, label: 'Leave' },
  { value: true, label: 'Mark' },
  { value: false, label: 'Unmark' },
];

/**
 * Battle-area "Set Modifiers" (human 2026-10-30, divergence #78): DP and security-attack values
 * added to every eligible top card, markers leave / mark / unmark; one `modifyBattleArea`.
 */
function BattleModifierForm() {
  const seat = useGameStore((s) => s.seat);
  const count = useGameStore((s) => {
    const ctx = s.ctx;
    if (!ctx) return 0;
    return battleAreaModifierTargets(s, (id) => resolveGameCard(ctx, id)).length;
  });
  const { sendAction } = useGameRelay();
  const [plusDp, setPlusDp] = useState(0);
  const [plusSec, setPlusSec] = useState(0);
  const [markers, setMarkers] = useState<MarkerChanges>({});
  const changed =
    plusDp !== 0 || plusSec !== 0 || Object.values(markers).some((v) => v !== undefined);
  const choose = (key: MarkerKeyword, value: boolean | undefined) => {
    const next = { ...markers };
    if (value === undefined) delete next[key];
    else next[key] = value;
    setMarkers(next);
  };
  return (
    <form
      className="flex flex-col gap-3 px-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (!changed || count === 0) return;
        boardUi.set({ battleModifiersOpen: false });
        sendAction({
          type: 'modifyBattleArea',
          seat,
          plusDp,
          plusSecurityAttacks: plusSec,
          markers,
        });
      }}
    >
      <p className="text-xs text-white/70" data-testid="battle-mods-count">
        Added to each of {count} {count === 1 ? 'card' : 'cards'}: the top Digimon of every stack
        and tamers with DP.
      </p>
      <ModifierStepper
        label="DP"
        value={signed(plusDp)}
        onMinus={() => setPlusDp(plusDp - 1000)}
        onPlus={() => setPlusDp(plusDp + 1000)}
      />
      <ModifierStepper
        label="Security Attack"
        value={signed(plusSec)}
        onMinus={() => setPlusSec(plusSec - 1)}
        onPlus={() => setPlusSec(plusSec + 1)}
      />
      {MARKERS.map(({ key, name, emoji }) => (
        <div key={key} role="group" aria-label={name} className="flex flex-wrap items-center gap-1">
          <span className="w-24 text-sm">{markerLabel(name, emoji)}</span>
          {MARKER_CHOICES.map((c) => (
            <button
              key={c.label}
              type="button"
              aria-pressed={markers[key] === c.value}
              onClick={() => choose(key, c.value)}
              className="cursor-pointer rounded-full border border-white/15 px-2 py-0.5 text-xs opacity-60 hover:bg-white/10 aria-pressed:bg-white/15 aria-pressed:opacity-100"
            >
              {c.label}
            </button>
          ))}
        </div>
      ))}
      <GlassButton blur={false} type="submit" disabled={!changed || count === 0}>
        SAVE VALUES
      </GlassButton>
    </form>
  );
}

function BattleModifierDialog() {
  const open = useBoardUi((s) => s.battleModifiersOpen);
  const titleId = useId();
  const host = useBoardDialogHost();
  return (
    <GlassDialog
      container={host}
      open={open}
      onClose={() => boardUi.set({ battleModifiersOpen: false })}
      labelledBy={titleId}
      header={
        <h2 id={titleId} className="pl-2 text-base font-semibold">
          Modifiers for all digimon in Battle Area
        </h2>
      }
    >
      {open && <BattleModifierForm />}
    </GlassDialog>
  );
}

/** Every board dialog; each subscribes to its own UI flag only. */
export function BoardDialogs() {
  return (
    <>
      <TrashDialog />
      <OpponentTrashDialog />
      <OpponentTrashDialog side="bottom" />
      <StackDialog />
      <ZoneDialog />
      <TokenDialog />
      <ModifierDialog />
      <BattleModifierDialog />
    </>
  );
}
