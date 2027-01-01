import * as React from 'react';
import { musicColour } from '@/desktop';
import { useAppearanceStore } from '@/store/appearanceStore';

const ROLES = ['--cd-live', '--cd-live-ground', '--cd-live-panel'];

/**
 * Colour the window from the sleeve of the song that is playing.
 *
 * Only the `live` roles, so the chosen accent and background stay what they
 * are. The grounds keep the background's own lightness and take the hue.
 */
export function useLiveColour(path: string | null): void {
  const wanted = useAppearanceStore((state) => state.liveColour);
  React.useEffect(() => {
    const { style } = document.documentElement;
    const plain = () => ROLES.forEach((role) => style.removeProperty(role));
    if (!path || !wanted) {
      plain();
      return undefined;
    }
    // The last song's colour stays until this one's is known: songs on one
    // album share a sleeve, and the window should not blink between them.
    let live = true;
    void musicColour(path).then((colour) => {
      if (!live) return;
      if (!colour) return plain();
      const { hue, chroma } = colour;
      style.setProperty('--cd-live', `oklch(0.77 ${chroma} ${hue})`);
      style.setProperty('--cd-live-ground', `oklch(from var(--cd-bg) calc(l + 0.01) 0.012 ${hue})`);
      style.setProperty('--cd-live-panel', `oklch(from var(--cd-surface-1) calc(l + 0.01) 0.014 ${hue})`);
    });
    return () => {
      live = false;
    };
  }, [path, wanted]);
}
