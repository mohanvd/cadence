import * as React from 'react';
import { HiddenRange } from '@/components/ui/hidden-range';
import { useThumbnailPreview } from '@/features/playback/useThumbnailPreview';
import { useScrub } from '@/features/useScrub';
import { partAt, type Chapter } from '@/lib/chapters';
import { formatTime } from '@/lib/format';

/** Kept in step with `THUMB_WIDTH` in `useThumbnailPreview`. */
const THUMB = 168;

/** Between two chapters, in pixels. Less when there are too many to spare it. */
const gapOf = (parts: number): number => (parts > 40 ? 1 : 4);

/**
 * A film from beginning to end: a line, split where its chapters are.
 *
 * Resting on it shows the frame there. Bookmarks are the dots.
 */
export function Timeline({ parts, marks }: { parts: readonly Chapter[]; marks: readonly number[] }) {
  const { at, duration, known, done, range } = useScrub();
  const preview = useThumbnailPreview();
  const [hover, setHover] = React.useState<number | null>(null);
  const gap = gapOf(parts.length);

  /** Where a moment is along the line, the gaps before it counted. */
  const along = (time: number) =>
    `calc((100% - ${(parts.length - 1) * gap}px) * ${time / duration} + ${Math.max(partAt(parts, time), 0) * gap}px)`;

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!known) return;
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const time = Math.min(Math.max((event.clientX - left) / width, 0), 1) * duration;
    setHover(time);
    preview.request(time);
  };
  const onPointerLeave = () => {
    setHover(null);
    preview.request(null);
  };

  const half = preview.ready ? THUMB / 2 : 28;
  const chapter = hover === null ? '' : (parts[partAt(parts, hover)]?.title ?? '');

  return (
    <div className="relative flex h-5 items-center" onPointerMove={onPointerMove} onPointerLeave={onPointerLeave}>
      {hover !== null && known && (
        <div
          className="pointer-events-none absolute bottom-full mb-2 flex -translate-x-1/2 flex-col items-center gap-1.5 text-[12px]"
          style={{ left: `clamp(${half}px, ${(hover / duration) * 100}%, calc(100% - ${half}px))` }}
        >
          {preview.ready && (
            <span
              className="block overflow-hidden rounded-[6px] bg-black shadow-[var(--cd-lift-3)]"
              style={{ width: THUMB, height: preview.height }}
            >
              {preview.frame && (
                <img src={preview.frame} alt="" className="size-full object-cover" draggable={false} />
              )}
            </span>
          )}
          <span className="flex max-w-[168px] gap-1.5 rounded-[4px] bg-black/85 px-2 py-1 whitespace-nowrap text-white tabular-nums">
            {formatTime(hover, duration)}
            {chapter && <bdi className="truncate text-white/75">{chapter}</bdi>}
          </span>
        </div>
      )}

      <span aria-hidden className="flex w-full" style={{ gap }}>
        {(known ? parts : [{ start: 0, end: 1 }]).map(({ start, end }) => (
          <span
            key={start}
            className="h-[5px] min-w-0 overflow-hidden rounded-[3px] bg-white/[.28]"
            style={{ flex: `${end - start} 1 0` }}
          >
            <span
              className="block h-full bg-accent"
              style={{ width: `${known ? Math.min(Math.max((at - start) / (end - start), 0), 1) * 100 : 0}%` }}
            />
          </span>
        ))}
      </span>

      {known &&
        marks.map((time) => (
          <span
            key={time}
            aria-hidden
            className="pointer-events-none absolute bottom-0 size-[3px] -translate-x-1/2 rounded-full bg-white"
            style={{ left: along(time) }}
          />
        ))}
      {known && (
        <span
          aria-hidden
          className="pointer-events-none absolute h-5 w-1.5 -translate-x-1/2 rounded-[3px] bg-white"
          style={{ left: along(done * duration) }}
        />
      )}
      <HiddenRange {...range} />
    </div>
  );
}
