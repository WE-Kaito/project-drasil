import {
  faBan,
  faFlag,
  faUserCheck,
  faUserClock,
  faUserPlus,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useState, type ReactNode } from 'react';
import { useBlockUser, useSendFriendRequest } from '../../../data/friends';
import type { GlassMenuEntry } from '../../atoms/GlassMenu';
import { ReportUserDialog, type ReportTarget } from '../reports/ReportUserDialog';
import { ConfirmUserDialog, type ConfirmUserAction } from './ConfirmUserDialog';
import { useFriendState } from './useFriendState';

/** Another user a menu is about, and what a report from it names (ADR-083 / ADR-084). */
export interface UserMenuTarget {
  userId: string;
  displayName: string;
  report: Pick<ReportTarget, 'context' | 'ref'>;
}

/**
 * The user entries of a menu about another user (ADR-075, ADR-083): "Add friend" (or the state:
 * "Friends" / "Request sent"; an incoming request is accepted), "Block" (asks first) and
 * "Report" (the report dialog naming `report`). Used by the opponent avatar menu and the
 * spectator chat (ADR-084). Render `dialogs` next to the menu; `entries` is empty without a
 * target.
 */
export function useUserMenu(target: UserMenuTarget | null): {
  entries: GlassMenuEntry[];
  dialogs: ReactNode;
} {
  const [confirm, setConfirm] = useState<ConfirmUserAction | null>(null);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const relation = useFriendState(target?.userId);
  const sendRequest = useSendFriendRequest();
  const block = useBlockUser();

  const dialogs = (
    <>
      <ConfirmUserDialog
        action={confirm}
        onClose={() => setConfirm(null)}
        onConfirm={(action) => block.mutate({ userId: action.userId })}
      />
      <ReportUserDialog target={report} onClose={() => setReport(null)} />
    </>
  );
  if (!target) return { entries: [], dialogs };
  const { userId, displayName: name } = target;

  const known = relation === 'friend' || relation === 'outgoing';
  const entries: GlassMenuEntry[] = [
    known
      ? {
          id: 'add-friend',
          label: relation === 'friend' ? 'Friends' : 'Request sent',
          icon: <FontAwesomeIcon icon={relation === 'friend' ? faUserCheck : faUserClock} />,
          disabled: true,
          onSelect: () => {},
        }
      : {
          id: 'add-friend',
          label: relation === 'incoming' ? 'Accept friend request' : 'Add friend',
          icon: <FontAwesomeIcon icon={faUserPlus} />,
          onSelect: () => sendRequest.mutate({ userId }),
        },
    {
      id: 'block',
      label: relation === 'blocked' ? 'Blocked' : 'Block',
      icon: <FontAwesomeIcon icon={faBan} />,
      disabled: relation === 'blocked',
      onSelect: () => setConfirm({ kind: 'block', userId, displayName: name }),
    },
    {
      id: 'report',
      label: 'Report',
      icon: <FontAwesomeIcon icon={faFlag} />,
      onSelect: () => setReport({ userId, displayName: name, ...target.report }),
    },
  ];
  return { entries, dialogs };
}
