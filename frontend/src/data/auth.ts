const apiUrl = import.meta.env.VITE_API_URL;

/** Full-page navigation to the backend, which redirects to Discord and back. */
export function loginWithDiscord() {
  window.location.assign(`${apiUrl}/api/auth/discord`);
}

/** Ends the session server-side and clears the `drasil_session` cookie. */
export async function logout() {
  await fetch(`${apiUrl}/api/auth/logout`, { method: 'POST', credentials: 'include' });
}
