/**
 * Choosing rows in a list, the way Explorer does it.
 *
 * Rows are known by position. A list that changes underneath starts again.
 */
export interface Selection {
  readonly picked: ReadonlySet<number>;
  /** Where a range is measured from. */
  readonly anchor: number;
  /** The row the keyboard is on, or -1. */
  readonly cursor: number;
}

export const NOTHING: Selection = { picked: new Set(), anchor: -1, cursor: -1 };

export const only = (at: number): Selection => ({ picked: new Set([at]), anchor: at, cursor: at });

export const all = (count: number): Selection => ({
  picked: new Set(Array.from({ length: count }, (_, at) => at)),
  anchor: 0,
  cursor: count - 1,
});

/** Everything from the anchor to here. */
export function through(selection: Selection, at: number): Selection {
  const anchor = selection.anchor === -1 ? at : selection.anchor;
  const [from, to] = anchor < at ? [anchor, at] : [at, anchor];
  const picked = new Set<number>();
  for (let row = from; row <= to; row += 1) picked.add(row);
  return { picked, anchor, cursor: at };
}

/** Add one row, or take it out. */
export function toggled(selection: Selection, at: number): Selection {
  const picked = new Set(selection.picked);
  if (!picked.delete(at)) picked.add(at);
  return { picked, anchor: at, cursor: at };
}

export interface Modifiers {
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

export const clicked = (selection: Selection, at: number, keys: Modifiers): Selection =>
  keys.shiftKey
    ? through(selection, at)
    : keys.ctrlKey || keys.metaKey
      ? toggled(selection, at)
      : only(at);

/** What a right-click acts on: the selection if it is in it, or else that row. */
export const pointedAt = (selection: Selection, at: number): Selection =>
  selection.picked.has(at) ? selection : only(at);

/** Where a key moves to in a list of `count` rows, or null if it is not one that moves. */
export function step(key: string, from: number, count: number, page: number): number | null {
  const to = {
    ArrowDown: from + 1,
    ArrowUp: from === -1 ? count - 1 : from - 1,
    PageDown: from + page,
    PageUp: from - page,
    Home: 0,
    End: count - 1,
  }[key];
  return to === undefined || count === 0 ? null : Math.min(Math.max(to, 0), count - 1);
}

/** The chosen rows, in list order. */
export const inOrder = (selection: Selection): number[] =>
  [...selection.picked].sort((a, b) => a - b);
