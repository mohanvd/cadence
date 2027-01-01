/**
 * Which of the player's panels is open. One at a time, whoever owns it.
 *
 * Each menu is a popover of its own and the track panel is not one at all, so
 * left to themselves they open over each other. Making them modal would stop
 * that, and would also trap focus and block the picture.
 *
 * Kept in a module rather than in React context: the menus sit in a control bar
 * that re-renders on every frame of playback, and a subscription that does not
 * depend on where a provider is or when it renders is one less thing to reason
 * about.
 */
let active: { id: string; stays: boolean } | null = null;
const listeners = new Set<() => void>();

function set(next: typeof active): void {
  if (active?.id === next?.id) return;
  active = next;
  for (const listener of listeners) listener();
}

export const activeMenu = (): string | null => active?.id ?? null;

/** Open one, which closes any other. One that `stays` is not closed by a press elsewhere. */
export const openMenu = (id: string, stays = false): void => set({ id, stays });

/**
 * Close this one, and leave any other alone. A menu on its way out reports that
 * it has closed after the next has opened, and must not take that one with it.
 */
export function closeMenu(id: string): void {
  if (active?.id === id) set(null);
}

/** Close whatever a press elsewhere closes. */
export function dismissMenu(): void {
  if (active && !active.stays) set(null);
}

/** Close whatever is open. */
export const closeMenus = (): void => set(null);

export function subscribeMenu(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
