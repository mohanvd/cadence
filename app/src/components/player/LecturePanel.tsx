import * as React from 'react';
import { WindowButtons } from '@/components/frame/WindowButtons';
import { Hit } from '@/components/ui/hit';
import { Icon } from '@/components/ui/icons';
import type { Lesson } from '@/features/useLesson';
import type { BookmarkRecord, BookmarksApi } from '@/hooks';
import { formatLength, formatTime } from '@/lib/format';
import { progressOf } from '@/lib/history';
import { pathKey } from '@/lib/identity';
import { lessonTitle } from '@/lib/kinds';
import { cn } from '@/lib/utils';
import { useHistoryStore } from '@/store/historyStore';
import { useCurrentTime, useDuration, usePlayerActions, usePlayerStore } from '@/store/playerStore';
import { useSession } from '@/store/sessionStore';

const TABS = ['Notes', 'Lessons'] as const;
type Tab = (typeof TABS)[number];

/** The notes on a lecture, and the rest of its course. */
export function LecturePanel({
  lesson,
  fileKey,
  bookmarks,
  docked,
}: {
  lesson: Lesson;
  fileKey: string;
  bookmarks: BookmarksApi;
  /** Beside the picture, where it carries the window's buttons, and not over it. */
  docked: boolean;
}) {
  const [tab, setTab] = React.useState<Tab>('Notes');
  const id = React.useId();
  const list = React.useRef<HTMLDivElement>(null);

  return (
    <aside
      aria-label="Notes and lessons"
      data-scrollable
      className={cn(
        'flex flex-col bg-surface-1',
        docked
          ? 'min-w-[340px] flex-[1_1_340px]'
          : 'absolute top-12 right-0 bottom-[var(--control-height)] z-30 w-[340px] max-w-full rounded-l-[10px] shadow-[var(--cd-lift-4)]',
      )}
    >
      <div data-tauri-drag-region className="flex shrink-0 items-start">
        <div
          ref={list}
          role="tablist"
          aria-label="Notes and lessons"
          data-tauri-drag-region
          className="flex flex-1 gap-1 pt-2 pl-3"
          onKeyDown={(event) => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            const other = TABS.indexOf(tab) === 0 ? 1 : 0;
            setTab(TABS[other]!);
            list.current?.querySelectorAll('button')[other]?.focus();
          }}
        >
          {TABS.map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              id={`${id}${name}`}
              aria-selected={name === tab}
              aria-controls={`${id}panel`}
              tabIndex={name === tab ? 0 : -1}
              onClick={() => setTab(name)}
              className={cn(
                'h-8 rounded-[6px] px-3 font-semibold transition-colors duration-[120ms]',
                name === tab ? 'bg-selected text-fg' : 'text-fg-muted hover:text-fg',
              )}
            >
              {name}
            </button>
          ))}
        </div>
        {docked && <WindowButtons />}
      </div>
      <div
        role="tabpanel"
        id={`${id}panel`}
        aria-labelledby={`${id}${tab}`}
        className="min-h-0 flex-1 overflow-y-auto p-3 scroll-slim"
      >
        {/* Notes stay where they are behind the other tab, with whatever is half written. */}
        <div hidden={tab !== 'Notes'}>
          {bookmarks.bookmarks.map((note) => (
            <Note key={note.id} note={note} bookmarks={bookmarks} />
          ))}
          <NewNote key={fileKey} add={bookmarks.add} />
        </div>
        {tab === 'Lessons' && <Lessons lesson={lesson} />}
      </div>
    </aside>
  );
}

const TEXT = 'w-full resize-none bg-transparent text-[14px] leading-[1.55] text-fg outline-none placeholder:text-fg-subtle';

/** Enter keeps what was written. Shift and Enter starts a new line. */
function onEnter(keep: () => void) {
  return (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      event.currentTarget.blur();
    }
    // Enter also ends a word in an input method, and that one is not ours.
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    keep();
  };
}

function Note({ note, bookmarks }: { note: BookmarkRecord; bookmarks: BookmarksApi }) {
  const { seek } = usePlayerActions();
  const duration = useDuration();
  const [draft, setDraft] = React.useState<string | null>(null);
  const time = formatTime(note.time, duration);

  const keep = () => {
    if (draft === null) return;
    setDraft(null);
    if (draft.trim() !== note.note) void bookmarks.updateNote(note.id, draft.trim());
  };

  if (draft !== null) {
    return (
      <div className="flex gap-3.5 rounded-[6px] bg-hover px-2 py-2.5">
        <span className="w-10 shrink-0 pt-px text-fg-muted tabular-nums">{time}</span>
        <textarea
          autoFocus
          dir="auto"
          rows={3}
          aria-label={`Note at ${time}`}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={keep}
          onKeyDown={onEnter(keep)}
          className={TEXT}
        />
      </div>
    );
  }
  return (
    <div className="group relative rounded-[6px] transition-colors duration-[120ms] focus-within:bg-hover hover:bg-hover">
      <button
        type="button"
        onClick={() => seek(note.time)}
        className="flex w-full gap-3.5 rounded-[6px] px-2 py-2.5 text-left"
      >
        <span className="min-w-10 shrink-0 pt-px text-fg-muted tabular-nums">{time}</span>
        <span
          dir="auto"
          className={cn(
            'min-w-0 flex-1 text-start text-[14px] leading-[1.55] break-words whitespace-pre-wrap',
            note.note ? 'text-fg' : 'text-fg-subtle',
          )}
        >
          {note.note || 'No text'}
        </span>
      </button>
      <span className="absolute top-1 right-1 flex rounded-[6px] bg-hover opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
        <Hit label="Edit" icon="edit" size={16} onClick={() => setDraft(note.note)} className="size-8" />
        <Hit
          label="Remove"
          icon="remove"
          size={16}
          onClick={() => void bookmarks.remove(note.id)}
          className="size-8 hover:text-danger"
        />
      </span>
    </div>
  );
}

/**
 * A new note belongs to the moment its first letter was typed, which is the one
 * it is about. The lecture has moved on by the time it is finished.
 */
function NewNote({ add }: { add: BookmarksApi['add'] }) {
  const id = React.useId();
  const now = useCurrentTime();
  const duration = useDuration();
  const [text, setText] = React.useState('');
  const [began, setBegan] = React.useState<number | null>(null);

  const keep = () => {
    if (!text.trim() || began === null) return;
    void add(began, text.trim());
    setText('');
    setBegan(null);
  };

  // Going to another lesson must not lose what was half written.
  const leaving = React.useRef(keep);
  leaving.current = keep;
  React.useEffect(() => () => leaving.current(), []);

  return (
    <div className="mt-2 rounded-[8px] bg-hover p-3 focus-within:outline-2 focus-within:outline-accent">
      <div className="mb-1.5 flex h-5 items-center justify-between text-[12px] text-fg-muted">
        <label htmlFor={id} className="tabular-nums">
          New note at {formatTime(began ?? now, duration)}
        </label>
        {text.trim() && (
          <button type="button" onClick={keep} className="rounded-[4px] px-1.5 font-semibold text-fg">
            Add
          </button>
        )}
      </div>
      <textarea
        id={id}
        dir="auto"
        rows={3}
        placeholder="Playback keeps going while you type"
        value={text}
        onChange={(event) => {
          const { value } = event.target;
          setText(value);
          if (!value) setBegan(null);
          else if (began === null) setBegan(usePlayerStore.getState().currentTime);
        }}
        onKeyDown={onEnter(keep)}
        className={TEXT}
      />
    </div>
  );
}

function Lessons({ lesson: { course, at } }: { lesson: Lesson }) {
  const entries = useHistoryStore((state) => state.entries);
  const known = React.useMemo(() => new Map(entries.map((entry) => [entry.key, entry])), [entries]);
  const current = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    // In braces: newer webviews return a promise here, which React would take for a clean-up.
    current.current?.scrollIntoView({ block: 'nearest' });
  }, [at]);

  return (
    <ol>
      {course.videos.map((video, index) => {
        const entry = known.get(pathKey(video.path));
        const progress = progressOf(entry);
        const on = index === at;
        const seen = !on && entry?.finished && progress === 0;
        return (
          <li key={video.path}>
            <button
              ref={on ? current : null}
              type="button"
              aria-current={on || undefined}
              onClick={() => !on && useSession.getState().openPath(video.path)}
              className={cn(
                'flex w-full items-baseline gap-3.5 rounded-[6px] px-2 py-2.5 text-left transition-colors duration-[120ms]',
                on ? 'bg-selected' : 'hover:bg-hover',
              )}
            >
              <span className="w-6 shrink-0 text-right text-fg-subtle tabular-nums">{index + 1}</span>
              <bdi className={cn('min-w-0 flex-1 text-[14px]', on && 'font-semibold', seen ? 'text-fg-muted' : 'text-fg')}>
                {lessonTitle(video.file)}
              </bdi>
              <span className="flex shrink-0 items-center gap-1.5 text-[12px] text-fg-muted tabular-nums">
                {on
                  ? 'Playing'
                  : progress > 0
                    ? `${formatLength(video.duration - entry!.position)} left`
                    : formatLength(video.duration)}
                {seen && <Icon name="check" size={14} aria-label="Watched" />}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
