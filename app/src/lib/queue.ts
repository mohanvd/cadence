/**
 * What plays next, as arithmetic.
 *
 * Kept apart from the store so it can be tested without one. Every function
 * takes a queue and returns a new one; nothing here knows what a player is.
 */

export type Repeat = 'off' | 'all' | 'one';

export interface Queue {
  /** In the order it is shown. */
  readonly items: readonly string[];
  /** Beside each item, whether somebody put it there. The rest came with the list. */
  readonly own: readonly boolean[];
  /**
   * In the order it is played, as positions into `items`.
   *
   * Separate so shuffling does not scramble the list on screen.
   */
  readonly order: readonly number[];
  /** Where in `order` the current track is. -1 when nothing is queued. */
  readonly cursor: number;
  readonly shuffle: boolean;
  readonly repeat: Repeat;
}

type Random = () => number;

export const EMPTY: Queue = { items: [], own: [], order: [], cursor: -1, shuffle: false, repeat: 'off' };

const sequence = (count: number): number[] => Array.from({ length: count }, (_, at) => at);

/** Fisher-Yates. */
function shuffleOf(count: number, random: Random): number[] {
  const order = sequence(count);
  for (let i = count - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
}

/** A shuffle that opens with `first`: the track somebody clicked. */
export function shuffledFrom(count: number, first: number, random: Random = Math.random): number[] {
  const order = shuffleOf(count, random);
  const at = order.indexOf(first);
  if (at > 0) [order[0], order[at]] = [order[at]!, order[0]!];
  return order;
}

/** A shuffle that does not open with `last`: the track that just finished. */
export function shuffledAfter(count: number, last: number, random: Random = Math.random): number[] {
  const order = shuffleOf(count, random);
  if (count > 1 && order[0] === last) {
    const swap = 1 + Math.floor(random() * (count - 1));
    [order[0], order[swap]] = [order[swap]!, order[0]!];
  }
  return order;
}

/** The position in `items` being played, or -1. */
export const playingAt = (queue: Queue): number => queue.order[queue.cursor] ?? -1;

/** The path being played, or null. */
export const current = (queue: Queue): string | null => queue.items[playingAt(queue)] ?? null;

export function start(
  queue: Queue,
  items: readonly string[],
  at: number,
  random: Random = Math.random,
): Queue {
  if (items.length === 0) return { ...queue, items: [], own: [], order: [], cursor: -1 };
  const from = Math.min(Math.max(Math.trunc(at) || 0, 0), items.length - 1);
  const own = items.map(() => false);
  return queue.shuffle
    ? { ...queue, items, own, order: shuffledFrom(items.length, from, random), cursor: 0 }
    : { ...queue, items, own, order: sequence(items.length), cursor: from };
}

/** Whether pressing Next would go anywhere. */
export const hasNext = (queue: Queue): boolean =>
  queue.cursor < queue.order.length - 1 || (queue.repeat !== 'off' && queue.order.length > 1);

export const hasPrevious = (queue: Queue): boolean =>
  queue.cursor > 0 || (queue.repeat !== 'off' && queue.order.length > 1);

/**
 * Go on to the following track.
 *
 * What the Next button does, whatever repeat says: repeating one track is an
 * instruction about what happens when it ends, and somebody pressing Next has
 * said something else since. Null when there is nowhere to go.
 */
export function next(queue: Queue, random: Random = Math.random): Queue | null {
  if (!hasNext(queue)) return null;
  if (queue.cursor < queue.order.length - 1) return { ...queue, cursor: queue.cursor + 1 };
  // Shuffled again at the wrap: the same random order twice is a fixed order.
  const order = queue.shuffle
    ? shuffledAfter(queue.items.length, playingAt(queue), random)
    : queue.order;
  return { ...queue, order, cursor: 0 };
}

export function previous(queue: Queue): Queue | null {
  if (!hasPrevious(queue)) return null;
  return { ...queue, cursor: queue.cursor > 0 ? queue.cursor - 1 : queue.order.length - 1 };
}

/** What to do when a track plays out: the same again, the next one, or stop. */
export function finished(
  queue: Queue,
  random: Random = Math.random,
): { queue: Queue; again: boolean } | null {
  if (queue.cursor < 0) return null;
  // A queue of one that repeats is that one, again.
  if (queue.repeat === 'one' || (queue.repeat === 'all' && queue.order.length === 1)) {
    return { queue, again: true };
  }
  const moved = next(queue, random);
  return moved && { queue: moved, again: false };
}

/**
 * Play a track that is already in the queue.
 *
 * Shuffled, it is pulled forward to play now and the rest keep their places.
 * Moving the cursor to wherever the shuffle had put it would silently skip
 * everything in between.
 */
export function jump(queue: Queue, at: number): Queue | null {
  if (at < 0 || at >= queue.items.length) return null;
  if (at === playingAt(queue)) return queue;
  if (!queue.shuffle) return { ...queue, cursor: queue.order.indexOf(at) };

  const from = queue.order.indexOf(at);
  const order = queue.order.filter((position) => position !== at);
  const cursor = from < queue.cursor ? queue.cursor : queue.cursor + 1;
  order.splice(cursor, 0, at);
  return { ...queue, order, cursor };
}

/** Put tracks straight after the one playing, in the order given. */
export function insertNext(queue: Queue, paths: readonly string[]): Queue {
  if (paths.length === 0) return queue;
  if (queue.items.length === 0) return append(queue, paths);
  const at = playingAt(queue) + 1;
  const items = [...queue.items.slice(0, at), ...paths, ...queue.items.slice(at)];
  const own = [...queue.own.slice(0, at), ...paths.map(() => true), ...queue.own.slice(at)];
  // Positions at or past the insertion have moved along to make room.
  const order = queue.order.map((position) => (position >= at ? position + paths.length : position));
  order.splice(queue.cursor + 1, 0, ...paths.map((_, index) => at + index));
  return { ...queue, items, own, order };
}

export function append(queue: Queue, paths: readonly string[]): Queue {
  const at = queue.items.length;
  return {
    ...queue,
    items: [...queue.items, ...paths],
    own: [...queue.own, ...paths.map(() => true)],
    order: [...queue.order, ...paths.map((_, index) => at + index)],
  };
}

/**
 * Take a track out. The one playing carries on to its end; the cursor steps
 * back so what follows is still what would have followed.
 */
export function removeAt(queue: Queue, at: number): Queue {
  if (at < 0 || at >= queue.items.length) return queue;
  const gone = queue.order.indexOf(at);
  return {
    ...queue,
    items: queue.items.filter((_, index) => index !== at),
    own: queue.own.filter((_, index) => index !== at),
    order: queue.order
      .filter((position) => position !== at)
      .map((position) => (position > at ? position - 1 : position)),
    cursor: gone <= queue.cursor ? queue.cursor - 1 : queue.cursor,
  };
}

export function setShuffle(queue: Queue, on: boolean, random: Random = Math.random): Queue {
  if (queue.items.length === 0) return { ...queue, shuffle: on };
  const at = Math.max(playingAt(queue), 0);
  if (on) {
    // What somebody added keeps its order, after the list it was added to.
    const [first = 0, ...rest] = shuffledFrom(queue.items.length, at, random);
    const own = rest.filter((position) => queue.own[position]).sort((a, b) => a - b);
    const order = [first, ...rest.filter((position) => !queue.own[position]), ...own];
    return { ...queue, shuffle: true, order, cursor: 0 };
  }
  return { ...queue, shuffle: false, order: sequence(queue.items.length), cursor: at };
}

/** What is still to come, as positions into `items`, in playing order. */
export const upcoming = (queue: Queue): readonly number[] => queue.order.slice(queue.cursor + 1);

/**
 * Swap a queue of one for the folder it came from, without losing the place.
 *
 * A file starts playing before its folder has been read. By the time the list
 * arrives somebody may have moved on, in which case it is not wanted.
 */
export function adopt(queue: Queue, items: readonly string[]): Queue {
  const playing = current(queue);
  const at = playing === null ? -1 : items.indexOf(playing);
  if (at === -1 || queue.items.length !== 1) return queue;
  return start(queue, items, at);
}

/**
 * Move one of the tracks still to come. Both places count from the next track.
 *
 * Unshuffled, the list on screen is the order played, so it moves as well.
 */
export function moveUpcoming(queue: Queue, from: number, to: number): Queue {
  const base = queue.cursor + 1;
  const count = queue.order.length - base;
  if (from === to || from < 0 || to < 0 || from >= count || to >= count) return queue;
  const moved = <T>(list: readonly T[]): T[] => {
    const next = [...list];
    next.splice(base + to, 0, ...next.splice(base + from, 1));
    return next;
  };
  return queue.shuffle ? { ...queue, order: moved(queue.order) } : { ...queue, items: moved(queue.items), own: moved(queue.own) };
}
