import { createContext, useContext } from 'react';

/**
 * The board container in-game dialogs are scoped to (`GlassDialog container`): they dim and block
 * only the playground, the page bar and the card details column stay usable. `null` until the
 * board has mounted.
 */
export const BoardDialogHost = createContext<HTMLElement | null>(null);

export const useBoardDialogHost = () => useContext(BoardDialogHost);
