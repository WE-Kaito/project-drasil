import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Navigate,
  Route,
  RouterProvider,
  createBrowserRouter,
  createRoutesFromElements,
} from 'react-router';
import { AsciiWaveBackground } from './components/organisms/AsciiWaveBackground';
import { ParticleEggBackground } from './components/organisms/ParticleEggBackground';
import { UploadReviewPage } from './components/features/admin/UploadReviewPage';
import { LoginPage } from './components/features/auth/LoginPage';
import { RequireAdmin } from './components/features/auth/RequireAdmin';
import { RequireAuth } from './components/features/auth/RequireAuth';
import { CustomCardPage } from './components/features/customCard/CustomCardPage';
import { DecksPage } from './components/features/decks/DecksPage';
import { DeckDetailPage } from './components/features/decks/view/DeckDetailPage';
import { GameLobbyPage } from './components/features/gameLobby/GameLobbyPage';
import { HomePage } from './components/features/home/HomePage';
import { StarterDeckPage } from './components/features/starterDecks/StarterDeckPage';
import { StarterDecksPage } from './components/features/starterDecks/StarterDecksPage';
import { ProfilePage } from './components/features/profile/ProfilePage';
import { AppShell } from './components/features/shell/AppShell';
import { SessionLayout } from './components/features/session/SessionLayout';
import { GamePage } from './components/features/game/GamePage';
import { TestPage } from './components/features/game/TestPage';
import './index.css';
import { UpdatePrompt } from './pwa/UpdatePrompt';
import { bindTheme } from './state/themeStore';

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
            {/* The starter decks' own pages (human 2027-01-01; slug = id without `starter-`). */}
            <Route path="/starter-decks" element={<StarterDecksPage />} />
            <Route path="/starter-decks/:slug" element={<StarterDeckPage />} />
            <Route path="/game" element={<GameLobbyPage />} />
            {/* The former lobby route (renamed 2026-11-04). */}
            <Route path="/lobby" element={<Navigate to="/game" replace />} />
            <Route path="/profile" element={<ProfilePage />} />
            {/* Test route (no menu entry): the custom card creator. */}
            <Route path="/custom-card" element={<CustomCardPage />} />
            {/* Admins only: the review of the uploaded custom cards (human 2026-12-31). */}
            <Route element={<RequireAdmin to="/custom-card" />}>
              <Route path="/custom-card/review" element={<UploadReviewPage />} />
            </Route>
            {/* The old placeholder route; the test board replaced it. */}
            <Route path="/training" element={<Navigate to="/playground" replace />} />
            {/* The former name of the playground (renamed 2026-11-15). */}
            <Route path="/test" element={<Navigate to="/playground" replace />} />
          </Route>
          {/* Board pages: no app header, the pinned page bar takes its place. */}
          <Route element={<AppShell variant="game" />}>
            <Route path="/playground" element={<TestPage />} />
            <Route path="/game/:gameId" element={<GamePage />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </>,
  ),
);

bindTheme(document.documentElement, router);

/**
 * The app-wide animated background layer: the login page shows the legacy particle preset as a
 * wireframe egg instead of the ASCII wave (human 2026-11-16). Outside the router, so it reads the
 * data router's location directly.
 */
function AppBackground() {
  const onLogin = useSyncExternalStore(
    router.subscribe,
    () => router.state.location.pathname === '/login',
  );
  return onLogin ? <ParticleEggBackground /> : <AsciiWaveBackground />;
}

// Button clicks outside the board (sound rule 6, ADR-051) are paused (human 2026-11-03): call
// `installUiClickSfx()` from './sound/uiClicks' here to bring them back.

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppBackground />
    <UpdatePrompt />
    <QueryClientProvider client={queryClient}>
      <div className="relative z-10">
        <RouterProvider router={router} />
      </div>
    </QueryClientProvider>
  </StrictMode>,
);
