import * as React from 'react';
import { offsetsOf, rowsBetween, type Range } from '@/lib/rows';
import { cn } from '@/lib/utils';

const ScrollerContext = React.createContext<HTMLElement | null>(null);

/** Where each page was left, so going back finds it there. */
const places = new Map<string, number>();

/**
 * The part of a page that scrolls.
 *
 * `place` names the page. Its position is kept under that name and put back
 * when the page is drawn again, before anything is painted.
 */
export function Scroller({
  place,
  className,
  children,
}: {
  place: string;
  className?: string;
  children: React.ReactNode;
}) {
  const [element, setElement] = React.useState<HTMLElement | null>(null);

  React.useLayoutEffect(() => {
    if (!element) return undefined;
    element.scrollTop = places.get(place) ?? 0;
    const remember = () => places.set(place, element.scrollTop);
    element.addEventListener('scroll', remember, { passive: true });
    return () => element.removeEventListener('scroll', remember);
  }, [element, place]);

  return (
    <div ref={setElement} className={cn('scroll-slim h-full overflow-y-auto', className)}>
      <ScrollerContext.Provider value={element}>{children}</ScrollerContext.Provider>
    </div>
  );
}

const SPARE = 6;

export interface Rows<T extends HTMLElement> {
  ref: React.RefObject<T | null>;
  /** The height of the whole list, drawn or not. */
  height: number;
  /** The rows to draw, each with where it goes. */
  visible: { at: number; top: number; height: number }[];
  /** Scroll no further than it takes to show this row. */
  reveal: (at: number) => void;
  /** Rows that fit on screen, for Page Up and Page Down. */
  page: () => number;
}

/**
 * Draw only the rows on screen.
 *
 * `heights` has one entry for each row.
 * Give it the same array until something changes.
 */
export function useRows<T extends HTMLElement = HTMLDivElement>(heights: readonly number[]): Rows<T> {
  const scroller = React.useContext(ScrollerContext);
  const ref = React.useRef<T>(null);
  const offsets = React.useMemo(() => offsetsOf(heights), [heights]);
  const [range, setRange] = React.useState<Range>({ from: 0, to: 0 });

  React.useLayoutEffect(() => {
    if (!scroller) return undefined;
    const measure = () => {
      const list = ref.current;
      if (!list) return;
      const top = scroller.getBoundingClientRect().top - list.getBoundingClientRect().top;
      const next = rowsBetween(offsets, top, top + scroller.clientHeight, SPARE);
      setRange((now) => (now.from === next.from && now.to === next.to ? now : next));
    };
    measure();
    scroller.addEventListener('scroll', measure, { passive: true });
    const resized = new ResizeObserver(measure);
    resized.observe(scroller);
    return () => {
      scroller.removeEventListener('scroll', measure);
      resized.disconnect();
    };
  }, [scroller, offsets]);

  const reveal = React.useCallback(
    (at: number) => {
      const list = ref.current;
      if (!scroller || !list || at < 0 || at >= offsets.length - 1) return;
      const start = list.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      const top = start + offsets[at]!;
      const bottom = start + offsets[at + 1]!;
      // Anything pinned to the top of the list covers this much of it.
      const pinned = Number(list.dataset.pinned ?? 0);
      if (top < pinned) scroller.scrollTop += top - pinned;
      else if (bottom > scroller.clientHeight) scroller.scrollTop += bottom - scroller.clientHeight;
    },
    [scroller, offsets],
  );

  const page = React.useCallback(
    () => Math.max(Math.floor((scroller?.clientHeight ?? 0) / (offsets[1] || 1)) - 1, 1),
    [scroller, offsets],
  );

  const count = offsets.length - 1;
  const visible = [];
  for (let at = range.from; at < Math.min(range.to, count); at += 1) {
    visible.push({ at, top: offsets[at]!, height: offsets[at + 1]! - offsets[at]! });
  }
  return { ref, height: offsets[count]!, visible, reveal, page };
}

/** How wide something is, kept up to date. */
export function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = React.useRef<T>(null);
  const [width, setWidth] = React.useState(0);
  React.useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const measure = () => setWidth(element.clientWidth);
    measure();
    const resized = new ResizeObserver(measure);
    resized.observe(element);
    return () => resized.disconnect();
  }, []);
  return [ref, width];
}
