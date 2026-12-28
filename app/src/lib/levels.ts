/** Bars for a strip: the loudest moment in each share of the recording, from 0 to 1. */
export function barsOf(levels: readonly number[], count: number): number[] {
  if (levels.length === 0 || count <= 0) return [];
  return Array.from({ length: count }, (_, at) => {
    const from = Math.floor((at * levels.length) / count);
    const to = Math.max(Math.ceil(((at + 1) * levels.length) / count), from + 1);
    return Math.max(...levels.slice(from, to)) / 255;
  });
}
