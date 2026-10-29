import { useRegisterSW } from 'virtual:pwa-register/react';
import { UpdateToast } from '../components/molecules/UpdateToast';

/** How often an open tab asks the server for a new service worker (long game sessions). */
const UPDATE_CHECK_MS = 60 * 60 * 1000;

/**
 * Registers the service worker (production builds only; `vite dev` has none, ADR-056) and shows
 * the update toast while a new version is waiting. "Reload" activates the waiting worker and
 * reloads the page; "Later" hides the toast until the next update is found. Nothing is cached for
 * offline use: the worker only precaches the app shell and caches static media.
 */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      setInterval(() => {
        if (document.hidden || !navigator.onLine) return;
        registration
          .update()
          .catch((err: unknown) => console.warn('[pwa] update check failed', err));
      }, UPDATE_CHECK_MS);
    },
    onRegisterError(err: unknown) {
      console.warn('[pwa] service worker registration failed', err);
    },
  });

  if (!needRefresh) return null;
  return (
    <UpdateToast
      message="New version available"
      actionLabel="Reload"
      onAction={() => {
        updateServiceWorker(true).catch((err: unknown) => console.warn('[pwa] update failed', err));
      }}
      dismissLabel="Later"
      onDismiss={() => setNeedRefresh(false)}
    />
  );
}
