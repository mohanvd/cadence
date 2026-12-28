import * as React from 'react';
import { Dialogs } from '@/components/library/dialogs';
import { PlayerSurface } from '@/components/player/PlayerSurface';
import { TitleBar } from '@/components/TitleBar';
import { closeMenus } from '@/components/ui/popover';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { onFileDrop, onOpenFile, takeLaunchFile } from '@/desktop';
import { useWindowHabits } from '@/features/useWindowHabits';
import { Library } from '@/screens/Library';
import SettingsScreen from '@/screens/Settings';
import { useDiscordStore } from '@/store/discordStore';
import { followLibrary } from '@/store/libraryStore';
import { useNotices } from '@/store/noticeStore';
import { usePlaylistStore } from '@/store/playlistStore';
import { isMusic, useSession } from '@/store/sessionStore';
import { useUpdates } from '@/store/updateStore';
import { useView, useViewStore } from '@/store/viewStore';

export default function App() {
  const { player, settings } = useView();
  const source = useSession((state) => state.source);
  const notices = useNotices((state) => state.notices);
  const updates = useUpdates();
  const [dragging, setDragging] = React.useState(false);
  const { setPlayer } = useViewStore.getState();
  const docked = source !== null && !player;

  useWindowHabits();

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

  /* Leaving a film closes it. Music plays on, with a bar to come back by.
     Watched here because there are several ways to leave. */
  React.useEffect(() => {
    if (docked && !isMusic(source)) useSession.getState().close();
  }, [docked, source]);

  return (
    <TooltipProvider delayDuration={400}>
      <div className={`app-shell${docked ? ' app-shell--playing' : ''}`}>
        <TitleBar />
        <main className="absolute inset-x-0 top-[var(--titlebar-h)] bottom-0 overflow-hidden">
          <Library />
        </main>
        {source && (
          <PlayerSurface
            source={source}
            title={source.name}
            minimised={!player}
            onExpand={() => setPlayer(true)}
            onBack={() => useSession.getState().close()}
            onMinimise={() => {
              closeMenus();
              setPlayer(false);
            }}
          />
        )}
        {settings && <SettingsScreen updates={{ ...updates, onInstall: () => void updates.install() }} />}
        {dragging && (
          <div className="pointer-events-none fixed inset-2 z-[200] rounded-[10px] border-2 border-fg/70" aria-hidden />
        )}
        <Dialogs />
        <Toaster toasts={notices} />
      </div>
    </TooltipProvider>
  );
}
