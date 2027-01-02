import { Scroller } from '@/components/ui/scroller';
import { usePage } from '@/store/viewStore';
import { Films, Shelves } from './Films';
import { Folder } from './Folder';
import { Home } from './Home';
import { Albums, Artists, Playlists, Songs } from './Music';

/** The page that is open. */
export function Library() {
  const { section, id } = usePage();
  return (
    <Scroller place={`${section}:${id ?? ''}`} className="pt-1 pr-4 pb-5 pl-7 [scrollbar-gutter:stable]">
      {section === 'albums' ? (
        <Albums id={id} />
      ) : section === 'artists' ? (
        <Artists name={id} />
      ) : section === 'songs' ? (
        <Songs />
      ) : section === 'playlists' ? (
        <Playlists id={id} />
      ) : section === 'films' ? (
        <Films />
      ) : section === 'series' || section === 'courses' ? (
        <Shelves section={section} id={id} />
      ) : section === 'folders' && id ? (
        <Folder folder={id} />
      ) : (
        <Home />
      )}
    </Scroller>
  );
}
