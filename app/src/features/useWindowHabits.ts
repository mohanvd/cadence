import * as React from 'react';
import { closeMenus } from '@/components/ui/popover';
import { pickMediaFile } from '@/desktop';
import { leaveMini, toggleMini } from '@/features/mini';
import { useSession } from '@/store/sessionStore';
import { useViewStore } from '@/store/viewStore';

const isField = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');

/** What a Windows program answers to on every screen, the player included. */
export function useWindowHabits(): void {
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && useViewStore.getState().mini) leaveMini();
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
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

    /* WebView2's own menu offers Refresh and Inspect. Text fields keep theirs:
       cut, copy and paste belong to Windows. */
    const onMenu = (event: MouseEvent) => {
      if (!isField(event.target)) event.preventDefault();
    };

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
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mouseup', onMouse);
      document.removeEventListener('contextmenu', onMenu);
    };
  }, []);
}
