import * as React from 'react';
import { closeMenus } from '@/lib/menus';
import { pickMediaFile } from '@/desktop';
import { leaveMini, toggleMini } from '@/features/mini';
import { fieldOf } from '@/lib/fields';
import { useSession } from '@/store/sessionStore';
import { useViewStore } from '@/store/viewStore';

/** What a Windows program answers to on every screen, the player included. */
export function useWindowHabits(): void {
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && useViewStore.getState().mini) leaveMini();
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      // Select all means the words in a field, or the songs in a list that has
      // already taken it. Never every word on the screen.
      if (event.key.toLowerCase() === 'a' && !fieldOf(event.target)) event.preventDefault();
      if (event.key === ',') {
        closeMenus();
        const { view, setSettings } = useViewStore.getState();
        setSettings(!view.settings);
      } else if (event.key.toLowerCase() === 'k') {
        const { searchOpen, setSearch } = useViewStore.getState();
        // A question on the screen is answered first.
        if (!searchOpen && document.querySelector('[aria-modal="true"]')) return;
        closeMenus();
        setSearch(!searchOpen);
      } else if (event.key.toLowerCase() === 'm') {
        void toggleMini();
      } else if (event.key.toLowerCase() === 'o') {
        void pickMediaFile().then((path) => path && useSession.getState().openPath(path));
      } else return;
      event.preventDefault();
    };

    /* WebView2's own menu, which looks like Edge and offers Refresh. Everything
       that has something to offer has a menu of its own, fields too. */
    const onMenu = (event: MouseEvent) => event.preventDefault();

    /* The wheel pressed on a page that scrolls leaves a browser's compass
       there, and anything dragged leaves a ghost of itself on the pointer. */
    const onPress = (event: MouseEvent) => {
      if (event.button === 1) event.preventDefault();
    };
    const onDrag = (event: DragEvent) => event.preventDefault();

    // The two extra buttons on a mouse. Taken on release, as Explorer does.
    const onMouse = (event: MouseEvent) => {
      if (event.button !== 3 && event.button !== 4) return;
      event.preventDefault();
      const { back, forward } = useViewStore.getState();
      if (event.button === 3) back();
      else forward();
    };

    window.addEventListener('keydown', onKey);
    window.addEventListener('mouseup', onMouse);
    document.addEventListener('contextmenu', onMenu);
    document.addEventListener('mousedown', onPress);
    document.addEventListener('dragstart', onDrag);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mouseup', onMouse);
      document.removeEventListener('contextmenu', onMenu);
      document.removeEventListener('mousedown', onPress);
      document.removeEventListener('dragstart', onDrag);
    };
  }, []);
}
