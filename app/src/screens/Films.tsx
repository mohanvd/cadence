import * as React from 'react';
import { CardGrid, FilmMenu, Meter, ShelfCard, stillAt, VideoCard } from '@/components/library/Cards';
import { Still } from '@/components/library/Artwork';
import { Segmented } from '@/components/settings/controls';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icons';
import { useRows } from '@/components/ui/scroller';
import { count, formatLength } from '@/lib/format';
import { progressOf } from '@/lib/history';
import { nextIn } from '@/lib/home';
import { pathKey } from '@/lib/identity';
import { episodeOf, lessonTitle } from '@/lib/kinds';
import { cn } from '@/lib/utils';
import { sortVideos, titleOf, type Shelf, type Video, type VideoOrder } from '@/lib/videos';
import { useHistoryStore } from '@/store/historyStore';
import { useLibraryStore } from '@/store/libraryStore';
import { useSession } from '@/store/sessionStore';
import { useSettings } from '@/store/settingsStore';
import { readSaved, save } from '@/store/storage';
import { Nothing } from './Nothing';
import { PageHead } from './PageHead';

const ORDER = 'cadence-films-order';
const ORDERS: { value: VideoOrder; label: string }[] = [
  { value: 'title', label: 'Name' },
  { value: 'added', label: 'Newest' },
  { value: 'duration', label: 'Longest' },
];

export function Films() {
  const films = useLibraryStore((state) => state.sorted.films);
  const [order, setOrder] = React.useState<VideoOrder>(() => {
    const saved = readSaved(ORDER);
    return ORDERS.find(({ value }) => value === saved)?.value ?? 'title';
  });
  const groups = React.useMemo(() => [{ items: sortVideos(films, order) }], [films, order]);
  return (
    <>
      <PageHead title="Films" facts={[count(films.length, 'film')]}>
        <Segmented
          label="Order"
          value={order}
          onChange={(next) => {
            setOrder(next);
            save(ORDER, next);
          }}
          options={ORDERS}
        />
      </PageHead>
      {films.length === 0 && (
        <Nothing icon="film" title="No films yet" text="Add the folder your films are in. The files stay where they are." />
      )}
      <CardGrid groups={groups} shape="wide" keyOf={(video) => video.path}>
        {(video) => <VideoCard video={video} />}
      </CardGrid>
    </>
  );
}

const WORDS = {
  series: {
    title: 'Series',
    one: 'episode',
    icon: 'series',
    none: 'No series yet',
    how: 'Add the folder your series are in. Episodes are put in order by the numbers in their names.',
  },
  courses: {
    title: 'Courses',
    one: 'lesson',
    icon: 'course',
    none: 'No courses yet',
    how: 'Add a folder of lessons. They play in order, and each course remembers its own speed.',
  },
} as const;

/** Every series or every course, or one of them with what is in it. */
export function Shelves({ section, id }: { section: 'series' | 'courses'; id: string | null }) {
  const shelves = useLibraryStore((state) => state.sorted[section]);
  const open = shelves.find((shelf) => shelf.id === id);
  const groups = React.useMemo(() => [{ items: shelves }], [shelves]);
  if (open) return <OneShelf shelf={open} section={section} />;
  return (
    <>
      <PageHead title={WORDS[section].title} />
      {shelves.length === 0 && (
        <Nothing icon={WORDS[section].icon} title={WORDS[section].none} text={WORDS[section].how} />
      )}
      <CardGrid groups={groups} shape="wide" keyOf={(shelf) => shelf.id}>
        {(shelf) => <ShelfCard shelf={shelf} section={section} />}
      </CardGrid>
    </>
  );
}

function OneShelf({ shelf, section }: { shelf: Shelf; section: 'series' | 'courses' }) {
  const entries = useHistoryStore((state) => state.entries);
  const sorted = useLibraryStore((state) => state.sorted);
  const resumeAfter = useSettings((state) => state.resumeAfter);
  const next = nextIn(shelf, entries, sorted, resumeAfter);
  const known = React.useMemo(() => new Map(entries.map((entry) => [entry.key, entry])), [entries]);
  const begun = shelf.videos.some((video) => known.has(pathKey(video.path)));
  const { videos } = shelf;
  const length = videos.reduce((total, video) => total + video.duration, 0);
  return (
    <>
      <PageHead
        title={shelf.name}
        facts={[count(videos.length, WORDS[section].one), formatLength(length)]}
      >
        <Button variant="accent" onClick={() => useSession.getState().openPath(videos[next]!.path)}>
          <Icon name="play" size={16} />
          {begun ? 'Continue' : 'Play'}
        </Button>
      </PageHead>
      <Rows shelf={shelf} section={section} />
    </>
  );
}

const ROW = 84;

/** Episodes or lessons, in order. Arrow keys go from one to the next. */
function Rows({ shelf, section }: { shelf: Shelf; section: 'series' | 'courses' }) {
  const heights = React.useMemo(() => shelf.videos.map(() => ROW), [shelf]);
  const rows = useRows(heights);
  const onKeyDown = (event: React.KeyboardEvent) => {
    const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    const now = (event.target as HTMLElement).closest<HTMLElement>('[data-row]');
    if (!by || !now) return;
    event.preventDefault();
    event.stopPropagation();
    const to = Number(now.dataset.row) + by;
    rows.reveal(to);
    rows.ref.current?.querySelector<HTMLElement>(`[data-row="${to}"]`)?.focus({ preventScroll: true });
  };
  return (
    <div ref={rows.ref} role="list" className="relative -mx-2" style={{ height: rows.height }} onKeyDown={onKeyDown}>
      {rows.visible.map(({ at, top }) => (
        <div key={at} role="listitem" className="absolute inset-x-0" style={{ top, height: ROW }}>
          <Row video={shelf.videos[at]!} at={at} section={section} />
        </div>
      ))}
    </div>
  );
}

function Row({ video, at, section }: { video: Video; at: number; section: 'series' | 'courses' }) {
  const entry = useHistoryStore((state) =>
    state.entries.find((candidate) => candidate.key === pathKey(video.path)),
  );
  const play = () => useSession.getState().openPath(video.path);
  const progress = progressOf(entry);
  const seen = entry?.finished && progress === 0;
  const number = section === 'series' ? (episodeOf(video.file)?.number ?? at + 1) : at + 1;
  return (
    <FilmMenu path={video.path} entry={entry} onPlay={play}>
      <button
        type="button"
        data-row={at}
        onClick={play}
        className="flex w-full items-center gap-4 rounded-[6px] px-2 py-1.5 text-left transition-colors duration-[120ms] hover:bg-hover"
      >
        <span className="w-7 shrink-0 text-right text-fg-subtle tabular-nums">{number}</span>
        <span className="relative block h-[72px] w-32 shrink-0 overflow-hidden rounded-[6px]">
          <Still
            path={video.path}
            version={video.modified}
            at={entry && entry.position > 0 ? entry.position : stillAt(video.duration)}
            className="size-full"
          />
        </span>
        <span className="min-w-0 flex-1">
          <bdi className={cn('block truncate text-[14px] font-semibold', seen ? 'text-fg-muted' : 'text-fg')}>
            {section === 'courses' ? lessonTitle(video.file) : titleOf(video.file)}
          </bdi>
          <span className="mt-0.5 flex items-center gap-2.5 text-fg-muted tabular-nums">
            <Meter value={progress} />
            {progress > 0
              ? `${formatLength(video.duration - entry!.position)} left`
              : formatLength(video.duration)}
          </span>
        </span>
        {seen && (
          <span className="mr-2 flex shrink-0 items-center gap-1.5 text-[12px] text-fg-subtle">
            <Icon name="check" size={16} />
            Watched
          </span>
        )}
      </button>
    </FilmMenu>
  );
}
