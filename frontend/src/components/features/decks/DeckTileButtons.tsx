import { faGlobe, faSlash, faThumbsUp } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { usePublishDeck, useVoteDeck } from '../../../data/publicDecks';
import { GlossButton } from '../../atoms/GlossButton';

/**
 * The small rectangular gloss button of the deck tile's format column (human 2026-11-11), between
 * the corner button and the format icons: 22×18, icon only.
 */
const SMALL =
  'relative h-[18px] min-h-0 w-[22px] gap-0 rounded-[4px] px-0 max-sm:min-h-0 [&>span:nth-child(1)]:rounded-[3px_3px_40%_40%] [&>span:nth-child(2)]:rounded-[0_0_3px_3px]';

/**
 * Publish toggle of an own deck (ADR-082). Not published (the default): a red globe struck through
 * by a red slash; published: a green globe. Click flips it (optimistic).
 */
export function DeckPublishButton({
  id,
  name,
  isPublic,
}: {
  id: string;
  name: string;
  isPublic: boolean;
}) {
  const publish = usePublishDeck();
  const label = isPublic ? `Unpublish ${name}` : `Publish ${name} (findable in Browse)`;
  return (
    <GlossButton
      type="button"
      aria-label={label}
      aria-pressed={isPublic}
      title={isPublic ? 'Unpublish deck' : 'Publish deck (findable in Browse)'}
      data-testid="deck-publish"
      data-public={isPublic}
      onClick={() => publish.mutate({ id, isPublic: !isPublic })}
      className={SMALL}
    >
      <span aria-hidden className="relative grid size-[11px] place-items-center">
        <FontAwesomeIcon
          icon={faGlobe}
          className={isPublic ? 'text-[11px] text-[#3ddc84]' : 'text-[11px] text-[#ff4d4d]'}
        />
        {!isPublic && (
          <FontAwesomeIcon
            icon={faSlash}
            data-testid="deck-publish-slash"
            className="absolute inset-0 m-auto text-[11px] text-[#ff4d4d] drop-shadow-[0_0_1px_rgba(0,0,0,0.9)]"
          />
        )}
      </span>
    </GlossButton>
  );
}

/**
 * Upvote toggle of a Browse tile (ADR-082) with the vote count beside it: aquamarine by default,
 * glowing dodger blue once I have upvoted. Own decks cannot be voted on (disabled).
 */
export function DeckVoteButton({
  id,
  name,
  votes,
  votedByMe,
  own,
}: {
  id: string;
  name: string;
  votes: number;
  votedByMe: boolean;
  own: boolean;
}) {
  const vote = useVoteDeck();
  const tone = votedByMe
    ? 'text-[dodgerblue] drop-shadow-[0_0_4px_rgba(30,144,255,0.95)]'
    : 'text-[aquamarine]';
  const label = own
    ? 'You cannot vote on your own deck'
    : votedByMe
      ? `Remove your upvote from ${name}`
      : `Upvote ${name}`;
  return (
    <span className="flex items-center gap-[3px]" data-testid="deck-vote" data-voted={votedByMe}>
      <GlossButton
        type="button"
        aria-label={label}
        aria-pressed={votedByMe}
        title={label}
        disabled={own}
        data-testid="deck-vote-button"
        onClick={() => vote.mutate({ id, up: !votedByMe })}
        className={`${SMALL} disabled:cursor-default disabled:opacity-60`}
      >
        <FontAwesomeIcon icon={faThumbsUp} aria-hidden className={`text-[10px] ${tone}`} />
      </GlossButton>
      <span
        data-testid="deck-vote-count"
        aria-label={`${votes} ${votes === 1 ? 'upvote' : 'upvotes'}`}
        className={`font-cousine text-[11px] leading-none ${tone}`}
      >
        {votes}
      </span>
    </span>
  );
}
