import type { ChatMessage, SpectatorChatMessage } from '@drasil/shared';
import { create } from 'zustand';

/**
 * In-game chat messages as the room broadcast them (ADR-045): not game state, never touched by
 * the reducer. Written only by the game relay hook (`useGameRelay`); the chat list selects
 * `messages`. Duplicate ids (a re-delivered broadcast) are ignored.
 */
export interface ChatStore {
  messages: ChatMessage[];
  add(message: ChatMessage): void;
  /** Replaces the list with the room's history (snapshot on join / reconnect / resync). */
  replace(messages: readonly ChatMessage[]): void;
  /** Spectators only (ADR-081): the spectators' chat, written like `messages`. */
  spectatorMessages: SpectatorChatMessage[];
  addSpectator(message: SpectatorChatMessage): void;
  replaceSpectator(messages: readonly SpectatorChatMessage[]): void;
  reset(): void;
}

export const useChatStore = create<ChatStore>()((set, get) => ({
  messages: [],
  add(message) {
    const { messages } = get();
    if (messages.some((m) => m.id === message.id)) return;
    set({ messages: [...messages, message] });
  },
  replace(messages) {
    set({ messages: [...messages] });
  },
  spectatorMessages: [],
  addSpectator(message) {
    const { spectatorMessages } = get();
    if (spectatorMessages.some((m) => m.id === message.id)) return;
    set({ spectatorMessages: [...spectatorMessages, message] });
  },
  replaceSpectator(messages) {
    set({ spectatorMessages: [...messages] });
  },
  reset() {
    set({ messages: [], spectatorMessages: [] });
  },
}));
