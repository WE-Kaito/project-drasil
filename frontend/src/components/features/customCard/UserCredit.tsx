import { faUser } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

/**
 * The creator's account behind the entered illustrator (human 2026-11-16): "(<user icon> name)".
 * Rendered next to `Card.illustrator`, never stored in it: the field stays what the user typed, the
 * account is whoever is logged in (on save: the card's owner).
 */
export function UserCredit({ name }: { name: string }) {
  return (
    <span data-testid="custom-card-user-credit">
      (<FontAwesomeIcon icon={faUser} aria-label="Creator" className="mr-[0.25em] text-[0.85em]" />
      {name})
    </span>
  );
}
