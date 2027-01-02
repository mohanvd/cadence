import * as React from 'react';
import { VolumeBars } from '@/components/frame/VolumeBars';
import { WindowButtons } from '@/components/frame/WindowButtons';
import { HiddenRange } from '@/components/ui/hidden-range';
import { Hit } from '@/components/ui/hit';
import { MenuGroup } from '@/components/ui/popover';
import { useWidth } from '@/components/ui/scroller';
import { Waveform } from '@/components/ui/waveform';
import type { Section } from '@/features/playback/useSection';
import { toggleMini } from '@/features/mini';
import { useLevels } from '@/features/useLevels';
import type { Lesson } from '@/features/useLesson';
import { useScrub } from '@/features/useScrub';
import { apart, formatLength, formatSpeed } from '@/lib/format';
import { lessonTitle } from '@/lib/kinds';
import { cn } from '@/lib/utils';
import { useCurrentTime, useDuration, usePlaybackRate, usePlayerActions } from '@/store/playerStore';
import { Neighbours, PlayPause, Skips, useControlHeight, useHint } from './Buttons';
import { SettingsMenu, type SettingsMenuProps } from './SettingsMenu';
import { isSpeed, LECTURE_SPEEDS, SpeedMenu } from './SpeedMenu';
import { TimeReadout } from './TimeReadout';

export function LectureHead({
  lesson: { course, at },
  onBack,
  panel,
}: {
  lesson: Lesson;
  onBack: () => void;
  /** The way to the notes, in a window with no room to keep them open. */
  panel: { open: boolean; toggle: () => void } | null;
}) {
  return (
    <header data-tauri-drag-region className="flex h-12 shrink-0 items-center bg-base pl-3">
      <Hit label="Back" icon="back" onClick={onBack} />
      <div data-tauri-drag-region className="flex min-w-0 flex-1 items-baseline gap-2.5 pr-3 pl-1.5">
        <h1 className="pointer-events-none min-w-0 truncate text-[14px] font-semibold text-fg">
          <bdi>{lessonTitle(course.videos[at]!.file)}</bdi>
        </h1>
        <span className="pointer-events-none truncate text-fg-muted tabular-nums">
          {apart(course.name)}, lesson {at + 1} of {course.videos.length}
        </span>
      </div>
      {panel && (
        <>
          <Hit
            label="Notes and lessons"
            icon="bookmark"
            pressed={panel.open}
            aria-expanded={panel.open}
            onClick={panel.toggle}
            className="mr-1"
          />
          <WindowButtons />
        </>
      )}
    </header>
  );
}

const BARS = 150;
const PITCH = 5;

/** The shape of the voice: where somebody spoke, and where they stopped. */
function Voice({ path, section }: { path: string; section: Section }) {
  const { duration, known, done, range } = useScrub();
  const levels = useLevels(path);
  const [ref, width] = useWidth<HTMLDivElement>();
  const share = (time: number) => `${(time / duration) * 100}%`;
  const { from, to } = section;
  return (
    <div ref={ref} className="relative flex h-[34px] items-center">
      {levels.length > 0 ? (
        <Waveform
          levels={levels}
          count={Math.min(BARS, Math.floor(width / PITCH))}
          done={done}
          height={28}
          played="bg-accent"
          spread
        />
      ) : (
        <span className="h-1 w-full overflow-hidden rounded-[2px] bg-[var(--cd-text-disabled)]">
          <span className="block h-full bg-accent" style={{ width: `${done * 100}%` }} />
        </span>
      )}
      {known && from !== null && (
        <span
          aria-hidden
          className="pointer-events-none absolute -bottom-1 h-[3px] min-w-[3px] rounded-[2px] bg-fg"
          style={{ left: share(from), ...(to !== null && { width: share(to - from) }) }}
        />
      )}
      {known && (
        <span
          aria-hidden
          className="pointer-events-none absolute -top-[3px] h-10 w-[3px] -translate-x-1/2 rounded-[2px] bg-fg"
          style={{ left: `${done * 100}%` }}
        />
      )}
      <HiddenRange {...range} />
    </div>
  );
}

/** How long is left at this speed, which is the number a student plans by. */
function Left() {
  const now = useCurrentTime();
  const duration = useDuration();
  const rate = usePlaybackRate();
  const left = duration > now ? formatLength((duration - now) / rate) : '';
  return (
    <span className="w-[92px] shrink-0 text-right text-fg-muted tabular-nums">{left && `${left} left`}</span>
  );
}

function Speeds() {
  const rate = usePlaybackRate();
  const { setRate } = usePlayerActions();
  return (
    <div role="group" aria-label="Speed" className="flex rounded-[6px] bg-surface-2 p-0.5">
      {LECTURE_SPEEDS.map((speed) => {
        const on = isSpeed(rate, speed);
        return (
          <button
            key={speed}
            type="button"
            aria-pressed={on}
            onClick={() => setRate(speed)}
            className={cn(
              'h-8 min-w-[50px] rounded-[5px] font-semibold tabular-nums transition-colors duration-[120ms]',
              on ? 'bg-accent text-accent-fg' : 'text-fg-soft hover:text-fg',
            )}
          >
            {formatSpeed(speed)}
          </button>
        );
      })}
      <SpeedMenu besideBar className="h-8 min-w-8 rounded-[5px] px-1.5 text-fg-soft hover:text-fg" />
    </div>
  );
}

/** Below this the five speeds and the time left give way to one button. */
const ROOMY = 900;

export function LectureControls({
  path,
  section,
  tracksOpen,
  onTracks,
  onFullscreen,
  ...menu
}: {
  path: string;
  section: Section & { mark: () => void };
  tracksOpen: boolean;
  onTracks: () => void;
  onFullscreen: () => void;
} & Omit<SettingsMenuProps, 'className' | 'lecture'>) {
  const footer = React.useRef<HTMLElement>(null);
  useControlHeight(footer);
  const [row, width] = useWidth<HTMLDivElement>();
  const roomy = width >= ROOMY;
  const hint = useHint();
  const marking =
    section.from === null
      ? 'Loop a section, from here'
      : section.to === null
        ? 'End the section here'
        : 'Stop looping the section';

  return (
    <footer
      ref={footer}
      data-player-chrome
      className="shrink-0 bg-base px-5 pt-3 pb-4"
      style={{ zoom: 'var(--control-scale)' }}
    >
      <Voice path={path} section={section} />
      <div ref={row} className="mt-2.5 flex items-center gap-1">
        <PlayPause
          size={18}
          className="mr-1.5 size-10 rounded-full bg-accent text-accent-fg hover:bg-accent-hover"
        />
        {roomy && <Neighbours />}
        <Skips />
        <Hit label={marking} icon="repeat" pressed={section.from !== null} onClick={section.mark} />
        <TimeReadout className="ml-2 text-fg" faint="text-fg-muted" />
        <span className="flex-1" />
        <VolumeBars className="mx-2 max-[720px]:hidden" />
        <MenuGroup>
          {roomy ? (
            <Speeds />
          ) : (
            <SpeedMenu className="h-9 rounded-[6px] px-2 text-fg-soft hover:bg-hover hover:text-fg" />
          )}
          <Hit
            label="Subtitles and audio"
            icon="captions"
            pressed={tracksOpen}
            aria-expanded={tracksOpen}
            data-tracks-button
            onClick={onTracks}
          />
          <SettingsMenu {...menu} lecture className="size-9" />
        </MenuGroup>
        <Hit label="Mini player" icon="miniPlayer" shortcut="Ctrl M" onClick={() => void toggleMini()} className="max-[720px]:hidden" />
        <Hit label="Full screen" icon="fullscreen" onClick={onFullscreen} {...hint('fullscreen')} />
        {roomy && <Left />}
      </div>
    </footer>
  );
}
