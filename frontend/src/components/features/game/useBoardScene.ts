import { useLayoutEffect } from 'react';
import { boardScene } from '../../../state/themeStore';

/**
 * Tells the theme that the board is what the player sees (`html[data-scene='game']`: the playmat
 * background and light mode's darker glass). The stages before it — lobby, deck pick,
 * rock-paper-scissors — keep the menu background (human 2027-01-01).
 */
export function useBoardScene(shown: boolean) {
  useLayoutEffect(() => {
    if (!shown) return;
    boardScene.set(true);
    return () => boardScene.set(false);
  }, [shown]);
}
