import { Outlet } from 'react-router';
import { DirectChatDock } from '../friends/DirectChat';
import { ReportWarningDialog } from '../reports/ReportWarningDialog';
import { PresenceConnector } from './PresenceConnector';

/**
 * Parent layout of every protected route: app-wide presence, mounted once. Both shell variants
 * (`AppShell`, `AppShell variant="game"`) sit under it, so switching between them never
 * reconnects presence.
 */
export function SessionLayout() {
  return (
    <>
      <Outlet />
      <PresenceConnector />
      {/* Private chat window (ADR-079): app-wide, also over the game shell. */}
      <DirectChatDock />
      {/* Reported users (ADR-083): the warning, also over board pages. */}
      <ReportWarningDialog />
    </>
  );
}
