import type { GlobalChatPage, GlobalChatReplies } from '@drasil/shared';

const apiUrl = import.meta.env.VITE_API_URL;

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${apiUrl}${path}`, { credentials: 'include' });
  if (!res.ok) throw new Error(`${path} failed with ${res.status}`);
  return (await res.json()) as T;
}

/** The next older page of top-level messages before `cursor` (`globalChatCursor`). */
export const fetchOlderChat = (cursor: string) =>
  getJson<GlobalChatPage>(`/api/chat/messages?before=${encodeURIComponent(cursor)}`);

/** Every reply of a thread, oldest → newest. */
export const fetchChatReplies = (parentId: string) =>
  getJson<GlobalChatReplies>(`/api/chat/messages/${encodeURIComponent(parentId)}/replies`);
