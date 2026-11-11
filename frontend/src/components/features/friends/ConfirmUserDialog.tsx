import { faCircleCheck, faCircleXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId } from 'react';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassDialog } from '../../atoms/GlassDialog';
import { FILLED } from '../game/end/RematchButton';

export interface ConfirmUserAction {
  /** `ban` / `unban`: the admin area (ADR-083). */
  kind: 'unfriend' | 'block' | 'ban' | 'unban';
  userId: string;
  displayName: string;
}

const COPY = {
  unfriend: {
    title: 'Remove friend',
    question: (name: string) => `Remove ${name} from your friends?`,
  },
  block: {
    title: 'Block player',
    question: (name: string) =>
      `Block ${name}? You will no longer see their chat messages, and they cannot send you requests or be matched with you.`,
  },
  ban: {
    title: 'Ban player',
    question: (name: string) =>
      `Ban ${name}? They are signed out of every room at once and can no longer use the app.`,
  },
  unban: {
    title: 'Unban player',
    question: (name: string) => `Unban ${name}? They can sign in and play again.`,
  },
} as const;

/**
 * "Remove friend" / "Block player" / "Ban player" / "Unban player" confirmation, styled like the delete-message dialog (filled
 * No / Yes, 48 px apart). Escape / the close button = No.
 */
export function ConfirmUserDialog({
  action,
  onConfirm,
  onClose,
}: {
  action: ConfirmUserAction | null;
  onConfirm: (action: ConfirmUserAction) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const copy = action ? COPY[action.kind] : null;
  return (
    <GlassDialog
      open={action !== null}
      onClose={onClose}
      labelledBy={titleId}
      header={
        <h2 id={titleId} className="pl-2 text-base font-semibold">
          {copy?.title}
        </h2>
      }
    >
      {action && (
        <div data-testid="confirm-user-dialog" className="flex flex-col gap-4 p-2">
          <p className="max-w-80 text-sm text-white/85">{copy?.question(action.displayName)}</p>
          <div className="flex justify-center gap-12">
            <GlassButton
              blur={false}
              size="sm"
              className={FILLED.red}
              icon={<FontAwesomeIcon icon={faCircleXmark} />}
              onClick={onClose}
            >
              No
            </GlassButton>
            <GlassButton
              blur={false}
              size="sm"
              className={FILLED.green}
              icon={<FontAwesomeIcon icon={faCircleCheck} />}
              onClick={() => {
                onConfirm(action);
                onClose();
              }}
            >
              Yes
            </GlassButton>
          </div>
        </div>
      )}
    </GlassDialog>
  );
}
