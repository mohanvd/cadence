import * as React from 'react';
import { Hit } from '@/components/ui/hit';
import { Icon } from '@/components/ui/icons';
import type { MediaTrack } from '@/engine/types';
import type { PlayerFeatures } from '@/features/usePlayerFeatures';
import type { SubtitleStyle } from '@/hooks';
import { SUBTITLE_OPTIONS } from '@/hooks/useSubtitles';
import { soundFacts } from '@/lib/facts';
import { describeTrack } from '@/lib/format';
import { nameOf as nameOfFile } from '@/lib/identity';
import { cn } from '@/lib/utils';
import { usePlayerActions, useTrackState } from '@/store/playerStore';

type Subtitles = PlayerFeatures['subtitles'];

/** What the page is showing: the tracks, how subtitles look, or one choice about that. */
type Page = 'tracks' | 'look' | keyof SubtitleStyle;

const LOOKS: Record<keyof SubtitleStyle, string> = {
  family: 'Font',
  size: 'Size',
  color: 'Text colour',
  opacity: 'Text opacity',
  backgroundColor: 'Backdrop colour',
  backgroundOpacity: 'Backdrop opacity',
  edge: 'Edge',
};

const nameOf = (key: keyof SubtitleStyle, value: string | number): string =>
  SUBTITLE_OPTIONS[key].find((option) => option.value === value)?.label ?? String(value);

/**
 * Subtitles and sound, in one panel over the picture.
 *
 * It stays until it is closed: finding the right track means trying one,
 * listening, and trying another.
 */
export function TracksPanel({
  features,
  onClose,
  className,
}: {
  features: PlayerFeatures;
  onClose: () => void;
  className?: string;
}) {
  const [page, setPage] = React.useState<Page>('tracks');
  const ref = React.useRef<HTMLElement>(null);

  // The row that was pressed is gone, and focus with it.
  React.useEffect(() => {
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus({ preventScroll: true });
  }, [page]);

  return (
    <aside
      ref={ref}
      tabIndex={-1}
      aria-label="Subtitles and audio"
      data-scrollable
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        if (page === 'tracks') onClose();
        else setPage(page === 'look' ? 'tracks' : 'look');
      }}
      className={cn(
        'z-30 w-[332px] max-w-[calc(100%-24px)] overflow-y-auto rounded-[10px] bg-[var(--cd-veil)] p-4 text-white shadow-[var(--cd-lift-4)] outline-none scroll-slim backdrop-blur-[28px]',
        className,
      )}
    >
      {page === 'tracks' ? (
        <Tracks features={features} onLook={() => setPage('look')} />
      ) : page === 'look' ? (
        <Look subtitles={features.subtitles} onBack={() => setPage('tracks')} onOpen={setPage} />
      ) : (
        <>
          <Heading onBack={() => setPage('look')}>{LOOKS[page]}</Heading>
          {SUBTITLE_OPTIONS[page].map(({ value, label }) => (
            <Row
              key={value}
              chosen={features.subtitles.style[page] === value}
              onClick={() => {
                features.subtitles.changeStyle(page, value as never);
                setPage('look');
              }}
            >
              {label}
            </Row>
          ))}
        </>
      )}
    </aside>
  );
}

function Heading({ children, onBack, className }: { children: string; onBack?: () => void; className?: string }) {
  return (
    <h2 className={cn('mb-1.5 ml-2 flex h-[18px] items-center font-semibold', className)}>
      {onBack && (
        <Hit label="Back" icon="back" size={16} onClick={onBack} className="mr-1 -ml-2 size-7 text-white hover:bg-white/10 hover:text-white" />
      )}
      {children}
    </h2>
  );
}

function Row({
  chosen,
  aside,
  className,
  children,
  ...props
}: {
  /** Left out for a row that does something and is not one of a set. */
  chosen?: boolean;
  aside?: React.ReactNode;
} & React.ComponentPropsWithoutRef<'button'>) {
  return (
    <button
      type="button"
      aria-pressed={chosen}
      className={cn(
        'flex h-9 w-full items-center gap-2.5 rounded-[6px] px-2 text-left transition-colors duration-[120ms] disabled:opacity-50',
        chosen ? 'bg-white/10' : 'enabled:hover:bg-white/[.06]',
        className,
      )}
      {...props}
    >
      <span aria-hidden className={cn('w-1 shrink-0 rounded-[2px] bg-accent', chosen ? 'h-4' : 'h-0')} />
      <bdi className={cn('min-w-0 truncate', chosen === undefined ? 'text-white/85' : 'font-semibold')}>
        {children}
      </bdi>
      {aside && <span className="ml-auto shrink-0 text-[12px] text-white/75">{aside}</span>}
    </button>
  );
}

/** What a subtitle track is, beyond its name. Two in one language are often told apart by this. */
function kindOf(track: MediaTrack): string {
  if (!track.playable) return 'cannot be read';
  if (track.forced) return 'signs only';
  if (track.hearingImpaired) return 'with sounds';
  return 'in the file';
}

function Tracks({ features, onLook }: { features: PlayerFeatures; onLook: () => void }) {
  const { subtitles, loadSubtitleFile, selectSubtitleTrack, subtitlesBeside, selectSubtitleBeside } = features;
  const { tracks, selectedAudioId } = useTrackState();
  const { selectAudioTrack } = usePlayerActions();
  const input = React.useRef<HTMLInputElement>(null);
  const showing = subtitles.enabled && subtitles.hasSubtitles;
  const sounds = tracks.filter((track) => track.type === 'audio');

  /* One that is already loaded is turned back on, not read out of the film
     again, which takes seconds. */
  const choose = (id: string, load: () => void) => {
    if (subtitles.sourceId !== id) load();
    else if (!subtitles.enabled) subtitles.toggle();
  };

  return (
    <>
      <Heading>Subtitles</Heading>
      <Row chosen={!showing} onClick={() => subtitles.enabled && subtitles.toggle()}>
        Off
      </Row>
      {tracks
        .filter((track) => track.type === 'subtitle')
        .map((track) => (
          <Row
            key={track.id}
            chosen={showing && subtitles.sourceId === track.id}
            disabled={!track.playable || subtitles.loading}
            onClick={() => choose(track.id, () => void selectSubtitleTrack(track))}
            aside={
              subtitles.pendingId === track.id ? (
                <Icon name="loading" size={14} className="animate-spin" />
              ) : (
                kindOf(track)
              )
            }
          >
            {describeTrack(track)}
          </Row>
        ))}
      {subtitlesBeside.map((file) => (
        <Row
          key={file.path}
          title={nameOfFile(file.path)}
          chosen={showing && subtitles.sourceId === file.path}
          disabled={subtitles.loading}
          onClick={() => choose(file.path, () => void selectSubtitleBeside(file))}
          aside={
            subtitles.pendingId === file.path ? (
              <Icon name="loading" size={14} className="animate-spin" />
            ) : (
              file.kind
            )
          }
        >
          {file.name}
        </Row>
      ))}
      {subtitles.sourceId === 'file' && (
        <Row chosen={showing} onClick={() => choose('file', () => {})} aside="from a file">
          {subtitles.label}
        </Row>
      )}
      <Row onClick={() => input.current?.click()}>Load a file</Row>
      <input
        ref={input}
        type="file"
        accept=".srt,.vtt,.ass,.ssa"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void loadSubtitleFile(file);
          // Or picking the same file twice would do nothing the second time.
          event.target.value = '';
        }}
      />
      {showing && (
        <>
          {/* A disc's pictures and a script say themselves how they look. */}
          {!subtitles.pictures && !subtitles.script && (
            <Row onClick={onLook} aside={<Icon name="submenu" size={14} />}>
              How they look
            </Row>
          )}
          <Timing subtitles={subtitles} />
        </>
      )}

      {sounds.length > 0 && <Heading className="mt-3">Audio</Heading>}
      {sounds.map((track) => (
        <Row
          key={track.id}
          chosen={track.id === selectedAudioId}
          disabled={!track.playable}
          onClick={() => selectAudioTrack(track.id)}
          aside={soundFacts(track)}
        >
          {track.label || track.language ? describeTrack(track) : 'Sound'}
        </Row>
      ))}
    </>
  );
}

const STEP = 0.05;
const HELD_MS = 400;
const REPEAT_MS = 60;

/** Moves the lines earlier or later. Hold a button to keep going. */
function Timing({ subtitles }: { subtitles: Subtitles }) {
  const { offset, changeOffset } = subtitles;
  const timer = React.useRef<number | undefined>(undefined);
  const stop = () => window.clearTimeout(timer.current);
  React.useEffect(() => stop, []);

  const button = (by: number) => ({
    onClick: () => changeOffset(by),
    onPointerDown: () => {
      const again = () => {
        changeOffset(by);
        timer.current = window.setTimeout(again, REPEAT_MS);
      };
      timer.current = window.setTimeout(again, HELD_MS);
    },
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    className: 'text-white hover:bg-white/10 hover:text-white',
  });

  const ms = Math.round(offset * 1000);
  return (
    <div className="flex items-center pt-1 pl-[22px]">
      <span className="text-white/85">Timing</span>
      <span className="ml-auto flex items-center">
        <Hit label="50 ms earlier" icon="quieter" {...button(-STEP)} />
        <button
          type="button"
          disabled={ms === 0}
          onClick={() => changeOffset(-offset)}
          aria-label={`${ms} ms. Press for the file's own timing`}
          className="h-9 w-[74px] rounded-[4px] text-center tabular-nums"
        >
          {ms > 0 && '+'}
          {ms < 0 && '−'}
          {Math.abs(ms).toLocaleString('en')} ms
        </button>
        <Hit label="50 ms later" icon="louder" {...button(STEP)} />
      </span>
    </div>
  );
}

function Look({
  subtitles,
  onBack,
  onOpen,
}: {
  subtitles: Subtitles;
  onBack: () => void;
  onOpen: (key: keyof SubtitleStyle) => void;
}) {
  return (
    <>
      <Heading onBack={onBack}>How they look</Heading>
      {(Object.keys(LOOKS) as (keyof SubtitleStyle)[]).map((key) => (
        <Row key={key} onClick={() => onOpen(key)} aside={nameOf(key, subtitles.style[key])}>
          {LOOKS[key]}
        </Row>
      ))}
      <Row disabled={subtitles.isStyleDefault} onClick={subtitles.resetStyle}>
        Put it all back
      </Row>
    </>
  );
}
