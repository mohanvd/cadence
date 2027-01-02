import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icons';
import { Transport } from '@/components/frame/Transport';
import { useExclusiveMenu } from '@/components/ui/popover';
import { TooltipProvider } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { formatTime } from '@/lib/format';
import type { MediaSourceInput } from '@/engine/types';
import { useKeyboardShortcuts } from '@/features/keyboard/useKeyboardShortcuts';
import { usePlayerFeatures } from '@/features/usePlayerFeatures';
import { usePlayCount } from '@/features/playback/usePlayCount';
import { usePlaybackMemory, type ResumeInfo } from '@/features/playback/usePlaybackMemory';
import { useWheelControls } from '@/features/playback/useWheelControls';
import {
  useMediaSession,
  useWakeLock,
} from '@/features/playback/useSystemIntegration';
import { useMusicMode } from '@/features/playback/useMusicMode';
import { useNowPlaying } from '@/features/playback/useNowPlaying';
import { useSection } from '@/features/playback/useSection';
import { useVideoFit } from '@/features/playback/useVideoFit';
import { takeSubtitles } from '@/features/dropped';
import { leaveMini, useWindowDrag } from '@/features/mini';
import { useFilmFacts } from '@/features/useFilmFacts';
import { useLesson } from '@/features/useLesson';
import { useMedia } from '@/features/useMedia';
import { pictureFacts } from '@/lib/facts';
import { closeMenu, closeMenus } from '@/lib/menus';
import { titleOf } from '@/lib/videos';
import { enterCourse } from '@/store/speedStore';
import { useSettings } from '@/store/settingsStore';
import { settingsOpen, useViewStore } from '@/store/viewStore';
import { setWindowFullscreen } from '@/desktop';
import { MusicStage } from './MusicStage';
import { Toaster, useToaster } from '@/components/ui/toaster';
import { PortalContainerProvider } from '@/components/ui/portal-container';
import { AmbientGlow } from './AmbientGlow';
import {
  GestureFeedback,
  type FeedbackKind,
  type GestureFeedbackHandle,
} from './GestureFeedback';
import { ShortcutsSheet } from './ShortcutsSheet';
import { PlayerContextMenu } from './PlayerContextMenu';
import {
  usePlayerStore,
  useTrackState,
  useIsLoading,
  useIsPaused,
  usePlayerActions,
  usePlayerError,
  useEngine,
} from '@/store/playerStore';
import { notify } from '@/store/noticeStore';
import { isMusic, useQueueControls, useSession } from '@/store/sessionStore';
import { fileKey } from '@/lib/identity';
import { FilmControls, FilmHead } from './FilmControls';
import { LectureControls, LectureHead } from './LectureControls';
import { LecturePanel } from './LecturePanel';
import { Listening } from './Listening';
import { MiniFilm, MiniMusic } from './MiniPlayer';
import { SettingsMenu } from './SettingsMenu';
import { SubtitleOverlay } from './SubtitleOverlay';
import { TracksPanel } from './TracksPanel';

/** Hide the cursor and chrome after this long without pointer movement. */
const IDLE_MS = 2500;

/**
 * How long a click on the picture waits to see whether it is half of a
 * double-click. Long enough for a quick pair, short enough not to feel late.
 */
const CLICK_DELAY_MS = 230;

export interface PlayerSurfaceProps {
  source: MediaSourceInput;
  title: string;
  onBack: () => void;
  /** Something else fills the window for now. The picture goes and the film waits. */
  covered: boolean;
}

/**
 * Hosts the playback engine and all chrome layered over it.
 *
 * The engine owns the actual `<video>` or `<canvas>` and appends it into
 * `mountRef`. React never renders that element, which is deliberate: it lets a
 * backend swap its rendering surface without React reconciling a node that has
 * live decoder state attached to it.
 */
export function PlayerSurface({
  source,
  title,
  onBack,
  covered,
}: PlayerSurfaceProps) {
  const queue = useQueueControls();
  const onNext = queue.hasNext ? queue.next : undefined;
  const onPrevious = queue.hasPrevious ? queue.previous : undefined;
  const position = queue.total > 1 ? { index: queue.index, total: queue.total } : null;
  const key = fileKey(source);
  const shellRef = React.useRef<HTMLDivElement>(null);
  // The portal target must be state, not just a ref: menus render on the same
  // pass the shell mounts, and a ref would still be null at that point.
  const [shellEl, setShellEl] = React.useState<HTMLDivElement | null>(null);
  const attachShell = React.useCallback((node: HTMLDivElement | null) => {
    shellRef.current = node;
    setShellEl(node);
  }, []);
  const mountRef = React.useRef<HTMLDivElement>(null);
  const idleTimer = React.useRef<number | undefined>(undefined);

  const { openSource, closeSource, togglePlay } = usePlayerActions();
  const loading = useIsLoading();
  const paused = useIsPaused();
  const error = usePlayerError();
  const { tracks, selectedAudioId } = useTrackState();
  const probe = usePlayerStore((state) => state.probe);

  const [chromeVisible, setChromeVisible] = React.useState(true);
  // Read rather than assumed: the player can mount while the page is already
  // fullscreen, and a button showing the wrong one of the two is the glitch.
  const [isFullscreen, setIsFullscreen] = React.useState(() =>
    typeof document !== 'undefined' && Boolean(document.fullscreenElement),
  );
  const [shortcutsOpen, setShortcutsOpen] = React.useState(false);
  const { open: tracksOpen, onOpenChange: setTracksOpen } = useExclusiveMenu('tracks', { stays: true });
  // Over the picture only in a narrow window, and then it is a panel like any other.
  const { open: notesOpen, onOpenChange: setNotesOpen } = useExclusiveMenu('notes', { stays: true });
  const ambient = useSettings((s) => s.ambient);
  const feedbackRef = React.useRef<GestureFeedbackHandle>(null);

  /* Music has no screen of its own, only the transport, so anything it has to
     say is said by the window. */
  const music = isMusic(source);
  const { toasts, show } = useToaster();
  const showToast = music ? notify : show;
  const listening = useViewStore((state) => state.view.player) && music && !covered;
  const features = usePlayerFeatures({
    fileKey: key,
    path: source.kind === 'path' ? source.path : null,
    name: source.name,
    onToast: showToast,
  });
  const fit = useVideoFit();

  /**
   * Tell the queue how this file went: it ran out, or it would not play.
   *
   * Not while looping, which is an instruction to play this file again.
   */
  const looping = features.loop;
  React.useEffect(() => {
    const { ended, failed } = useSession.getState();
    return usePlayerStore.subscribe((state, previous) => {
      if (state.ended && !previous.ended && !looping) ended();
      if (state.error && !previous.error) failed();
    });
  }, [looping]);

  const resume = usePlaybackMemory(key);
  usePlayCount(music && source.kind === 'path' ? key : null);
  const musicMode = useMusicMode(showToast);
  const song = useNowPlaying(source, music);
  const path = source.kind === 'path' ? source.path : null;
  const facts = useFilmFacts(music ? null : path);
  const section = useSection(key);

  /* A lesson keeps its place in a course, and the speed that course is heard
     at. In full screen it is watched as a film is: the notes are for sitting
     at a desk. The element that holds the picture is the same one in both, so
     going from one to the other does not touch what is playing. */
  const lesson = useLesson(music ? null : path);
  const mini = useViewStore((state) => state.mini);
  const lecture = !isFullscreen && !mini && path !== null ? lesson : null;
  const roomForNotes = useMedia('(min-width: 980px)');
  const course = lesson?.course.id ?? null;
  React.useEffect(() => {
    enterCourse(course);
    return () => enterCourse(null);
  }, [course]);

  // Both belong to this file, and outlive this component unless told.
  React.useEffect(
    () => () => {
      closeMenu('tracks');
      closeMenu('notes');
    },
    [key, mini],
  );

  // The list of keys covers the whole player.
  React.useEffect(() => {
    if (shortcutsOpen) closeMenus();
  }, [shortcutsOpen]);

  // There is no room in it to say what went wrong, or for a list of keys.
  React.useEffect(() => {
    if (mini && ((error && !music) || shortcutsOpen)) leaveMini();
  }, [mini, music, error, shortcutsOpen]);
  const drag = useWindowDrag(mini && !music);

  // Media keys, the OS Now Playing panel, and the taskbar transport.
  useMediaSession(
    song?.title ?? title,
    /* Under the title in the Windows panel. Who it is by, when the file says
       so; otherwise where it sits in the queue, which is what a film has
       instead. */
    song?.artist ?? (position ? `${position.index} of ${position.total}` : ''),
    { next: onNext, previous: onPrevious },
    song?.album ?? '',
    music,
    music ? path : null,
  );
  // Stop the display dimming mid-lecture, but only while actually playing, and
  // never in music mode, where holding the screen awake for audio is the exact
  // waste the mode exists to avoid.
  // A record filling the screen is being looked at, and is the exception.
  useWakeLock(!paused && (!musicMode.enabled || (music && isFullscreen)));
  /**
   * How the picture is to look. The engine does it, whichever it is, and a new
   * one is told all of it again.
   */
  const engine = useEngine();
  const { brightness, contrast, saturation, hue } = features.filters.filters;
  const { zoom, pan } = features.zoomPan;
  React.useEffect(() => {
    engine?.setLook({
      fit: fit.mode,
      zoom,
      x: pan.x,
      y: pan.y,
      brightness,
      contrast,
      saturation,
      hue,
      glow: ambient && !musicMode.enabled,
      hidden: musicMode.enabled,
    });
  }, [
    engine, fit.mode, zoom, pan.x, pan.y, brightness, contrast, saturation, hue, ambient,
    musicMode.enabled,
  ]);

  /** Subtitles dropped on the window belong to this film. */
  const { loadSubtitleFile } = features;
  const loadSubtitles = React.useRef(loadSubtitleFile);
  loadSubtitles.current = loadSubtitleFile;
  React.useEffect(() => {
    if (music) return undefined;
    return takeSubtitles((dropped) => void loadSubtitles.current(dropped));
  }, [music]);

  // Load whenever the source changes; tear down on unmount.
  React.useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    void openSource(source, mount);
    return () => closeSource();
  }, [source, openSource, closeSource]);

  /**
   * Pull focus into the player as soon as it opens.
   *
   * Without this, whatever opened the player keeps DOM focus behind the
   * overlay, and the library's drop zone is a `role="button"` with its own
   * Space handler, so hitting Space to pause would re-open the file picker
   * instead. Calling `preventDefault` in the global shortcut listener cannot
   * help: that element's own handler runs first, on the way up.
   */
  React.useEffect(() => {
    if (music) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body) active.blur();
    shellRef.current?.focus({ preventScroll: true });
  }, [source, music]);

  /**
   * Keep the window, the button and the page agreeing about fullscreen.
   *
   * The window follows the page (see `setWindowFullscreen`), on every change
   * whatever caused it: the button, F, a double-click, or Escape, which the
   * browser handles itself and tells nobody about but this event.
   */
  React.useEffect(() => {
    const handler = () => {
      const on = Boolean(document.fullscreenElement);
      fullscreenBusyUntil.current = 0;
      setIsFullscreen(on);
      void setWindowFullscreen(on);
    };
    document.addEventListener('fullscreenchange', handler);
    return () => {
      document.removeEventListener('fullscreenchange', handler);
      /* Leaving the player takes its element out of the page, which ends the
         page's fullscreen without this listener there to hear it; the window
         would have stayed fullscreen over the library. */
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      void setWindowFullscreen(false);
    };
  }, []);

  /* A covered film is `display: none`, and a hidden element left fullscreen is
     a black screen with nothing on it. It waits, and carries on after if it was
     playing before. */
  React.useEffect(() => {
    if (!covered || music) return undefined;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    const { paused: still, pause } = usePlayerStore.getState();
    if (still) return undefined;
    pause();
    return () => usePlayerStore.getState().play();
  }, [covered, music]);

  const revealChrome = React.useCallback(() => {
    setChromeVisible(true);
    window.clearTimeout(idleTimer.current);
    // Chrome stays put while paused (a paused player is being read, not
    // watched) and in music mode, where hiding the transport would leave an
    // empty screen with no way back to it.
    // It also stays while tracks are being chosen, which takes listening.
    if (paused || musicMode.enabled || tracksOpen) return;
    idleTimer.current = window.setTimeout(() => setChromeVisible(false), IDLE_MS);
  }, [paused, musicMode.enabled, tracksOpen]);

  React.useEffect(() => {
    revealChrome();
    return () => window.clearTimeout(idleTimer.current);
  }, [revealChrome]);

  /* One change at a time. A second request while the first is still under way
     reads the old state and asks for the same thing again, or the opposite,
     which is the flicker in and out a quick double press produced. */
  /* Cleared when the change lands, when it fails, or after a second at most:
     a request the browser never answers must not leave the button dead. */
  const fullscreenBusyUntil = React.useRef(0);
  const toggleFullscreen = React.useCallback(() => {
    if (performance.now() < fullscreenBusyUntil.current) return;
    leaveMini();
    // Music has no element of its own to fill the screen with, so the page does.
    if (music) useViewStore.getState().setPlayer(true);
    const filling = music ? document.documentElement : shellRef.current;
    const change = document.fullscreenElement
      ? document.exitFullscreen()
      : filling?.requestFullscreen({ navigationUI: 'hide' });
    if (!change) return;
    fullscreenBusyUntil.current = performance.now() + 1000;
    void change
      .catch(() => {})
      .finally(() => {
        fullscreenBusyUntil.current = 0;
      });
  }, [music]);

  /* Out of the listening view. The browser takes the first Escape itself when it
     is filling the screen, and this is the second. */
  const closeListening = React.useCallback(() => useViewStore.getState().setPlayer(false), []);
  React.useEffect(() => {
    if (!listening || shortcutsOpen) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) closeListening();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [listening, shortcutsOpen, closeListening]);
  /* Left some other way, by Back or a command, it must not leave the screen
     filled. Nor may a film that had the screen hand it to a song: what fills it
     then is the film's own element, which music hides. */
  React.useEffect(() => {
    const filling = document.fullscreenElement;
    if (music && filling && !(listening && filling === document.documentElement)) {
      void document.exitFullscreen().catch(() => {});
    }
  }, [music, listening]);

  const toggleAmbient = React.useCallback(() => {
    const { ambient: on, set } = useSettings.getState();
    set({ ambient: !on });
  }, []);

  // The gesture hook is untyped JS, so the payload arrives as `unknown` and is
  // narrowed by `kind` inside the overlay.
  const triggerFeedback = React.useCallback((kind: FeedbackKind, value: unknown) => {
    feedbackRef.current?.trigger(kind, value as never);
  }, []);

  /**
   * Toggle playback and flash the state.
   *
   * The flash matters most when the click landed on the picture rather than a
   * button; without it there is no confirmation that the click registered at
   * all, only a frame that did or did not change.
   */
  const togglePlayWithFeedback = React.useCallback(() => {
    const wasPaused = usePlayerStore.getState().paused;
    togglePlay();
    /* No flash over a record sleeve. The mark exists because a click on a film
       changes a picture that may not visibly change, so without it there is no
       sign the click landed. Music has a transport on screen the whole time
       whose button has just swapped, which is the same confirmation without a
       glyph the size of a fist over the artwork. */
    if (!music) triggerFeedback('play', wasPaused ? 'play' : 'pause');
    revealChrome();
  }, [togglePlay, triggerFeedback, revealChrome, music]);

  /**
   * Drag to pan while zoomed.
   *
   * Pointer events rather than mouse events so the capture survives the cursor
   * leaving the frame mid-drag, and restricted to mouse and pen because touch
   * on this surface already means the swipe gestures below.
   *
   * The drag is tracked here as well as in the hook so a pan can suppress the
   * click that follows it; otherwise every drag would also toggle playback.
   */
  const { startPan, onPanMove, endPan, isZoomed } = features.zoomPan;
  const dragOrigin = React.useRef<{ x: number; y: number } | null>(null);
  const dragMoved = React.useRef(false);

  const handlePanStart = React.useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!isZoomed || mini || event.button !== 0 || event.pointerType === 'touch') return;
      dragOrigin.current = { x: event.clientX, y: event.clientY };
      dragMoved.current = false;
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Capture is an improvement, not a requirement: a pointer that has
        // already been released throws here and the drag still works.
      }
      startPan(event);
    },
    [isZoomed, mini, startPan],
  );

  const handlePanMove = React.useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const origin = dragOrigin.current;
      if (!origin) return;
      // A few pixels of travel is a click with a shaky hand, not a drag.
      if (
        Math.abs(event.clientX - origin.x) > 4 ||
        Math.abs(event.clientY - origin.y) > 4
      ) {
        dragMoved.current = true;
      }
      onPanMove(event);
    },
    [onPanMove],
  );

  const handlePanEnd = React.useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!dragOrigin.current) return;
      dragOrigin.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      endPan();
    },
    [endPan],
  );

  /**
   * A click on the picture plays or pauses; a double-click goes fullscreen.
   *
   * The two used to share their first click, so every double-click paused the
   * film and started it again on the way into fullscreen, a stutter in the
   * sound and two flashes over the picture. The single click now waits a
   * moment to be sure it is one, and the second click of a pair cancels it.
   */
  const clickTimer = React.useRef<number | undefined>(undefined);
  React.useEffect(() => () => window.clearTimeout(clickTimer.current), []);

  const handleSurfaceClick = React.useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (dragMoved.current) {
        dragMoved.current = false;
        return;
      }
      window.clearTimeout(clickTimer.current);
      clickTimer.current = undefined;
      // The second click of a double: the double-click handler has it.
      if (event.detail > 1) return;
      if (tracksOpen) {
        setTracksOpen(false);
        return;
      }
      clickTimer.current = window.setTimeout(() => {
        clickTimer.current = undefined;
        togglePlayWithFeedback();
      }, CLICK_DELAY_MS);
    },
    [togglePlayWithFeedback, tracksOpen],
  );

  const handleSurfaceDoubleClick = React.useCallback(() => {
    window.clearTimeout(clickTimer.current);
    clickTimer.current = undefined;
    if (mini) leaveMini();
    else toggleFullscreen();
  }, [toggleFullscreen, mini]);

  /**
   * Wheel over the picture adjusts volume; a horizontal trackpad swipe scrubs.
   * Both report through the overlay in the middle of the picture.
   */
  useWheelControls({
    targetRef: shellRef,
    enabled: !shortcutsOpen,
    onVolume: (volume, muted) => {
      triggerFeedback('volume', { volume, muted });
      revealChrome();
    },
    onSeek: (delta) => {
      triggerFeedback('seek', delta);
      revealChrome();
    },
  });

  useKeyboardShortcuts({
    toggleFullscreen,
    toggleAmbient,
    togglePlay: togglePlayWithFeedback,
    toggleShortcuts: () => setShortcutsOpen((v) => !v),
    next: onNext,
    previous: onPrevious,
    toggleSubtitles: features.subtitles.toggle,
    toggleLoop: features.toggleLoop,
    addBookmark: features.addBookmarkAtPlayhead,
    takeScreenshot: features.takeScreenshot,
    zoomIn: features.zoomPan.zoomIn,
    zoomOut: features.zoomPan.zoomOut,
    resetZoom: features.zoomPan.resetZoom,
  });

  // Any shortcut that changes playback should also bring the chrome back, so
  // the user sees the result of what they just pressed.
  React.useEffect(() => {
    const onKey = () => {
      if (!settingsOpen()) revealChrome();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [revealChrome]);

  const shown = lecture !== null || chromeVisible;
  const controls = {
    features,
    ambient: { enabled: ambient, toggle: toggleAmbient },
    musicMode,
    fit,
    music: musicMode.forced,
    tracksOpen,
    onTracks: () => setTracksOpen(!tracksOpen),
    onFullscreen: toggleFullscreen,
  };

  const musicMenu = (
    <SettingsMenu
      features={features}
      ambient={{ enabled: ambient, toggle: toggleAmbient }}
      musicMode={musicMode}
      fit={fit}
      music
    />
  );

  return (
    <TooltipProvider delayDuration={400}>
      {/* With music the overlay is hidden, and a menu mounted in it would open
          where nobody can see it. */}
      <PortalContainerProvider container={music ? null : shellEl}>
        {music && mini && <MiniMusic path={path} title={title} song={song} />}
        {music && !mini && !listening && (
          <Transport path={path} title={title} song={song} extra={musicMenu} />
        )}
        {listening && !mini && (
          <Listening
            path={path}
            title={title}
            song={song}
            fullscreen={isFullscreen}
            onFullscreen={toggleFullscreen}
            onClose={closeListening}
            extra={musicMenu}
          />
        )}
        {music && !mini && resume && <ResumeNotice resume={resume} className={cn('fixed left-3.5', listening ? 'top-14' : 'bottom-[88px]')} />}
        {music && shortcutsOpen && (
          <div className="fixed inset-0 z-[210]">
            <ShortcutsSheet onClose={() => setShortcutsOpen(false)} />
          </div>
        )}

      <div
        ref={attachShell}
        hidden={music || covered}
        // Focusable so the player itself can hold focus, but not a tab stop,
        // Tab should still reach the real controls inside it.
        tabIndex={-1}
        className={cn(
          'player-overlay fixed inset-0 z-[100] overflow-hidden outline-none',
          // Not while it is put away: `flex` would win over `hidden`.
          lecture && !covered && 'flex',
          !shown && 'cursor-none',
        )}
        {...drag}
        onPointerMove={(event) => {
          revealChrome();
          drag.onPointerMove(event);
        }}
        onPointerLeave={() => !paused && !tracksOpen && setChromeVisible(false)}
      >
        <div className={lecture ? 'flex min-w-0 flex-[999_1_640px] flex-col bg-base' : 'contents'}>
          {lecture && (
            <LectureHead
              lesson={lecture}
              onBack={onBack}
              panel={
                roomForNotes
                  ? null
                  : { open: notesOpen, toggle: () => setNotesOpen(!notesOpen) }
              }
            />
          )}

          <div
            className={cn(
              'overflow-hidden bg-[var(--picture-ground)]',
              lecture ? 'relative min-h-0 flex-1' : 'absolute inset-0',
            )}
          >
        {/* The glow is the picture's own light, so it goes when the picture does. */}
        <AmbientGlow enabled={ambient && !musicMode.enabled} />

        {musicMode.enabled && (
          <MusicStage title={title} song={song} forced={musicMode.forced} path={path} />
        )}

        {/* Engine-owned rendering surface. */}
        <PlayerContextMenu
          features={features}
          ambient={{ enabled: ambient, toggle: toggleAmbient }}
          isFullscreen={isFullscreen}
          onToggleFullscreen={toggleFullscreen}
          onToast={showToast}
          onOpenShortcuts={() => setShortcutsOpen(true)}
        >
          <div
            ref={mountRef}
            className={cn(
              'absolute inset-0 flex items-center justify-center',
              isZoomed && 'cursor-grab',
              // `invisible`, not `opacity-0`: a hidden element is not painted
              // at all, whereas a transparent one is still composited every
              // frame, which is the cost music mode exists to stop paying.
              musicMode.enabled && 'invisible',
            )}
            onClick={handleSurfaceClick}
            onDoubleClick={handleSurfaceDoubleClick}
            onPointerDown={handlePanStart}
            onPointerMove={handlePanMove}
            onPointerUp={handlePanEnd}
            onPointerCancel={handlePanEnd}
          />
        </PlayerContextMenu>

        {/* Over the picture, under the chrome. Placed outside the mount so a
            backend swapping its own element out cannot take the text with it. */}
        <SubtitleOverlay
          cues={features.subtitles.cues}
          pictures={features.subtitles.pictures}
          script={features.subtitles.script}
          style={features.subtitles.style}
          visible={features.subtitles.enabled && !musicMode.enabled}
          lifted={!lecture && chromeVisible}
          aside={tracksOpen}
          engine={engine}
          offset={features.subtitles.offset}
        />

        {loading && !error && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <Icon name="loading" size={40} className="animate-spin text-white/70" />
          </div>
        )}

        {error && (
          <div className="absolute inset-0 z-[19] flex items-center justify-center bg-black/85 p-6">
            <div className="max-w-md rounded-[var(--radius-panel)] border border-line bg-surface-1 p-6 text-center shadow-[var(--shadow-panel)]">
              <Icon name="alert" size={32} className="mx-auto mb-3 text-warning" />
              <h2 className="text-base font-semibold text-fg">Can&apos;t play this file</h2>
              <p className="mt-2 text-sm leading-relaxed text-fg-muted">{error}</p>
              <Button variant="secondary" className="mt-5" onClick={onBack}>
                Go back
              </Button>
            </div>
          </div>
        )}

        {tracksOpen && !music && (
          <TracksPanel
            features={features}
            onClose={() => setTracksOpen(false)}
            className={cn(
              'absolute',
              lecture
                ? 'right-3 bottom-3 max-h-[calc(100%-24px)]'
                : 'right-5 bottom-[calc(var(--control-height)+18px)] max-h-[calc(100%-var(--control-height)-74px)]',
            )}
          />
        )}

        {!music && !mini && resume && shown && !tracksOpen && (
          <ResumeNotice
            resume={resume}
            className={cn('absolute', lecture ? 'bottom-4 left-4' : 'bottom-28 left-6')}
          />
        )}

        <GestureFeedback ref={feedbackRef} />
          </div>

          {mini && !music ? (
            <MiniFilm shown={shown && !error} />
          ) : lecture ? (
            <LectureControls path={path!} section={section} {...controls} />
          ) : (
            !music && (
              <>
                <FilmHead
                  title={source.kind === 'url' ? title : titleOf(title)}
                  facts={pictureFacts(tracks, probe, facts.bits, selectedAudioId)}
                  shown={shown}
                  fullscreen={isFullscreen}
                  onBack={onBack}
                />
                <FilmControls
                  chapters={facts.chapters}
                  shown={shown && !error}
                  fullscreen={isFullscreen}
                  {...controls}
                />
              </>
            )
          )}
        </div>

        {lecture && (roomForNotes || notesOpen) && (
          <LecturePanel
            lesson={lecture}
            fileKey={key}
            bookmarks={features.bookmarks}
            docked={roomForNotes}
          />
        )}

        {!music && shortcutsOpen && <ShortcutsSheet onClose={() => setShortcutsOpen(false)} />}
        <Toaster toasts={toasts} />
      </div>
      </PortalContainerProvider>
    </TooltipProvider>
  );
}

/** Where the file was left, and the way back there. */
function ResumeNotice({ resume, className }: { resume: ResumeInfo; className: string }) {
  return (
    <div
      data-player-chrome
      className={cn(
        'z-30 flex items-center gap-3 rounded-[10px] border border-line bg-surface-1 py-2 pr-2 pl-4 text-[13px] shadow-[var(--cd-lift-3)] animate-in fade-in-0 slide-in-from-bottom-2',
        className,
      )}
    >
      {/* A film says what it did and offers to undo it. A song started at the
          beginning, as a song should, and offers to go there instead. */}
      <span className="text-fg-muted">
        {resume.taken ? 'Resumed from' : 'You stopped at'}{' '}
        <span className="text-fg tabular-nums">{formatTime(resume.from)}</span>
      </span>
      <Button variant="secondary" size="sm" onClick={resume.taken ? resume.startOver : resume.resume}>
        {resume.taken ? 'Start over' : 'Go there'}
      </Button>
      {/* The offer waits, so it needs a way out. The explanation leaves by itself. */}
      {!resume.taken && (
        <button
          type="button"
          onClick={resume.startOver}
          aria-label="Dismiss"
          className="flex size-7 items-center justify-center rounded-[6px] text-fg-subtle transition-colors hover:bg-hover hover:text-fg"
        >
          <Icon name="close" size={13} />
        </button>
      )}
    </div>
  );
}
