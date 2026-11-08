import { faCircleCheck, faCircleXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId } from 'react';
import { useGlobalChat } from '../../../../state/globalChatStore';
import { GlassButton } from '../../../atoms/GlassButton';
import { GlassDialog } from '../../../atoms/GlassDialog';
import { FILLED } from '../../game/end/RematchButton';
import { deleteGlobalChat } from './useGlobalChatConnection';

/**
 * "Delete this message?" for an own chat message (human 2026-11-08), styled like the leave-game /
 * finishing-blow answers (filled No / Yes, 48 px apart). A top-level message with replies adds
 * "Its replies are deleted too." Closes by itself when the message disappears meanwhile.
 */
export function DeleteMessageDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const message = useGlobalChat((s) => (id === null ? undefined : s.byId[id]));
  const titleId = useId();
  const withReplies = message !== undefined && message.parentId === null && message.replyCount > 0;
  return (
    <GlassDialog
      open={message !== undefined}
      onClose={onClose}
      labelledBy={titleId}
      header={
        <h2 id={titleId} className="pl-2 text-base font-semibold">
          Delete message
        </h2>
      }
    >
      <div data-testid="delete-message-dialog" className="flex flex-col gap-4 p-2">
        <div className="flex flex-col gap-1 text-sm text-white/85">
          <p>Delete this message?</p>
          {withReplies && <p>Its replies are deleted too.</p>}
        </div>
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
              if (id !== null) deleteGlobalChat(id);
              onClose();
            }}
          >
            Yes
          </GlassButton>
        </div>
      </div>
    </GlassDialog>
  );
}
