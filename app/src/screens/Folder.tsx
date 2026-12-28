import * as React from 'react';
import { CardGrid, VideoCard } from '@/components/library/Cards';
import { TrackList } from '@/components/library/TrackList';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icons';
import { count, formatLength } from '@/lib/format';
import { shortFolder } from '@/lib/identity';
import { finder } from '@/lib/kinds';
import { sortSongs, totalOf } from '@/lib/library';
import { shelvesOf } from '@/lib/videos';
import { useLibraryStore } from '@/store/libraryStore';
import { useSession } from '@/store/sessionStore';
import { PageHead } from './PageHead';

/** Everything in one watched folder, as it is laid out on the disk. */
export function Folder({ folder }: { folder: string }) {
  const { folders, songs, videos, missing } = useLibraryStore();
  const find = React.useMemo(() => finder(folders), [folders]);
  const inside = React.useMemo(
    () => sortSongs(songs.filter((song) => find(song.path) === folder), 'folder'),
    [songs, find, folder],
  );
  const shelves = React.useMemo(
    () =>
      shelvesOf(videos.filter((video) => find(video.path) === folder)).map((shelf) => ({
        title: shelf.name,
        items: shelf.videos,
      })),
    [videos, find, folder],
  );
  const films = shelves.reduce((total, shelf) => total + shelf.items.length, 0);
  const title = shortFolder(folder);
  const play = (at: number) =>
    useSession.getState().playList(inside.map((song) => song.path), at, title);
  return (
    <>
      <PageHead
        title={title}
        facts={
          films + inside.length === 0
            ? ['Nothing to play in here yet']
            : [
                films > 0 ? count(films, 'video') : '',
                inside.length > 0 ? count(inside.length, 'song') : '',
                formatLength(totalOf(inside)),
                missing.includes(folder) ? 'unplugged' : '',
              ]
        }
      >
        {inside.length > 0 && (
          <Button variant="accent" onClick={() => play(0)}>
            <Icon name="play" size={16} />
            Play
          </Button>
        )}
      </PageHead>
      {films > 0 && (
        <div className="mb-6">
          <CardGrid groups={shelves} shape="wide" keyOf={(video) => video.path}>
            {(video) => <VideoCard video={video} />}
          </CardGrid>
        </div>
      )}
      {inside.length > 0 && (
        <TrackList songs={inside} label={title} columns={['sleeve', 'album']} onPlay={play} />
      )}
    </>
  );
}
