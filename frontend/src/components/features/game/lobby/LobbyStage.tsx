import {
  CUSTOM_CARDS_NOT_ALLOWED,
  LOBBY_FORMATS,
  LOBBY_MAX_PLAYERS,
  lobbyFormatDescription,
  lobbyFormatLabel,
  lobbyPlayerCount,
  lobbyStartBlocker,
  type LobbyParticipant,
  type LobbyStatus,
} from '@drasil/shared';
import {
  faCircleCheck,
  faCircleXmark,
  faCrown,
  faEye,
  faEyeSlash,
  faGamepad,
  faLock,
  faPlay,
  faUserXmark,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { CustomCardMark } from '../../../atoms/CustomCardMark';
import { GlassButton } from '../../../atoms/GlassButton';
import { GlassTile } from '../../../atoms/GlassTile';
import { IconButton } from '../../../atoms/IconButton';
import { PillRadio } from '../../../molecules/PillRadio';
import { FriendAvatar } from '../../friends/FriendAvatar';
import { LobbyDeckCard } from '../../gameLobby/LobbyDeckCard';
import { LobbyDeckDialog } from '../../gameLobby/LobbyDeckDialog';
import { StarterInfoCard } from '../../gameLobby/StarterInfoCard';
import { StarterMatchupsDialog } from '../../gameLobby/StarterMatchupsDialog';
import { defaultDeck, deckPlaceholder, useDeckChoices } from '../../gameLobby/deckChoices';
import { readQuickPlayPrefs } from '../../gameLobby/quickPlayStore';
import { FILLED } from '../end/RematchButton';
import { useGameRelay } from '../useGameRelay';
import { LobbySettings } from './LobbySettings';

const HEADLINE =
  'font-frutiger text-lg leading-5 font-bold text-[color:var(--headline-dodger)] [text-shadow:var(--headline-dodger-glow)]';

/** One participant: avatar, name, leader crown, role, deck state (Standard players), kick. */
function ParticipantRow({
  participant: p,
  me,
  leader,
  canKick,
  showDeck,
  formatLabel,
  customCardsAllowed,
  onKick,
}: {
  participant: LobbyParticipant;
  me: boolean;
  leader: boolean;
  canKick: boolean;
  showDeck: boolean;
  formatLabel: string;
  /** The room allows custom cards (ADR-091): names why a custom deck is not eligible. */
  customCardsAllowed: boolean;
  onKick: () => void;
}) {
  return (
    <li
      data-testid="lobby-participant"
      data-user-id={p.userId}
      data-role={p.role}
      className="flex min-h-11 items-center gap-2 rounded-md px-2 py-1 hover:bg-white/5"
    >
      <FriendAvatar
        user={{
          id: p.userId,
          displayName: p.displayName,
          avatarId: p.avatarId,
          discordAvatarUrl: p.discordAvatarUrl,
        }}
        className="size-8"
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-sky-50">
          <span className="truncate" title={p.displayName}>
            {p.displayName}
          </span>
          {me && <span className="shrink-0 text-xs text-white/50">(you)</span>}
          {leader && (
            <FontAwesomeIcon
              icon={faCrown}
              aria-label="Leader"
              title="Leader"
              data-testid="lobby-leader"
              className="shrink-0 text-xs text-amber-300"
            />
          )}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-white/60">
          <span data-testid="lobby-role">{p.role === 'player' ? 'Player' : 'Spectator'}</span>
          {showDeck && p.role === 'player' && (
            <span
              data-testid="lobby-deck-state"
              data-ready={!!p.deck?.eligible}
              className="flex min-w-0 items-center gap-1 truncate data-[ready=false]:text-amber-200/90 data-[ready=true]:text-emerald-300"
            >
              ·
              <FontAwesomeIcon
                icon={p.deck?.eligible ? faCircleCheck : faCircleXmark}
                aria-hidden
                className="text-[10px]"
              />
              {p.deck?.hasCustomCards && <CustomCardMark className="text-[10px]" />}
              <span className="truncate">
                {p.deck
                  ? `${p.deck.name}${
                      p.deck.eligible
                        ? ''
                        : p.deck.hasCustomCards && !customCardsAllowed
                          ? ' (custom cards)'
                          : ` (not ${formatLabel})`
                    }`
                  : 'No deck yet'}
              </span>
            </span>
          )}
        </span>
      </div>
      {canKick && (
        <IconButton
          aria-label={`Remove ${p.displayName}`}
          title="Remove from the lobby"
          onClick={onKick}
          className="hover:text-rose-300"
        >
          <FontAwesomeIcon icon={faUserXmark} />
        </IconButton>
      )}
    </li>
  );
}

/**
 * The lobby stage of a custom room (ADR-078) on `/game/:id`, before the leader starts: the room
 * card (participants with roles, leader crown and the leader's kick; format pills, editable by
 * the leader; the settings badges and the leader's settings editor; the own seat switch; the
 * leader's Start with its hint) beside the own
 * deck block (players in Standard: the Quick Play deck select and tile, the remembered Quick Play
 * deck preselected; Starter Matchups: the Starter card; spectators: a hint). Every change goes to
 * the room (`lobbyRequest`), which decides and echoes the new status; nothing is predicted.
 */
export function LobbyStage({ lobby, meId }: { lobby: LobbyStatus; meId: string }) {
  const { lobbyRequest } = useGameRelay();
  // Decks not allowed in the room's format are marked and disabled (ADR-080).
  const choices = useDeckChoices(lobby.format, lobby.customCardsAllowed);
  const [viewing, setViewing] = useState(false);
  const [aboutStarter, setAboutStarter] = useState(false);
  const hintId = useId();
  const me = lobby.participants.find((p) => p.userId === meId);
  const isLeader = lobby.leaderId === meId;
  // A deck format (ADR-080): the players bring their own decks; Starter Matchups: none.
  const ownDecks = lobby.format !== 'starter';
  const players = lobbyPlayerCount(lobby.participants);
  const blocker = lobbyStartBlocker(lobby);
  const player = me?.role === 'player';

  // The select shows the server's deck, else the remembered Quick Play deck (or the default).
  const deck = defaultDeck(choices, me?.deckKey ?? readQuickPlayPrefs(meId).deckKey);
  // A player without a deck on the server sends the preselected one once.
  const sent = useRef<string | null>(null);
  useEffect(() => {
    if (!player || me?.deckKey || !deck || choices.pending) return;
    if (sent.current === deck.key) return;
    sent.current = deck.key;
    lobbyRequest({ kind: 'deck', deckKey: deck.key });
  }, [player, me?.deckKey, deck, choices.pending, lobbyRequest]);

  return (
    <div
      data-testid="lobby-stage"
      className="mx-auto grid w-full max-w-screen-md gap-4 py-2 md:grid-cols-2"
    >
      <GlassTile tone="neutral" className="h-full">
        <section aria-label="Room" className="flex h-full flex-col gap-3 px-3 py-3">
          <div className="flex items-center justify-between gap-2 px-1">
            <h2 className={HEADLINE}>Lobby</h2>
            <span className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
              {/* The room settings at a glance; the leader edits them below (human 2026-11-11). */}
              {lobby.hasPassword && (
                <span
                  data-testid="lobby-password"
                  className="flex items-center gap-1.5 text-xs font-semibold text-amber-200"
                >
                  <FontAwesomeIcon icon={faLock} aria-hidden />
                  Password
                </span>
              )}
              <span
                data-testid="lobby-spectators"
                data-allowed={lobby.spectatorsAllowed}
                className="flex items-center gap-1.5 text-xs font-semibold data-[allowed=false]:text-rose-300 data-[allowed=true]:text-emerald-300"
              >
                <FontAwesomeIcon icon={lobby.spectatorsAllowed ? faEye : faEyeSlash} aria-hidden />
                {lobby.spectatorsAllowed ? 'Spectators allowed' : 'No spectators'}
              </span>
              <span
                data-testid="lobby-visibility"
                data-visibility={lobby.visibility}
                className="flex items-center gap-1.5 text-xs font-semibold data-[visibility=private]:text-rose-300 data-[visibility=public]:text-emerald-300"
              >
                <FontAwesomeIcon
                  icon={lobby.visibility === 'public' ? faEye : faEyeSlash}
                  aria-hidden
                />
                {lobby.visibility === 'public' ? 'Public' : 'Private'}
              </span>
              <span
                data-testid="lobby-custom-cards"
                data-allowed={lobby.customCardsAllowed}
                className="flex items-center gap-1.5 text-xs font-semibold data-[allowed=false]:text-white/55 data-[allowed=true]:text-[color:var(--custom-card-mark)]"
              >
                {lobby.customCardsAllowed ? (
                  <CustomCardMark label="Custom cards allowed" testId="lobby-custom-cards-mark" />
                ) : null}
                {lobby.customCardsAllowed ? 'Custom cards' : 'No custom cards'}
              </span>
            </span>
          </div>
          <ul aria-label="Participants" className="flex flex-col">
            {lobby.participants.map((p) => (
              <ParticipantRow
                key={p.userId}
                participant={p}
                me={p.userId === meId}
                leader={p.userId === lobby.leaderId}
                canKick={isLeader && p.userId !== meId}
                showDeck={ownDecks}
                formatLabel={lobbyFormatLabel(lobby.format)}
                customCardsAllowed={lobby.customCardsAllowed}
                onKick={() => lobbyRequest({ kind: 'kick', userId: p.userId })}
              />
            ))}
          </ul>
          <p className="px-1 text-xs text-white/50">
            Players {players}/{LOBBY_MAX_PLAYERS} · Spectators {lobby.participants.length - players}
          </p>
          <fieldset className="min-w-0">
            <legend className="sr-only">Format</legend>
            <div
              role="radiogroup"
              aria-label="Format"
              className="flex flex-wrap justify-center gap-2"
            >
              {LOBBY_FORMATS.map((format) => (
                <PillRadio
                  key={format}
                  name="lobby-format"
                  value={format}
                  label={lobbyFormatLabel(format)}
                  title={lobbyFormatDescription(format)}
                  disabled={!isLeader}
                  checked={lobby.format === format}
                  onChange={() => lobbyRequest({ kind: 'format', format })}
                />
              ))}
            </div>
          </fieldset>
          {isLeader && <LobbySettings lobby={lobby} />}
          <div className="mt-auto flex flex-col items-center gap-2">
            <div className="flex flex-wrap justify-center gap-2">
              {player ? (
                lobby.spectatorsAllowed && (
                  <GlassButton
                    blur={false}
                    size="sm"
                    icon={<FontAwesomeIcon icon={faEye} />}
                    onClick={() => lobbyRequest({ kind: 'role', role: 'spectator' })}
                  >
                    Spectate
                  </GlassButton>
                )
              ) : (
                <GlassButton
                  blur={false}
                  size="sm"
                  disabled={players >= LOBBY_MAX_PLAYERS}
                  icon={<FontAwesomeIcon icon={faGamepad} />}
                  onClick={() => lobbyRequest({ kind: 'role', role: 'player' })}
                >
                  Play
                </GlassButton>
              )}
              {isLeader && (
                <GlassButton
                  blur={false}
                  size="sm"
                  data-testid="lobby-start"
                  disabled={blocker !== null}
                  aria-describedby={blocker ? hintId : undefined}
                  icon={<FontAwesomeIcon icon={faPlay} />}
                  onClick={() => lobbyRequest({ kind: 'start' })}
                  className={cn(blocker === null && FILLED.green)}
                >
                  Start
                </GlassButton>
              )}
            </div>
            <p
              id={hintId}
              role="status"
              data-testid="lobby-hint"
              className="min-h-4 text-center text-xs text-amber-200/90"
            >
              {isLeader ? blocker : 'Waiting for the leader to start.'}
            </p>
          </div>
        </section>
      </GlassTile>

      <section
        aria-label="Your deck"
        className="flex flex-col items-center justify-center gap-3"
        data-testid="lobby-deck-column"
      >
        {!player ? (
          <p className="loose-label text-center text-sm text-white/70 nature:text-white/95">
            You are watching.
            {players < LOBBY_MAX_PLAYERS ? ' Press Play to take the free seat.' : ''}
          </p>
        ) : ownDecks ? (
          <>
            <LobbyDeckCard
              deck={choices.all.find((o) => o.key === (me?.deckKey ?? deck?.key))?.dto}
              select={{
                value: me?.deckKey ?? deck?.key ?? '',
                onChange: (key) => lobbyRequest({ kind: 'deck', deckKey: key }),
                disabled: choices.pending || choices.all.length === 0,
                placeholder: deckPlaceholder(choices.pending, choices.all.length),
                groups: choices.groups,
              }}
              onView={() => setViewing(true)}
            />
            {choices.failed && (
              <p role="alert" className="loose-label text-sm text-red-200">
                Decks are unavailable right now.
              </p>
            )}
            {/* ADR-091: why decks with custom cards are greyed out in the select. */}
            {!lobby.customCardsAllowed && choices.mine.some((o) => o.customBlocked) && (
              <p
                data-testid="lobby-custom-cards-hint"
                className="loose-label max-w-[286px] text-center text-xs text-amber-200/90"
              >
                {CUSTOM_CARDS_NOT_ALLOWED} Decks with custom cards cannot be picked.
              </p>
            )}
          </>
        ) : (
          <StarterInfoCard onInfo={() => setAboutStarter(true)} />
        )}
      </section>

      <LobbyDeckDialog
        deck={choices.all.find((o) => o.key === (me?.deckKey ?? deck?.key))?.dto ?? null}
        open={viewing}
        onClose={() => setViewing(false)}
      />
      <StarterMatchupsDialog open={aboutStarter} onClose={() => setAboutStarter(false)} />
    </div>
  );
}
