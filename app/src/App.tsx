import * as React from 'react';
import { Dialogs } from '@/components/library/dialogs';
import { PlayerSurface } from '@/components/player/PlayerSurface';
import { Sidebar } from '@/components/frame/Sidebar';
import { Strip } from '@/components/frame/Strip';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { onFileDrop, onOpenFile, takeLaunchFile } from '@/desktop';
import { useSavedLevels } from '@/features/playback/usePlaybackMemory';
import { useWindowHabits } from '@/features/useWindowHabits';
import { Library } from '@/screens/Library';
import SettingsScreen from '@/screens/Settings';
import { useDiscordStore } from '@/store/discordStore';
import { followLibrary } from '@/store/libraryStore';
import { useNotices } from '@/store/noticeStore';
import { usePlaylistStore } from '@/store/playlistStore';
import { isMusic, useSession } from '@/store/sessionStore';
import { useUpdates } from '@/store/updateStore';
import { useView } from '@/store/viewStore';

export default function App() {
  const { player, settings } = useView();
  const source = useSession((state) => state.source);
  const notices = useNotices((state) => state.notices);
  const updates = useUpdates();
  const [dragging, setDragging] = React.useState(false);
  const playingMusic = isMusic(source);

  useWindowHabits();
  // Here and not in the player: Home says how long things take at this speed.
  useSavedLevels();

  React.useEffect(() => {
    // The shell cannot read the page's storage, so it is told the setting once.
    useDiscordStore.getState().sync();
    void useUpdates.getState().check();
    void usePlaylistStore.getState().load();
    return followLibrary();
  }, []);

  React.useEffect(() => {
    const { openPath } = useSession.getState();
    void takeLaunchFile().then((path) => path && openPath(path));
    const stopOpening = onOpenFile(openPath);
    const stopDropping = onFileDrop({
      over: () => setDragging(true),
      leave: () => setDragging(false),
      drop: ([path]) => path && openPath(path),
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
      <div className="fixed inset-0 flex flex-col bg-base text-fg">
        <div className="flex min-h-0 flex-1">
          <Sidebar />
          <div className="flex min-w-0 flex-1 flex-col">
            <Strip />
            <main className="relative min-h-0 flex-1">
              {settings ? (
                <SettingsScreen updates={{ ...updates, onInstall: () => void updates.install() }} />
              ) : (
                <Library />
              )}
            </main>
          </div>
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
        <Dialogs />
        <Toaster toasts={notices} />
      </div>
    </TooltipProvider>
  );
}
