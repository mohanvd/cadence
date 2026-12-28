import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import * as trail from '@/lib/navigation';
import type { Page, Section, Trail, View } from '@/lib/navigation';
import { readSaved, save } from './storage';
import { settings } from './settingsStore';

const QUEUE = 'cadence-queue-open';
const MINI_TALL = 'cadence-mini-tall';

interface ViewState extends Trail {
  /** The panel of what plays next, beside the page. */
  queueOpen: boolean;
  /** The same panel, over the page in a window too narrow for both. */
  queueOver: boolean;
  /** The search box, which lies over whatever is open. */
  searchOpen: boolean;
  /** The window is the mini player. */
  mini: boolean;
  /** Music in it is a sleeve, and not a bar. */
  miniTall: boolean;

  visit: (section: Section, id?: string | null) => void;
  /** Open something beside the list it was chosen in. */
  swap: (id: string | null) => void;
  setPlayer: (open: boolean) => void;
  setSettings: (open: boolean) => void;
  back: () => void;
  forward: () => void;
  /** Nothing is playing any more. */
  forgetPlayer: () => void;
  toggleQueue: () => void;
  setQueueOver: (open: boolean) => void;
  setSearch: (open: boolean) => void;
  setMini: (mini: boolean) => void;
  setMiniTall: (tall: boolean) => void;
}

const START: Record<string, Section> = { home: 'home', music: 'albums' };

export const useViewStore = create<ViewState>((set, get) => ({
  ...trail.begin(START[settings().startScreen] ?? 'home'),
  queueOpen: readSaved(QUEUE) !== false,
  queueOver: false,
  searchOpen: false,
  mini: false,
  miniTall: readSaved(MINI_TALL) === true,

  visit: (section, id = null) => set((state) => trail.visit(state, { section, id })),
  swap: (id) => set((state) => trail.swap(state, id)),
  setPlayer: (player) => set((state) => trail.overlay(state, { player })),
  setSettings: (open) =>
    set((state) => ({ ...trail.overlay(state, { settings: open }), ...(open && { mini: false }) })),
  back: () => set((state) => trail.back(state)),
  forward: () => set((state) => trail.forward(state)),
  forgetPlayer: () => set((state) => trail.withoutPlayer(state)),

  toggleQueue: () => {
    const open = !get().queueOpen;
    set({ queueOpen: open });
    save(QUEUE, open);
  },
  setQueueOver: (queueOver) => set({ queueOver }),
  // Neither of these fits in the mini player, so they bring the window back.
  setSearch: (searchOpen) => set(searchOpen ? { searchOpen, mini: false } : { searchOpen }),
  setMini: (mini) => set({ mini }),
  setMiniTall: (miniTall) => {
    set({ miniTall });
    save(MINI_TALL, miniTall);
  },
}));

export const useView = (): View => useViewStore((state) => state.view);
export const usePage = (): Page => useViewStore((state) => state.view.page);

/** What the two arrows need. */
export const useTrail = () =>
  useViewStore(
    useShallow((state) => ({
      canBack: trail.canBack(state),
      canForward: trail.canForward(state),
      back: state.back,
      forward: state.forward,
    })),
  );

/**
 * Whether Settings is open, for listeners bound once.
 *
 * A key pressed in Settings belongs to Settings: a Space that works a switch
 * must not also pause the film behind it.
 */
export const settingsOpen = (): boolean => useViewStore.getState().view.settings;

export const playerOpen = (): boolean => useViewStore.getState().view.player;
