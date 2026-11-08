import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Navigate,
  Route,
  RouterProvider,
  createBrowserRouter,
  createRoutesFromElements,
} from 'react-router';
import { AsciiWaveBackground } from './components/organisms/AsciiWaveBackground';
import { LoginPage } from './components/features/auth/LoginPage';
import { RequireAuth } from './components/features/auth/RequireAuth';
import { DecksPage } from './components/features/decks/DecksPage';
import { DeckDetailPage } from './components/features/decks/view/DeckDetailPage';
import { GameLobbyPage } from './components/features/gameLobby/GameLobbyPage';
import { HomePage } from './components/features/home/HomePage';
import { ProfilePage } from './components/features/profile/ProfilePage';
import { AppShell } from './components/features/shell/AppShell';
import { SessionLayout } from './components/features/session/SessionLayout';
import { GamePage } from './components/features/game/GamePage';
import { TestPage } from './components/features/game/TestPage';
import './index.css';
import { UpdatePrompt } from './pwa/UpdatePrompt';

const queryClient = new QueryClient();

// A data router (ADR-070): `useBlocker` (the leave confirmation on /game/:gameId) needs one.
// Same routes and layouts as the former `<BrowserRouter><Routes>`.
const router = createBrowserRouter(
  createRoutesFromElements(
    <>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireAuth />}>
        <Route element={<SessionLayout />}>
          <Route element={<AppShell />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/decks" element={<DecksPage />} />
            <Route path="/decks/new" element={<DeckDetailPage />} />
            <Route path="/decks/:id" element={<DeckDetailPage />} />
            <Route path="/game" element={<GameLobbyPage />} />
            {/* The former lobby route (renamed 2026-11-04). */}
            <Route path="/lobby" element={<Navigate to="/game" replace />} />
            <Route path="/profile" element={<ProfilePage />} />
            {/* The old placeholder route; the test board replaced it. */}
            <Route path="/training" element={<Navigate to="/test" replace />} />
          </Route>
          {/* Board pages: no app header, the pinned page bar takes its place. */}
          <Route element={<AppShell variant="game" />}>
            <Route path="/test" element={<TestPage />} />
            <Route path="/game/:gameId" element={<GamePage />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </>,
  ),
);

// Button clicks outside the board (sound rule 6, ADR-051) are paused (human 2026-11-03): call
// `installUiClickSfx()` from './sound/uiClicks' here to bring them back.

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AsciiWaveBackground />
    <UpdatePrompt />
    <QueryClientProvider client={queryClient}>
      <div className="relative z-10">
        <RouterProvider router={router} />
      </div>
    </QueryClientProvider>
  </StrictMode>,
);
