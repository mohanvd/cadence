import * as React from 'react';
import { Dialogs } from '@/components/library/dialogs';
import { PlayerSurface } from '@/components/player/PlayerSurface';
import { Queue } from '@/components/frame/Queue';
import { Sidebar } from '@/components/frame/Sidebar';
import { Strip } from '@/components/frame/Strip';
import { Search } from '@/components/search/Search';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { onFileDrop, onOpenFile, takeLaunchFile } from '@/desktop';
import { useMiniWindow } from '@/features/mini';
import { dropped } from '@/features/dropped';
import { useSavedLevels } from '@/features/playback/usePlaybackMemory';
import { useLiveColour } from '@/features/useLiveColour';
import { useRoomForQueue } from '@/features/useMedia';
import { useWindowHabits } from '@/features/useWindowHabits';
import { Library } from '@/screens/Library';
import SettingsScreen from '@/screens/Settings';
import { cn } from '@/lib/utils';
import { useDiscordStore } from '@/store/discordStore';
import { followLibrary } from '@/store/libraryStore';
import { useNotices } from '@/store/noticeStore';
import { usePlaysStore } from '@/store/playsStore';
import { usePlaylistStore } from '@/store/playlistStore';
import { isMusic, useSession } from '@/store/sessionStore';
import { useUpdates } from '@/store/updateStore';
import { useView, useViewStore } from '@/store/viewStore';

export default function App() {
  const { page, player, settings } = useView();
  const source = useSession((state) => state.source);
  const notices = useNotices((state) => state.notices);
  const updates = useUpdates();
  const [dragging, setDragging] = React.useState(false);
  const playingMusic = isMusic(source);
  const room = useRoomForQueue();
  const queueOpen = useViewStore((state) => (room ? state.queueOpen : state.queueOver)) && playingMusic;
  const mini = useViewStore((state) => state.mini);
  const searchOpen = useViewStore((state) => state.searchOpen);
  const onAlbum = !settings && page.section === 'albums' && page.id !== null;

  useWindowHabits();
  useMiniWindow();
  // Here and not in the player: Home says how long things take at this speed.
  useSavedLevels();
  useLiveColour(playingMusic && source?.kind === 'path' ? source.path : null);

  React.useEffect(() => {
    // The shell cannot read the page's storage, so it is told the setting once.
    useDiscordStore.getState().sync();
    void useUpdates.getState().check();
    void usePlaylistStore.getState().load();
    void usePlaysStore.getState().load();
    return followLibrary();
  }, []);

  React.useEffect(() => {
    const { openPath } = useSession.getState();
    void takeLaunchFile().then((path) => path && openPath(path));
    const stopOpening = onOpenFile(openPath);
    const stopDropping = onFileDrop({
      over: () => setDragging(true),
      leave: () => setDragging(false),
      drop: ([path]) => path && dropped(path),
    });
    return () => {
      stopOpening();
      stopDropping();
    };
  }, []);

  /* Leaving a film closes it. Watched here because there are several ways to
     leave. Music has nothing to leave: it plays along the bottom throughout. */
  React.useEffect(() => {
    if (source && !player && !playingMusic) useSession.getState().close();
  }, [source, player, playingMusic]);

  return (
    <TooltipProvider delayDuration={400}>
      <div className="app fixed inset-0 flex flex-col bg-base text-fg">
        {/* Not drawn behind a film, and nothing in it can be reached with Tab. */}
        <div className={cn('relative flex min-h-0 flex-1', ((source && !playingMusic && !settings) || mini) && 'invisible')}>
          <Sidebar />
          <div
            className={cn(
              'flex min-w-0 flex-1 flex-col transition-colors duration-[360ms]',
              onAlbum ? 'bg-live-ground' : 'bg-base',
            )}
          >
            <Strip buttons={!(room && queueOpen)} />
            <main className="relative min-h-0 flex-1">
              {settings ? (
                <SettingsScreen updates={{ ...updates, onInstall: () => void updates.install() }} />
              ) : (
                <Library />
              )}
            </main>
          </div>
          {queueOpen && <Queue docked={room} />}
        </div>
        {/* A film covers the frame. Music adds the transport under it. */}
        {source && (
          <PlayerSurface
            source={source}
            title={source.name}
            covered={settings}
            onBack={() => useSession.getState().close()}
          />
        )}
        {dragging && (
          <div className="pointer-events-none fixed inset-2 z-[200] rounded-[10px] border-2 border-fg/70" aria-hidden />
        )}
        {searchOpen && <Search />}
        <Dialogs />
        <Toaster toasts={notices} />
      </div>
    </TooltipProvider>
  );
}
