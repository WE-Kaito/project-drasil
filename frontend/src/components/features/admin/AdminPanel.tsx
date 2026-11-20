import {
  SYSTEM_REPORTER_NAME,
  type AdminUser,
  type ReportedUser,
  type SystemReportEntry,
} from '@drasil/shared';
import {
  faFileCircleExclamation,
  faGavel,
  faPersonCircleExclamation,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useId, useState, type ReactNode } from 'react';
import {
  useAdminBans,
  useAdminReports,
  useAdminSearch,
  useReportDetails,
} from '../../../data/admin';
import { IconButton } from '../../atoms/IconButton';
import { SectionTitle, UserRow } from '../../molecules/UserRow';
import type { ConfirmUserAction } from '../friends/ConfirmUserDialog';
import { FriendAvatar } from '../friends/FriendAvatar';
import { AdminUploadsTab } from './AdminUploadsTab';
import { AdminUserList } from './AdminUserList';

/** Search debounce (ms). */
const SEARCH_DELAY_MS = 300;

type Tab = 'bans' | 'reports' | 'uploads';

const TAB_LABEL: Record<Tab, string> = { bans: 'Bans', reports: 'Reports', uploads: 'Uploads' };

/**
 * The gavel of a row: Ban (red) / Unban (green) after a confirmation; admins cannot be banned
 * from here (the server refuses too), so their row shows "Admin" instead.
 */
function BanButton({
  user,
  onConfirm,
}: {
  user: AdminUser;
  onConfirm: (action: ConfirmUserAction) => void;
}) {
  if (user.isAdmin) {
    return (
      <span data-testid="admin-tag" className="px-2 text-[11px] font-semibold text-amber-300/80">
        Admin
      </span>
    );
  }
  const action = user.banned ? 'unban' : 'ban';
  return (
    <IconButton
      aria-label={`${user.banned ? 'Unban' : 'Ban'} ${user.displayName}`}
      title={user.banned ? 'Unban' : 'Ban'}
      data-testid="ban-button"
      data-banned={user.banned}
      onClick={() => onConfirm({ kind: action, userId: user.id, displayName: user.displayName })}
      className="text-rose-300 hover:text-rose-200 data-[banned=true]:text-emerald-300 data-[banned=true]:hover:text-emerald-200"
    >
      <FontAwesomeIcon icon={faGavel} />
    </IconButton>
  );
}

const userRow = (user: AdminUser, testId: string, actions: ReactNode, footer?: ReactNode) => (
  <UserRow
    key={user.id}
    userId={user.id}
    displayName={user.displayName}
    avatar={<FriendAvatar user={user} />}
    detail={user.discordId}
    testId={testId}
    footer={footer}
  >
    {actions}
  </UserRow>
);

/** Bans: a debounced search (name substring or exact Discord id); without one the banned users. */
function BansTab({ onConfirm }: { onConfirm: (action: ConfirmUserAction) => void }) {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);
  const search = useAdminSearch(q);
  const bans = useAdminBans();
  return (
    <div className="flex min-h-0 flex-col gap-1">
      <div className="px-1 pt-1">
        {/* A plain field on the panel's glass (no second glass layer). */}
        <input
          type="search"
          aria-label="Search players"
          placeholder="Name or Discord ID"
          autoComplete="off"
          maxLength={64}
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="h-8 w-full rounded-md border border-[color:var(--glass-border)] bg-white/5 px-2.5 text-sm text-white outline-none placeholder:text-white/40 focus-visible:border-sky-300/80 max-sm:h-10"
        />
      </div>
      {q !== '' ? (
        <section aria-label="Search results">
          <SectionTitle>Results</SectionTitle>
          <AdminUserList
            query={search}
            label="Search results"
            testId="admin-search-list"
            empty="No player found."
            renderRow={(user) =>
              userRow(user, 'admin-user-row', <BanButton user={user} onConfirm={onConfirm} />)
            }
          />
        </section>
      ) : (
        <section aria-label="Banned players">
          <SectionTitle>Banned</SectionTitle>
          <AdminUserList
            query={bans}
            label="Banned players"
            testId="admin-bans-list"
            empty="Nobody is banned."
            renderRow={(user) =>
              userRow(user, 'admin-user-row', <BanButton user={user} onConfirm={onConfirm} />)
            }
          />
        </section>
      )}
    </div>
  );
}

type Breakdown = 'reasons' | 'reporters' | null;

/**
 * The SYSTEM reports among the active ones (ADR-090): reason, time and the rejected image URL as
 * text (a link, never an embedded image), below either breakdown.
 */
function SystemReports({ reports }: { reports: readonly SystemReportEntry[] }) {
  if (reports.length === 0) return null;
  return (
    <div data-testid="system-reports" className="mt-1.5 border-t border-white/10 pt-1.5">
      <p className="mb-0.5 font-semibold tracking-[1px] text-sky-200">
        {SYSTEM_REPORTER_NAME} reports
      </p>
      <ul className="flex flex-col gap-1">
        {reports.map((r, i) => (
          <li key={`${r.createdAt}:${i}`} data-testid="system-report" className="flex flex-col">
            <span className="flex justify-between gap-3">
              <span>{r.reason}</span>
              <span className="text-white/50 tabular-nums">
                {new Date(r.createdAt).toLocaleString()}
              </span>
            </span>
            {/* The server only stores checked https URLs; anything else stays plain text. */}
            {r.ref && !r.ref.startsWith('https://') && <span className="break-all">{r.ref}</span>}
            {r.ref?.startsWith('https://') && (
              <a
                href={r.ref}
                target="_blank"
                rel="noopener noreferrer nofollow"
                data-testid="system-report-url"
                className="break-all text-sky-300 underline-offset-2 hover:underline"
              >
                {r.ref}
              </a>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One reported user: gavel, the two stats; a stat opens its breakdown inside the tile. */
function ReportedRow({
  user,
  onConfirm,
}: {
  user: ReportedUser;
  onConfirm: (action: ConfirmUserAction) => void;
}) {
  const [open, setOpen] = useState<Breakdown>(null);
  const details = useReportDetails(user.id, open !== null);
  const panelId = useId();
  const toggle = (which: Exclude<Breakdown, null>) => setOpen(open === which ? null : which);
  const stat =
    'flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-md px-1.5 text-xs font-semibold tabular-nums text-amber-200 outline-none hover:bg-white/10 focus-visible:ring-1 focus-visible:ring-sky-300 aria-expanded:bg-white/10 max-sm:h-10';
  const footer = open && (
    // Inside the panel's glass: a plain darker box, no glass of its own.
    <div
      id={panelId}
      data-testid={open === 'reasons' ? 'report-reasons' : 'report-reporters'}
      className="mt-1 mb-0.5 ml-9 rounded-md bg-black/25 px-2 py-1.5 text-xs text-white/85"
    >
      {details.isPending ? (
        <span className="text-white/50">Loading…</span>
      ) : details.isError ? (
        <span className="text-rose-300">Could not be loaded.</span>
      ) : open === 'reasons' ? (
        <>
          <ul className="flex flex-col gap-0.5">
            {details.data.reasons.map((r) => (
              <li key={r.reason} className="flex justify-between gap-3">
                <span>{r.reason}</span>
                <span className="tabular-nums text-amber-200">{r.count}</span>
              </li>
            ))}
          </ul>
          <SystemReports reports={details.data.systemReports ?? []} />
        </>
      ) : (
        <>
          <ul className="flex flex-col gap-0.5">
            {details.data.reporters.map((r) => (
              <li
                key={r.id ?? SYSTEM_REPORTER_NAME}
                data-system={r.id === null || undefined}
                className="truncate data-system:font-semibold data-system:tracking-[1px] data-system:text-sky-200"
              >
                {r.id === null ? SYSTEM_REPORTER_NAME : r.displayName}
              </li>
            ))}
          </ul>
          <SystemReports reports={details.data.systemReports ?? []} />
        </>
      )}
    </div>
  );
  return userRow(
    user,
    'reported-row',
    <>
      <BanButton user={user} onConfirm={onConfirm} />
      <button
        type="button"
        aria-label={`${user.activeReports} active reports, show reasons`}
        aria-expanded={open === 'reasons'}
        aria-controls={open === 'reasons' ? panelId : undefined}
        title="Active reports"
        data-testid="report-total"
        onClick={() => toggle('reasons')}
        className={stat}
      >
        <FontAwesomeIcon icon={faFileCircleExclamation} />
        {user.activeReports}
      </button>
      <button
        type="button"
        aria-label={`${user.distinctReporters} different reporters, show names`}
        aria-expanded={open === 'reporters'}
        aria-controls={open === 'reporters' ? panelId : undefined}
        title="Different reporters"
        data-testid="report-distinct"
        onClick={() => toggle('reporters')}
        className={stat}
      >
        <FontAwesomeIcon icon={faPersonCircleExclamation} />
        {user.distinctReporters}
      </button>
    </>,
    footer || undefined,
  );
}

/** Reports: every user with an active report, most distinct reporters first (server order). */
function ReportsTab({ onConfirm }: { onConfirm: (action: ConfirmUserAction) => void }) {
  const reports = useAdminReports();
  return (
    <section aria-label="Reported players" className="flex min-h-0 flex-col">
      <SectionTitle>Reported (90 days)</SectionTitle>
      <AdminUserList
        query={reports}
        label="Reported players"
        testId="admin-reports-list"
        empty="No active reports."
        renderRow={(user) => <ReportedRow key={user.id} user={user} onConfirm={onConfirm} />}
      />
    </section>
  );
}

/**
 * The admin panel (ADR-083) inside the gavel popover's glass: tabs "Bans", "Reports" and
 * "Uploads" (custom cards, ADR-091). Ban / unban ask first (`onConfirm`, owned by the button so
 * the dialog outlives the panel).
 */
export function AdminPanel({
  onConfirm,
  status,
}: {
  onConfirm: (action: ConfirmUserAction) => void;
  status: string | null;
}) {
  const [tab, setTab] = useState<Tab>('bans');
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const tabsId = useId();
  const tabClass =
    'flex-1 cursor-pointer rounded-md px-2 py-1.5 text-sm font-semibold text-white/60 outline-none hover:text-white focus-visible:ring-1 focus-visible:ring-sky-300 aria-selected:bg-white/10 aria-selected:text-amber-200';
  return (
    <div data-testid="admin-panel" className="flex min-h-0 flex-col gap-1">
      <div role="tablist" aria-label="Admin" className="flex gap-1 p-1">
        {(['bans', 'reports', 'uploads'] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            id={`${tabsId}-${value}`}
            aria-selected={tab === value}
            aria-controls={`${tabsId}-${value}-panel`}
            onClick={() => setTab(value)}
            className={tabClass}
          >
            {TAB_LABEL[value]}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`${tabsId}-${tab}-panel`}
        aria-labelledby={`${tabsId}-${tab}`}
        className="flex min-h-0 flex-col"
      >
        {tab === 'bans' ? (
          <BansTab onConfirm={onConfirm} />
        ) : tab === 'reports' ? (
          <ReportsTab onConfirm={onConfirm} />
        ) : (
          <AdminUploadsTab onStatus={setUploadStatus} />
        )}
      </div>
      <p
        role="status"
        data-testid="admin-status"
        className="px-2 pb-1 text-xs text-rose-300 empty:hidden"
      >
        {status ?? (tab === 'uploads' ? uploadStatus : null)}
      </p>
    </div>
  );
}
