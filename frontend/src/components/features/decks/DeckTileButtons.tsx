import { faGlobe, faSlash, faThumbsUp } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { usePublishDeck, useVoteDeck } from '../../../data/publicDecks';

/**
 * The deck tile's corner control (human 2026-11-12): flush with the frame's top and right edge,
 * as high as the glassy title band (24 px, ending at the black inner box) and rounded like the
 * frame's top right corner. No visible body; on hover a cornflower blue gradient (left 0 % to
 * right 20 % opacity) lights the area and the icon glows.
 */
const TAB_BUTTON =
  'flex h-[24px] min-w-[48px] cursor-pointer items-center justify-center gap-[3px] rounded-[0_12px_0_0] bg-transparent px-[12px] transition-[background-image,filter] hover:bg-[linear-gradient(to_right,rgba(100,149,237,0)_0%,rgba(100,149,237,0.2)_100%)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#57abff] disabled:cursor-default disabled:opacity-60 disabled:hover:bg-none [&_svg]:transition-[filter] hover:[&_svg]:drop-shadow-[0_0_4px_rgba(100,149,237,0.95)] disabled:hover:[&_svg]:drop-shadow-none';

/**
 * Publish toggle of an own deck (ADR-082), the tile's corner tab. Not published (the default): a
 * red globe struck through by a red slash; published: a green globe. Click flips it (optimistic).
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
    <button
      type="button"
      aria-label={label}
      aria-pressed={isPublic}
      title={isPublic ? 'Unpublish deck' : 'Publish deck (findable in Browse)'}
      data-testid="deck-publish"
      data-public={isPublic}
      onClick={() => publish.mutate({ id, isPublic: !isPublic })}
      className={TAB_BUTTON}
    >
      <span aria-hidden className="relative grid size-[12px] place-items-center">
        <FontAwesomeIcon
          icon={faGlobe}
          className={isPublic ? 'text-[12px] text-[#3ddc84]' : 'text-[12px] text-[#ff4d4d]'}
        />
        {!isPublic && (
          <FontAwesomeIcon
            icon={faSlash}
            data-testid="deck-publish-slash"
            className="absolute inset-0 m-auto text-[12px] text-[#ff4d4d] drop-shadow-[0_0_1px_rgba(0,0,0,0.9)]"
          />
        )}
      </span>
    </button>
  );
}

/**
 * Upvote toggle of a Browse tile (ADR-082), the tile's corner tab, with the vote count beside the
 * thumb: aquamarine by default, glowing dodger blue once I have upvoted. Own decks cannot be voted
 * on (disabled).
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
    <span className="flex" data-testid="deck-vote" data-voted={votedByMe}>
      <button
        type="button"
        aria-label={label}
        aria-pressed={votedByMe}
        title={label}
        disabled={own}
        data-testid="deck-vote-button"
        onClick={() => vote.mutate({ id, up: !votedByMe })}
        className={TAB_BUTTON}
      >
        <FontAwesomeIcon icon={faThumbsUp} aria-hidden className={`text-[11px] ${tone}`} />
        <span
          data-testid="deck-vote-count"
          aria-hidden
          className={`font-cousine text-[11px] leading-none ${tone}`}
        >
          {votes}
        </span>
      </button>
    </span>
  );
}
