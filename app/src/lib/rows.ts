/** Which rows of a long list are on screen, for rows of any height. */

/** Where each row starts, with the total height at the end. */
export function offsetsOf(heights: readonly number[]): number[] {
  const offsets = [0];
  for (const height of heights) offsets.push(offsets.at(-1)! + height);
  return offsets;
}

/** The row at this height, or the nearest one. */
export function rowAt(offsets: readonly number[], y: number): number {
  let low = 0;
  let high = offsets.length - 2;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (offsets[middle]! <= y) low = middle;
    else high = middle - 1;
  }
  return low;
}

export interface Range {
  from: number;
  /** One past the last. */
  to: number;
}

/** The rows between two heights, and a few either side so a scroll finds them drawn. */
export function rowsBetween(
  offsets: readonly number[],
  top: number,
  bottom: number,
  spare: number,
): Range {
  const count = offsets.length - 1;
  if (count <= 0) return { from: 0, to: 0 };
  return {
    from: Math.max(rowAt(offsets, top) - spare, 0),
    to: Math.min(rowAt(offsets, bottom) + 1 + spare, count),
  };
}
