export interface Chapter {
  start: number;
  end: number;
  /** Empty for a chapter nobody named. */
  title: string;
}

/**
 * A film's chapters, with no gaps between them and none past the end.
 *
 * Files leave a moment out between two chapters, begin the first a little late,
 * or list one after the credits. The line they are drawn on has to add up to
 * the film. Fewer than two parts are no parts at all.
 */
export function partsOf(chapters: readonly Chapter[], duration: number): Chapter[] {
  if (!(duration > 0)) return [];
  const begun = chapters
    .filter(({ start }) => start >= 0 && start < duration)
    .sort((a, b) => a.start - b.start)
    .filter((chapter, at, all) => at === 0 || chapter.start > all[at - 1]!.start);
  if (begun.length < 2) return [{ start: 0, end: duration, title: '' }];
  return begun.map(({ start, title }, at) => ({
    start: at === 0 ? 0 : start,
    end: begun[at + 1]?.start ?? duration,
    title: title.trim(),
  }));
}

/** Which part a moment is in. */
export function partAt(parts: readonly Chapter[], time: number): number {
  const after = parts.findIndex(({ start }) => start > time);
  return after === -1 ? parts.length - 1 : Math.max(after - 1, 0);
}
