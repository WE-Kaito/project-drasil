import {
  faBan,
  faFlag,
  faUserCheck,
  faUserClock,
  faUserPlus,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useState } from 'react';
import { useBlockUser, useSendFriendRequest } from '../../../../data/friends';
import { GlassMenu, type GlassMenuEntry } from '../../../atoms/GlassMenu';
import { ConfirmUserDialog, type ConfirmUserAction } from '../../friends/ConfirmUserDialog';
import { useFriendState } from '../../friends/useFriendState';
import { ReportUserDialog, type ReportTarget } from '../../reports/ReportUserDialog';
import { useGameSession } from '../useGameRelay';

/**
 * Online games with a real opponent (ADR-075): a click on the opponent's avatar opens a small menu
 * with "Add friend" (or the state: "Friends" / "Request sent"; an incoming request is accepted),
 * "Block" (asks first) and "Report" (ADR-083, the report dialog with this game as `ref`). The trigger is a transparent button over the avatar; no hover state
 * in React, cards untouched.
 */
export function OpponentAvatarMenu({ userId, name }: { userId: string; name: string }) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [confirm, setConfirm] = useState<ConfirmUserAction | null>(null);
  const relation = useFriendState(userId);
  const sendRequest = useSendFriendRequest();
  const block = useBlockUser();
  const gameId = useGameSession((s) => s.gameId);
  const [report, setReport] = useState<ReportTarget | null>(null);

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
    // ADR-083: the report names this game.
    {
      id: 'report',
      label: 'Report',
      icon: <FontAwesomeIcon icon={faFlag} />,
      onSelect: () => setReport({ userId, displayName: name, context: 'game', ref: gameId }),
    },
  ];

  return (
    <>
      <button
        type="button"
        aria-label={`Player options for ${name}`}
        aria-haspopup="menu"
        data-testid="opp-avatar-button"
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setMenu({ x: rect.left, y: rect.bottom });
        }}
        className="absolute inset-0 m-auto block size-[min(128px,100cqw,100cqh)] cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-sky-300 compact:size-full"
      />
      <GlassMenu
        open={menu !== null}
        x={menu?.x ?? 0}
        y={menu?.y ?? 0}
        onClose={() => setMenu(null)}
        label={`Player options for ${name}`}
        entries={entries}
      />
      <ConfirmUserDialog
        action={confirm}
        onClose={() => setConfirm(null)}
        onConfirm={(action) => block.mutate({ userId: action.userId })}
      />
      <ReportUserDialog target={report} onClose={() => setReport(null)} />
    </>
  );
}
