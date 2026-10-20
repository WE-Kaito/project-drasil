import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AsciiWaveBackground } from './components/organisms/AsciiWaveBackground';
import { LoginPage } from './components/features/auth/LoginPage';
import { RequireAuth } from './components/features/auth/RequireAuth';
import { DecksPage } from './components/features/decks/DecksPage';
import { DeckDetailPage } from './components/features/decks/view/DeckDetailPage';
import { HomePage } from './components/features/home/HomePage';
import { LobbyPage } from './components/features/lobby/LobbyPage';
import { ProfilePage } from './components/features/profile/ProfilePage';
import { AppShell } from './components/features/shell/AppShell';
import { TrainingPage } from './components/features/training/TrainingPage';
import './index.css';

const queryClient = new QueryClient();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AsciiWaveBackground />
    <QueryClientProvider client={queryClient}>
      <div className="relative z-10">
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<RequireAuth />}>
              <Route element={<AppShell />}>
                <Route path="/" element={<HomePage />} />
                <Route path="/decks" element={<DecksPage />} />
                <Route path="/decks/new" element={<DeckDetailPage />} />
                <Route path="/decks/:id" element={<DeckDetailPage />} />
                <Route path="/training" element={<TrainingPage />} />
                <Route path="/lobby" element={<LobbyPage />} />
                <Route path="/profile" element={<ProfilePage />} />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </div>
    </QueryClientProvider>
  </StrictMode>,
);
