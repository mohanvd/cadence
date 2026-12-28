import * as React from 'react';
import { VolumeBars } from '@/components/frame/VolumeBars';
import { WindowButtons } from '@/components/frame/WindowButtons';
import { Hit } from '@/components/ui/hit';
import { MenuGroup } from '@/components/ui/popover';
import { toggleMini } from '@/features/mini';
import { partAt, partsOf, type Chapter } from '@/lib/chapters';
import { cn } from '@/lib/utils';
import { useDuration, usePlayerStore } from '@/store/playerStore';
import { Neighbours, ON_PICTURE, PlayPause, Skips, useControlHeight, useHint } from './Buttons';
import { SettingsMenu, type SettingsMenuProps } from './SettingsMenu';
import { SpeedMenu } from './SpeedMenu';
import { Timeline } from './Timeline';
import { TimeReadout } from './TimeReadout';

const FADES = 'transition-opacity duration-200 ease-[var(--ease-out-quint)]';
const AWAY = 'pointer-events-none opacity-0';
const BUTTON = cn('size-10', ON_PICTURE);

/** What is playing and how, over the top of the picture. */
export function FilmHead({
  title,
  facts,
  shown,
  fullscreen,
  onBack,
}: {
  title: string;
  facts: string;
  shown: boolean;
  fullscreen: boolean;
  onBack: () => void;
}) {
  return (
    <header
      data-player-chrome
      data-tauri-drag-region
      className={cn('scrim-top absolute inset-x-0 top-0 z-20 flex h-[110px] items-start pl-3', FADES, !shown && AWAY)}
    >
      <Hit label="Back" icon="back" onClick={onBack} className={cn('mt-2', ON_PICTURE)} />
      <div data-tauri-drag-region className="min-w-0 flex-1 pt-[13px] pr-4 pl-1.5 text-white">
        <h1 className="pointer-events-none truncate text-[15px] leading-[1.4] font-semibold">
          <bdi>{title}</bdi>
        </h1>
        {facts && (
          <p className="pointer-events-none truncate text-[12px] text-white/85 tabular-nums">{facts}</p>
        )}
      </div>
      {!fullscreen && <WindowButtons />}
    </header>
  );
}

/** Which chapter is on. Its own component, so that only this follows the clock. */
function ChapterName({ parts }: { parts: readonly Chapter[] }) {
  const title = usePlayerStore((state) => parts[partAt(parts, state.currentTime)]?.title ?? '');
  if (!title) return null;
  return <bdi className="ml-4 hidden min-w-0 truncate text-white/85 min-[900px]:block">{title}</bdi>;
}

export function FilmControls({
  chapters,
  shown,
  fullscreen,
  onFullscreen,
  tracksOpen,
  onTracks,
  ...menu
}: {
  chapters: readonly Chapter[];
  shown: boolean;
  fullscreen: boolean;
  onFullscreen: () => void;
  tracksOpen: boolean;
  onTracks: () => void;
} & Omit<SettingsMenuProps, 'className' | 'lecture'>) {
  const ref = React.useRef<HTMLElement>(null);
  useControlHeight(ref);
  const duration = useDuration();
  const parts = React.useMemo(() => partsOf(chapters, duration), [chapters, duration]);
  const { bookmarks } = menu.features.bookmarks;
  // Two in the same second would be one dot, and one key.
  const marks = React.useMemo(
    () => [...new Set(bookmarks.map(({ time }) => Math.round(time)))],
    [bookmarks],
  );
  const hint = useHint();

  return (
    <>
      <div aria-hidden className={cn('scrim-bottom pointer-events-none absolute inset-x-0 bottom-0 h-[210px]', FADES, !shown && AWAY)} />
      <footer
        ref={ref}
        data-player-chrome
        className={cn('absolute inset-x-0 bottom-0 z-20 pr-5 pb-4 pl-6 text-white', FADES, !shown && AWAY)}
        // `zoom` and not a transform, which would blur the text it enlarged.
        style={{ zoom: 'var(--control-scale)' }}
      >
        <Timeline parts={parts} marks={marks} />
        <div className="mt-1.5 flex items-center gap-1">
          <PlayPause size={24} className={cn('-ml-2.5 size-11 rounded-[6px]', ON_PICTURE)} />
          <Neighbours className={BUTTON} />
          <Skips className={BUTTON} />
          <VolumeBars overPicture className="mx-2" />
          <TimeReadout className="ml-1.5 text-white" faint="text-white/80" />
          <ChapterName parts={parts} />
          <span className="flex-1" />
          <MenuGroup>
            <SpeedMenu className="h-10 rounded-[6px] px-3 hover:bg-white/10" />
            <Hit
              label="Subtitles and audio"
              icon="captions"
              aria-expanded={tracksOpen}
              data-tracks-button
              onClick={onTracks}
              className={cn('size-10', tracksOpen ? 'bg-accent text-accent-fg hover:bg-accent hover:text-accent-fg' : ON_PICTURE)}
            />
            <SettingsMenu {...menu} className={BUTTON} />
            <Hit label="Mini player" icon="miniPlayer" shortcut="Ctrl M" onClick={() => void toggleMini()} className={BUTTON} />
            <Hit
              label={fullscreen ? 'Leave full screen' : 'Full screen'}
              icon={fullscreen ? 'exitFullscreen' : 'fullscreen'}
              onClick={onFullscreen}
              className={BUTTON}
              {...hint('fullscreen')}
            />
          </MenuGroup>
        </div>
      </footer>
    </>
  );
}
