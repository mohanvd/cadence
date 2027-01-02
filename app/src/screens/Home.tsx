import * as React from 'react';
import { Still } from '@/components/library/Artwork';
import {
  AlbumCard, CardRow, FilmMenu, Meter, ShelfCard, stillAt, useEntry, VideoCard, walk,
} from '@/components/library/Cards';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icons';
import { addFolder, openFile } from '@/features/pick';
import { apart, count, timeLeft } from '@/lib/format';
import { addedThisWeek, goingOn, playedLately, type Fresh, type Going } from '@/lib/home';
import { episodeName, lessonTitle } from '@/lib/kinds';
import { titleOf } from '@/lib/videos';
import { useHistoryStore } from '@/store/historyStore';
import { useLibraryStore } from '@/store/libraryStore';
import { useSession } from '@/store/sessionStore';
import { useSettings } from '@/store/settingsStore';
import { useSpeedIn } from '@/store/speedStore';

/** What to go on with, what is new, and what was played. A section with nothing in it is not drawn. */
export function Home() {
  const { folders, albums, sorted, songs, videos, loaded, scanning } = useLibraryStore();
  const entries = useHistoryStore((state) => state.entries);
  const resumeAfter = useSettings((state) => state.resumeAfter);

  const going = React.useMemo(
    () => goingOn(entries, sorted, resumeAfter).slice(0, 4),
    [entries, sorted, resumeAfter],
  );
  const fresh = React.useMemo(
    () => addedThisWeek(sorted, albums, Date.now() / 1000),
    [sorted, albums],
  );
  // A sleeve is square and a film is not, so they do not share a row.
  const records = fresh.flatMap((item) => (item.kind === 'album' ? item.album : []));
  const films = fresh.filter((item) => item.kind !== 'album');
  const lately = React.useMemo(() => playedLately(entries, albums), [entries, albums]);

  if (!loaded) return null;
  if (going.length + fresh.length + lately.length === 0) {
    if (folders.length === 0) return <FirstRun />;
    const empty = songs.length + videos.length === 0;
    return (
      <Middle
        text={
          !empty
            ? 'What you play will be here to go on with'
            : scanning
              ? 'Looking through your folders'
              : 'There is nothing to play in these folders yet'
        }
      />
    );
  }
  return (
    <div className="flex flex-col gap-[22px]">
      <h1 className="sr-only">Home</h1>
      {going.length > 0 && <Continue going={going} />}
      <CardRow title="Added this week" items={films} shape="wide" keyOf={(item) => item.key}>
        {(item) => <FreshCard item={item} />}
      </CardRow>
      <CardRow
        title={films.length > 0 ? 'New music' : 'Added this week'}
        items={records}
        shape="square"
        keyOf={(album) => album.id}
      >
        {(album) => <AlbumCard album={album} under={album.artist} />}
      </CardRow>
      <CardRow title="Recently played" items={lately} shape="square" keyOf={(album) => album.id}>
        {(album) => <AlbumCard album={album} under={album.artist} />}
      </CardRow>
      {folders.length === 0 && <NoFolders />}
    </div>
  );
}

const Middle = ({ text, children }: { text: string; children?: React.ReactNode }) => (
  <div className="flex h-full flex-col items-center justify-center gap-5 pb-12 text-center">
    <p className="text-[15px] text-fg">{text}</p>
    {children}
  </div>
);

const FirstRun = () => (
  <Middle text="Add a folder and Terso will keep it in order">
    <div className="flex gap-2">
      <Button variant="accent" onClick={() => void addFolder()}>Add a folder</Button>
      <Button variant="secondary" onClick={() => void openFile()}>Open a file</Button>
    </div>
  </Middle>
);

/**
 * For somebody who plays files and has added no folder.
 *
 * The first film played takes the place of `FirstRun`, and with it went the
 * only words that said what a folder is for. Everything else on this page comes
 * from one, so without this the page stayed a single card for good.
 */
const NoFolders = () => (
  <section className="flex flex-col items-start gap-3">
    <div>
      <h2 className="text-[15px] font-semibold text-fg">Your library</h2>
      <p className="mt-1 max-w-[56ch] text-fg-muted">
        Add the folders your films, lessons and music are in. They are sorted here, and the files stay where they are.
      </p>
    </div>
    <Button variant="accent" onClick={() => void addFolder()}>Add a folder</Button>
  </section>
);

/** What a thing is called, where it belongs, and how much of it is left. */
function useWords({ kind, name, shelf, number, position, duration }: Going) {
  const rate = useSpeedIn(kind === 'course' ? shelf!.id : null);
  const time = timeLeft(duration, position, rate);
  if (kind === 'course') {
    return {
      title: lessonTitle(name),
      place: `${apart(shelf!.name)}, lesson ${number} of ${shelf!.videos.length}`,
      time,
    };
  }
  if (kind === 'series') {
    const numbered = episodeName(name);
    const episode = numbered || titleOf(name);
    const next = `Next up: ${numbered ? episode.toLowerCase() : episode}`;
    return {
      title: numbered.startsWith('Season') ? shelf!.show : shelf!.name,
      place: position > 0 ? episode : next,
      time,
    };
  }
  return { title: titleOf(name), place: 'Film', time };
}

const playOf = (going: Going) => () => {
  const { openPath, openUrl } = useSession.getState();
  if (going.path) openPath(going.path);
  else if (going.url) openUrl(going.url);
};

const share = ({ position, duration }: Going) => (duration > 0 ? position / duration : 0);
const frameOf = ({ position, duration }: Going) => (position > 0 ? position : stillAt(duration));

function Continue({ going }: { going: Going[] }) {
  const [first, ...rest] = going;
  return (
    <section aria-label="Continue" onKeyDown={(event) => walk(event, 1)}>
      <h2 className="mb-2.5 text-[15px] font-semibold text-fg">Continue</h2>
      <div className="flex flex-wrap gap-6">
        <div className="flex-[1.9_1_440px] max-[640px]:flex-[1_1_100%]">
          <Large going={first!} />
        </div>
        {/* Kept when it is empty, so one film does not stretch across the window. */}
        <div className="flex flex-[1_1_340px] flex-col gap-[13px]">
          {rest.map((item) => (
            <Small key={item.key} going={item} />
          ))}
        </div>
      </div>
    </section>
  );
}

function Large({ going }: { going: Going }) {
  const { title, place, time } = useWords(going);
  const play = playOf(going);
  return (
    <FilmMenu path={going.path} entry={useEntry(going.path)} onPlay={play}>
      <button type="button" data-card onClick={play} className="group block w-full rounded-[8px] text-left">
        {/* Nothing is written on the picture. A lesson's has words of its own,
            and a title, a bar and a button over one is a browser's player. */}
        <Still
          path={going.path}
          version={going.version}
          at={frameOf(going)}
          width={1280}
          className="aspect-video max-h-[380px] w-full rounded-[8px] transition-[filter] duration-[120ms] group-hover:brightness-110"
        />
        <span className="mt-3.5 flex items-center gap-4">
          <span className="min-w-0 flex-1">
            <bdi className="line-clamp-2 font-display text-[22px] leading-[1.25] font-semibold text-fg">{title}</bdi>
            <span className="mt-1 flex items-center gap-2.5 text-fg-muted tabular-nums">
              <Meter value={share(going)} />
              <span className="truncate">{[going.kind !== 'film' && place, time].filter(Boolean).join(', ')}</span>
            </span>
          </span>
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-accent-fg transition-colors duration-[120ms] group-hover:bg-accent-hover">
            <Icon name="play" size={20} />
          </span>
        </span>
      </button>
    </FilmMenu>
  );
}

function Small({ going }: { going: Going }) {
  const { title, place, time } = useWords(going);
  const play = playOf(going);
  return (
    <FilmMenu path={going.path} entry={useEntry(going.path)} onPlay={play}>
      <button
        type="button"
        data-card
        onClick={play}
        className="group flex w-full items-center gap-4 rounded-[6px] text-left"
      >
        <span className="relative block h-[90px] w-40 shrink-0 overflow-hidden rounded-[6px] transition-[filter] duration-[120ms] group-hover:brightness-110">
          <Still path={going.path} version={going.version} at={frameOf(going)} className="size-full" />
        </span>
        <span className="min-w-0">
          <bdi className="block truncate text-[14px] font-semibold text-fg">{title}</bdi>
          <span className="mt-[3px] block truncate text-fg-muted">{place}</span>
          <span className="mt-0.5 flex items-center gap-2.5 text-fg-muted tabular-nums">
            <Meter value={share(going)} />
            <span className="truncate">{time}</span>
          </span>
        </span>
      </button>
    </FilmMenu>
  );
}

function FreshCard({ item }: { item: Exclude<Fresh, { kind: 'album' }> }) {
  if (item.kind === 'film') return <VideoCard video={item.video} />;
  const { shelf, fresh } = item;
  const all = fresh.length === shelf.videos.length;
  const course = item.kind === 'course';
  const words = course
    ? count(fresh.length, all ? 'lesson' : 'new lesson')
    : count(fresh.length, all ? 'episode' : 'new episode');
  return <ShelfCard shelf={shelf} section={course ? 'courses' : 'series'} under={words} />;
}
