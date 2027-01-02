/**
 * Where the window is, and how back and forward move it.
 *
 * Two kinds of place. A page, a section of the library or one thing opened in
 * it, is somewhere you go, and back walks through the ones you have been to.
 * The player and Settings lie over a page, and back closes them first: whoever
 * presses it in the player wants the library, not the page before it.
 */

export type Section =
  | 'home'
  | 'films'
  | 'series'
  | 'courses'
  | 'albums'
  | 'artists'
  | 'songs'
  | 'playlists'
  | 'folders';

export interface Page {
  section: Section;
  /** The album, artist, playlist or folder that is open, or null for the section. */
  id: string | null;
}

/** The name of a list that plays, by the page that shows it. */
export const listOf = (section: Section, id = ''): string => `${section}:${id}`;

export interface View {
  page: Page;
  player: boolean;
  settings: boolean;
}

export interface Trail {
  view: View;
  past: readonly Page[];
  /** What back left behind, most recent last. */
  ahead: readonly View[];
}

const KEPT = 50;

export const begin = (section: Section): Trail => ({
  view: { page: { section, id: null }, player: false, settings: false },
  past: [],
  ahead: [],
});

const samePage = (a: Page, b: Page): boolean => a.section === b.section && a.id === b.id;

/** Go to a page. Whatever was lying over the last one is put away. */
export function visit(trail: Trail, page: Page): Trail {
  const { view, past } = trail;
  const next: View = { page, player: false, settings: false };
  if (samePage(view.page, page)) {
    return view.player || view.settings ? { ...trail, view: next, ahead: [] } : trail;
  }
  return { view: next, past: [...past, view.page].slice(-KEPT), ahead: [] };
}

/**
 * Change what is open on this page without a step in the history.
 *
 * For a list whose choices show beside it: walking down forty artists with the
 * arrow keys should not take forty presses of back to undo.
 */
export const swap = (trail: Trail, id: string | null): Trail =>
  trail.view.page.id === id
    ? trail
    : { ...trail, view: { ...trail.view, page: { ...trail.view.page, id } }, ahead: [] };

/** Lay the player or Settings over the page, or take them away again. */
export function overlay(trail: Trail, patch: Partial<Pick<View, 'player' | 'settings'>>): Trail {
  const view = { ...trail.view, ...patch };
  if (view.player === trail.view.player && view.settings === trail.view.settings) return trail;
  return { ...trail, view, ahead: [] };
}

export const canBack = ({ view, past }: Trail): boolean =>
  view.settings || view.player || past.length > 0;

export const canForward = ({ ahead }: Trail): boolean => ahead.length > 0;

export function back(trail: Trail): Trail {
  const { view, past, ahead } = trail;
  const left = [...ahead, view];
  if (view.settings) return { ...trail, view: { ...view, settings: false }, ahead: left };
  if (view.player) return { ...trail, view: { ...view, player: false }, ahead: left };
  const page = past.at(-1);
  if (!page) return trail;
  return { view: { ...view, page }, past: past.slice(0, -1), ahead: left };
}

export function forward(trail: Trail): Trail {
  const { view, past, ahead } = trail;
  const next = ahead.at(-1);
  if (!next) return trail;
  return {
    view: next,
    past: samePage(view.page, next.page) ? past : [...past, view.page],
    ahead: ahead.slice(0, -1),
  };
}

/**
 * Nothing is playing any more, so nowhere may lead to the player.
 *
 * Forward would otherwise open it on a film that has been closed.
 */
export const withoutPlayer = (trail: Trail): Trail => ({
  ...trail,
  view: { ...trail.view, player: false },
  ahead: trail.ahead.filter((view) => !view.player),
});
