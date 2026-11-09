import { Outlet } from 'react-router';
import { DirectChatDock } from '../friends/DirectChat';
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
    </>
  );
}
