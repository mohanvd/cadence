import * as React from 'react';
import { showDialog } from '@/components/library/dialogs';
import { Hit } from '@/components/ui/hit';
import { Icon, type IconName } from '@/components/ui/icons';
import { MenuSlider } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import {
  ActionButton,
  ConfirmButton,
  SettingRow,
  SettingsGroup,
  Segmented,
  onRadioKeys,
  Switch,
  type Choice,
} from '@/components/settings/controls';
import { AboutPanel, DiscordStatusLine } from '@/components/player/SettingsMenu';
import {
  CHOICES,
  DEFAULTS,
  useSettings,
  type Settings as SettingsValues,
} from '@/store/settingsStore';
import {
  ACCENTS,
  DENSITIES,
  THEMES,
  accentSwatch,
  useAppearanceStore,
  type DensityId,
} from '@/store/appearanceStore';
import { useDiscordStore } from '@/store/discordStore';
import { useLibraryStore } from '@/store/libraryStore';
import { useViewStore } from '@/store/viewStore';
import { EQ_BANDS } from '@/engine/audioChain';
import { EQ_PRESETS } from '@/hooks/useEqualizer';
import { FILTER_PRESETS } from '@/hooks/useVideoFilters';
import { SUBTITLE_OPTIONS, type SubtitleStyle } from '@/lib/subtitleStyle';
import {
  BINDINGS,
  FIXED_KEYS,
  chordLabel,
  chordOf,
  chordsOf,
  defaultChords,
  isReservedChord,
  labelOf,
  type Binding,
} from '@/features/keyboard/useKeyboardShortcuts';
import { isDesktop } from '@/desktop';
import { addFolder } from '@/features/pick';
import { count } from '@/lib/format';
import { fold } from '@/lib/search';
import { notify, reasonOf } from '@/store/noticeStore';

/**
 * Settings: everything Terso can be told, in one place.
 *
 * It lies over whatever is open, so the size of the subtitles can be chosen
 * with the film they are for waiting behind it. The player's own menu stays, as
 * the quick way to change the file that is playing. Both work the same stores,
 * so neither can disagree with the other.
 */

type SectionId =
  | 'general'
  | 'appearance'
  | 'playback'
  | 'video'
  | 'audio'
  | 'subtitles'
  | 'library'
  | 'keyboard'
  | 'discord'
  | 'about';

const SECTIONS: { id: SectionId; label: string; icon: IconName }[] = [
  { id: 'general', label: 'General', icon: 'settings' },
  { id: 'appearance', label: 'Appearance', icon: 'palette' },
  { id: 'playback', label: 'Playback', icon: 'play' },
  { id: 'video', label: 'Video', icon: 'filters' },
  { id: 'audio', label: 'Audio', icon: 'equalizer' },
  { id: 'subtitles', label: 'Subtitles', icon: 'captions' },
  { id: 'library', label: 'Library', icon: 'folder' },
  { id: 'keyboard', label: 'Keyboard', icon: 'keyboard' },
  { id: 'discord', label: 'Discord', icon: 'chat' },
  { id: 'about', label: 'About', icon: 'info' },
];

/* Every row carries the words it can be found by. While a search runs every
   section is drawn and each row decides for itself, and a group or a section
   with no row left is hidden by its own style, so nothing here has to count. */

const QueryContext = React.createContext('');

function matches(query: string, ...texts: (string | undefined)[]): boolean {
  const words = fold(query).split(' ').filter(Boolean);
  const all = fold(texts.filter(Boolean).join(' '));
  return words.every((word) => all.includes(word));
}

/** A row that hides itself when a search is running and it is not what was asked for. */
function Row({
  label,
  description,
  keywords,
  ...rest
}: React.ComponentProps<typeof SettingRow> & { label: string; description?: string; keywords?: string }) {
  const query = React.useContext(QueryContext);
  if (!matches(query, label, description, keywords)) return null;
  return (
    <div data-setting-row>
      <SettingRow label={label} description={description} {...rest} />
    </div>
  );
}

/** Whether these settings differ from their defaults, for the reset button. */
function useChanged(...keys: (keyof SettingsValues)[]): boolean {
  return useSettings((s) => keys.some((key) => JSON.stringify(s[key]) !== JSON.stringify(DEFAULTS[key])));
}

/** Reset these settings, or nothing when they are already at their defaults. */
function useResetter(...keys: (keyof SettingsValues)[]): (() => void) | undefined {
  const changed = useChanged(...keys);
  const reset = useSettings((s) => s.reset);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return changed ? () => reset(keys) : undefined;
}

const seconds = (values: readonly number[]): Choice<number>[] =>
  values.map((value) => ({ value, label: value >= 60 ? `${value / 60} min` : `${value} s` }));

/* ── Sections ── */

interface UpdateInfo {
  status: string;
  version: string | null;
  progress: number | null;
  error: string;
  onInstall: () => void;
}

function GeneralSection({ updates }: { updates: UpdateInfo }) {
  const startScreen = useSettings((s) => s.startScreen);
  const set = useSettings((s) => s.set);
  const resetAll = useSettings((s) => s.resetAll);
  const resetAppearance = useAppearanceStore((s) => s.reset);

  const updateLine =
    updates.status === 'ready'
      ? `Terso ${updates.version} is ready. It is installed when you restart.`
      : updates.status === 'downloading'
        ? `Downloading Terso ${updates.version}${updates.progress != null ? `, ${Math.round(updates.progress * 100)}%` : ''}.`
        : updates.status === 'checking'
          ? 'Checking for a new version.'
          : updates.status === 'error'
            ? `The last check failed: ${updates.error || 'no reason given'}.`
            : `You are on the latest version, ${__APP_VERSION__}.`;

  return (
    <>
      <SettingsGroup title="Starting up">
        <Row
          label="Open on"
          description="What Terso shows when it starts. A file opened from Explorer plays straight away."
          keywords="start launch home music page"
          onReset={useResetter('startScreen')}
        >
          <Segmented
            label="Open on"
            value={startScreen}
            onChange={(value) => set({ startScreen: value })}
            options={[
              { value: 'home', label: 'Home' },
              { value: 'music', label: 'Music' },
            ]}
          />
        </Row>
      </SettingsGroup>

      {isDesktop() && (
        <SettingsGroup
          title="Updates"
          footnote="Terso checks each time it starts, downloads in the background, and installs the update the next time you restart it. Never during a film."
        >
          <Row label="Version" description={updateLine} keywords="update upgrade version download">
            {updates.status === 'ready' && (
              <ActionButton tone="accent" onClick={updates.onInstall}>
                Restart now
              </ActionButton>
            )}
          </Row>
        </SettingsGroup>
      )}

      <SettingsGroup title="Start again">
        <Row
          label="Reset every setting"
          description="Puts every choice on this screen back the way Terso ships, appearance included. Your library, playlists and bookmarks are not touched."
          keywords="reset defaults factory clear"
        >
          <ConfirmButton
            confirm="Press again to reset"
            onConfirm={() => {
              resetAll();
              resetAppearance();
            }}
          >
            Reset all
          </ConfirmButton>
        </Row>
      </SettingsGroup>
    </>
  );
}

function AppearanceSection() {
  const { accentId, themeId, densityId, liveColour, setAccent, setTheme, setDensity, setLiveColour } =
    useAppearanceStore();
  const motion = useSettings((s) => s.motion);
  const set = useSettings((s) => s.set);

  return (
    <>
      <SettingsGroup title="Colour">
        <Row
          label="Accent"
          description="The colour of the playhead, the switches that are on, and the one main button on a screen."
          keywords="colour color accent bone ember blue theme"
          stacked
        >
          <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Accent" onKeyDown={onRadioKeys}>
            {ACCENTS.map((accent) => (
              <button
                key={accent.id}
                type="button"
                role="radio"
                aria-checked={accentId === accent.id}
                tabIndex={accentId === accent.id ? 0 : -1}
                onClick={() => setAccent(accent.id)}
                className={cn(
                  'flex h-8 items-center gap-2 rounded-[6px] px-2.5 transition-colors duration-[120ms]',
                  accentId === accent.id
                    ? 'bg-selected text-fg'
                    : 'text-fg-muted hover:bg-hover hover:text-fg',
                )}
              >
                <span
                  className="size-4 rounded-full"
                  style={{ backgroundColor: accentSwatch(accent) }}
                />
                {accent.label}
              </button>
            ))}
          </div>
        </Row>
        <Row
          label="Background"
          description={THEMES.find((theme) => theme.id === themeId)?.hint}
          keywords="theme dark black oled slate midnight background"
        >
          <Segmented
            label="Background"
            value={themeId}
            onChange={setTheme}
            options={THEMES.map((theme) => ({ value: theme.id, label: theme.label }))}
          />
        </Row>
        <Row
          label="Colour from what is playing"
          description="Songs colour the bars, the album and the queue from their sleeve. The accent is used the rest of the time."
          keywords="colour color music sleeve album cover tint accent"
        >
          <Switch label="Colour from what is playing" checked={liveColour} onChange={setLiveColour} />
        </Row>
      </SettingsGroup>

      <SettingsGroup title="Size and motion">
        <Row
          label="Control size"
          description="How large the player's controls are. Large suits a touch screen or a television across the room."
          keywords="density scale size large compact touch"
        >
          <Segmented
            label="Control size"
            value={densityId}
            onChange={(value) => setDensity(value as DensityId)}
            options={DENSITIES.map((density) => ({ value: density.id, label: density.label }))}
          />
        </Row>
        <Row
          label="Motion"
          description="Whether panels and menus animate. As Windows follows the setting in Accessibility, Visual effects."
          keywords="animation motion reduce accessibility"
          onReset={useResetter('motion')}
        >
          <Segmented
            label="Motion"
            value={motion}
            onChange={(value) => set({ motion: value })}
            options={[
              { value: 'system', label: 'As Windows' },
              { value: 'reduce', label: 'Reduced' },
              { value: 'full', label: 'Full' },
            ]}
          />
        </Row>
      </SettingsGroup>
    </>
  );
}

function PlaybackSection() {
  const s = useSettings();

  return (
    <>
      <SettingsGroup title="Skipping">
        <Row
          label="Short skip"
          description="What ← and → and the skip buttons jump by."
          keywords="seek skip jump arrow forward back"
          onReset={useResetter('seekShort')}
        >
          <Segmented
            label="Short skip"
            value={s.seekShort}
            onChange={(value) => s.set({ seekShort: value })}
            options={seconds(CHOICES.seekShort)}
          />
        </Row>
        <Row
          label="Long skip"
          description="What J and L jump by."
          keywords="seek skip jump j l"
          onReset={useResetter('seekLong')}
        >
          <Segmented
            label="Long skip"
            value={s.seekLong}
            onChange={(value) => s.set({ seekLong: value })}
            options={seconds(CHOICES.seekLong)}
          />
        </Row>
      </SettingsGroup>

      <SettingsGroup title="Picking up where you stopped">
        <Row
          label="Resume where you stopped"
          description="Reopen a film and it carries on from where you left it. Music asks first."
          keywords="resume continue position remember"
          onReset={useResetter('resume')}
        >
          <Switch label="Resume where you stopped" checked={s.resume} onChange={(value) => s.set({ resume: value })} />
        </Row>
        <Row
          label="Only after"
          description="How far into a file it has to be before it is worth resuming."
          keywords="resume threshold minimum"
          onReset={useResetter('resumeAfter')}
        >
          <Segmented
            label="Resume only after"
            value={s.resumeAfter}
            onChange={(value) => s.set({ resumeAfter: value })}
            options={seconds(CHOICES.resumeAfter)}
          />
        </Row>
      </SettingsGroup>

      <SettingsGroup
        title="When a file ends"
        footnote="A queue you started from the library always plays on. This is for the files beside the one you opened."
      >
        <Row
          label="Play the next file in the folder"
          description="The next episode, or the next track, starts by itself, in the order the names read."
          keywords="autoplay next episode folder queue advance"
          onReset={useResetter('autoAdvance')}
        >
          <Switch
            label="Play the next file in the folder"
            checked={s.autoAdvance}
            onChange={(value) => s.set({ autoAdvance: value })}
          />
        </Row>
      </SettingsGroup>
    </>
  );
}

function VideoSection() {
  const s = useSettings();
  const presetFor = (name: string) => FILTER_PRESETS.find((preset) => preset.name === name);

  return (
    <>
      <SettingsGroup title="The picture">
        <Row
          label="Fill the screen"
          description="Crops the film to the window's shape rather than leaving black bars. Nothing is stretched."
          keywords="fit fill crop letterbox aspect bars"
          onReset={useResetter('fit')}
        >
          <Switch
            label="Fill the screen"
            checked={s.fit === 'cover'}
            onChange={(value) => s.set({ fit: value ? 'cover' : 'contain' })}
          />
        </Row>
        <Row
          label="Ambient glow"
          description="Light from the edges of the picture spills onto the window around it."
          keywords="ambient glow light ambilight"
          onReset={useResetter('ambient')}
        >
          <Switch label="Ambient glow" checked={s.ambient} onChange={(value) => s.set({ ambient: value })} />
        </Row>
        <Row
          label="Music mode"
          description="Plays a video's sound with the picture switched off, which saves power through a long concert."
          keywords="music mode audio only picture off"
          onReset={useResetter('musicMode')}
        >
          <Switch label="Music mode" checked={s.musicMode} onChange={(value) => s.set({ musicMode: value })} />
        </Row>
      </SettingsGroup>

      <SettingsGroup title="The engine">
        <Row
          label="New video engine"
          description="Turn it off if a film does not play as it should. Applies to the next film you open."
          keywords="engine mpv libmpv old fallback decoder player problem"
          onReset={useResetter('newEngine')}
        >
          <Switch
            label="New video engine"
            checked={s.newEngine}
            onChange={(value) => s.set({ newEngine: value })}
          />
        </Row>
      </SettingsGroup>

      <SettingsGroup title="Adjustments" footnote="Applied to every film until changed. The file itself is never touched.">
        <Row
          label="Preset"
          keywords="filters brightness contrast saturation preset vivid cinema"
          onReset={useResetter('filters', 'filterPreset')}
          stacked
        >
          <Segmented
            label="Picture preset"
            wrap
            value={s.filterPreset ?? 'Custom'}
            onChange={(name) => {
              const preset = presetFor(name);
              if (preset) s.set({ filters: { ...preset.values }, filterPreset: preset.name });
            }}
            options={[
              ...FILTER_PRESETS.map((preset) => ({ value: preset.name, label: preset.name })),
              ...(s.filterPreset === null ? [{ value: 'Custom', label: 'Custom' }] : []),
            ]}
          />
        </Row>
        <Row label="Brightness, contrast, colour" keywords="brightness contrast saturation hue" stacked>
          <div className="grid w-full grid-cols-1 gap-x-6 sm:grid-cols-2">
            {(
              [
                ['brightness', 'Brightness', 50, 150, '%'],
                ['contrast', 'Contrast', 50, 150, '%'],
                ['saturation', 'Saturation', 0, 200, '%'],
                ['hue', 'Hue', -180, 180, '°'],
              ] as const
            ).map(([key, label, min, max, unit]) => (
              <MenuSlider
                key={key}
                label={label}
                value={s.filters[key]}
                min={min}
                max={max}
                format={(v) => `${v}${unit}`}
                onChange={(v) => s.set({ filters: { ...s.filters, [key]: v }, filterPreset: null })}
              />
            ))}
          </div>
        </Row>
      </SettingsGroup>
    </>
  );
}

function AudioSection() {
  const s = useSettings();

  return (
    <SettingsGroup
      title="Equalizer"
      footnote="This is the curve the equalizer uses. Switch it on for a file from the player's menu, under Equalizer: it routes the sound through the mixer, which is a step taken per file."
    >
      <Row label="Preset" keywords="equalizer eq bass treble preset" onReset={useResetter('eqGains', 'eqPreset')} stacked>
        <Segmented
          label="Equalizer preset"
          wrap
          value={s.eqPreset ?? 'Custom'}
          onChange={(name) => {
            const preset = EQ_PRESETS.find((p) => p.name === name);
            if (preset) s.set({ eqGains: [...preset.gains], eqPreset: preset.name });
          }}
          options={[
            ...EQ_PRESETS.map((preset) => ({ value: preset.name, label: preset.name })),
            ...(s.eqPreset === null ? [{ value: 'Custom', label: 'Custom' }] : []),
          ]}
        />
      </Row>
      <Row label="Bands" keywords="equalizer bands frequency gain db" stacked>
        <div className="grid w-full grid-cols-1 gap-x-6 sm:grid-cols-2">
          {EQ_BANDS.map((band, index) => (
            <MenuSlider
              key={band.label}
              label={`${band.label} Hz`}
              value={s.eqGains[index] ?? 0}
              min={-12}
              max={12}
              step={0.5}
              format={(v) => `${v > 0 ? '+' : ''}${v} dB`}
              onChange={(v) => {
                const next = [...s.eqGains];
                next[index] = v;
                s.set({ eqGains: next, eqPreset: null });
              }}
            />
          ))}
        </div>
      </Row>
    </SettingsGroup>
  );
}

const STYLE_ROWS: { key: keyof SubtitleStyle; label: string }[] = [
  { key: 'family', label: 'Typeface' },
  { key: 'size', label: 'Size' },
  { key: 'color', label: 'Colour' },
  { key: 'opacity', label: 'Opacity' },
  { key: 'edge', label: 'Edge' },
  { key: 'backgroundColor', label: 'Backdrop' },
  { key: 'backgroundOpacity', label: 'Backdrop opacity' },
];

function hexAlpha(hex: string, percent: number): string {
  const alpha = Math.round((percent / 100) * 255).toString(16).padStart(2, '0');
  return `${hex}${alpha}`;
}

function SubtitlesSection() {
  const style = useSettings((s) => s.subtitleStyle);
  const set = useSettings((s) => s.set);
  const reset = useResetter('subtitleStyle');
  const change = (key: keyof SubtitleStyle, value: string | number) =>
    set({ subtitleStyle: { ...style, [key]: value } });

  const family =
    style.family === 'serif'
      ? 'Georgia, serif'
      : style.family === 'mono'
        ? 'var(--cd-font-mono)'
        : style.family === 'rounded'
          ? "'Segoe UI Variable', 'Segoe UI', system-ui, sans-serif"
          : 'var(--cd-font-text)';
  const edge =
    style.edge === 'outline'
      ? '-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000'
      : style.edge === 'shadow'
        ? '0 2px 4px rgba(0,0,0,0.9)'
        : style.edge === 'raised'
          ? '1px 1px 0 rgba(255,255,255,0.35), 2px 2px 3px rgba(0,0,0,0.95)'
          : 'none';

  return (
    <SettingsGroup
      title="How subtitles look"
      footnote="For plain subtitles. A styled ASS script keeps the fonts and colours its author chose."
    >
      <Row label="Preview" keywords="subtitles captions preview style" onReset={reset} stacked>
        <div className="relative flex h-28 w-full items-end justify-center overflow-hidden rounded-[8px] bg-[linear-gradient(180deg,#22122a,#b44a37_70%,#2a1810)] pb-4">
          <span
            className="max-w-[90%] rounded-[4px] px-2 py-0.5 text-center leading-snug font-medium"
            style={{
              fontFamily: family,
              fontSize: `${(15 * style.size) / 100}px`,
              color: hexAlpha(style.color, style.opacity),
              backgroundColor: hexAlpha(style.backgroundColor, style.backgroundOpacity),
              textShadow: edge,
            }}
          >
            We leave when the light goes.
          </span>
        </div>
      </Row>
      {STYLE_ROWS.map(({ key, label }) => (
        <Row key={key} label={label} keywords={`subtitles captions ${key}`} stacked>
          <Segmented
            label={label}
            wrap
            value={style[key] as string | number}
            onChange={(value) => change(key, value)}
            options={SUBTITLE_OPTIONS[key]}
          />
        </Row>
      ))}
    </SettingsGroup>
  );
}

function LibrarySection() {
  const { folders, songs, sorted, missing, scanning, progress, scan } = useLibraryStore();
  const lessons = sorted.courses.reduce((sum, course) => sum + course.videos.length, 0);
  const episodes = sorted.series.reduce((sum, series) => sum + series.videos.length, 0);
  const held = [
    [sorted.films.length, 'film'],
    [episodes, 'episode'],
    [lessons, 'lesson'],
    [songs.length, 'song'],
  ] as const;
  const total = held.filter(([n]) => n > 0).map(([n, what]) => count(n, what));

  return (
    <SettingsGroup
      title="Folders"
      footnote="Terso reads what is in these folders and remembers it. Removing one forgets what was in it. The files stay where they are."
    >
      <Row
        label="Watched folders"
        description={
          scanning
            ? progress
              ? `Reading ${progress.done} of ${progress.total}`
              : 'Looking through your folders'
            : total.join(', ') || 'Nothing in the library yet'
        }
        keywords="library folders films series courses music scan watch add remove"
        stacked
      >
        <div className="w-full">
          {folders.map((folder) => (
            <div key={folder} className="flex h-10 items-center gap-3 rounded-[6px] pl-2.5 hover:bg-hover">
              <Icon name="folder" size={18} className="shrink-0 text-fg-muted" />
              <bdi className="min-w-0 flex-1 truncate text-fg" title={folder}>
                {folder}
              </bdi>
              {missing.includes(folder) && <span className="shrink-0 text-fg-muted">Not connected</span>}
              <Hit
                label={`Remove ${folder}`}
                icon="close"
                size={14}
                onClick={() => showDialog({ kind: 'remove-folder', folder })}
              />
            </div>
          ))}
          <div className="mt-2 flex gap-2">
            <ActionButton onClick={() => void addFolder()} disabled={!isDesktop()}>
              Add a folder
            </ActionButton>
            <ActionButton
              onClick={() => void scan().catch((err: unknown) => notify(reasonOf(err)))}
              disabled={scanning || folders.length === 0}
            >
              Look for changes
            </ActionButton>
          </div>
        </div>
      </Row>
    </SettingsGroup>
  );
}

const GROUP_TITLES: Record<Binding['group'], string> = {
  playback: 'Playback',
  navigation: 'Moving around',
  audio: 'Sound',
  view: 'The picture and the window',
};

function Key({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex h-7 min-w-7 items-center justify-center rounded-[4px] bg-surface-2 px-2 font-sans text-[12px] text-fg">
      {children}
    </kbd>
  );
}

function KeyboardSection() {
  const keys = useSettings((s) => s.keys);
  const seekShort = useSettings((s) => s.seekShort);
  const seekLong = useSettings((s) => s.seekLong);
  const set = useSettings((s) => s.set);
  const [recording, setRecording] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState('');

  /* While a row is listening, the next key press is the new shortcut. Taken in
     the capture phase and stopped there, so it reaches neither the player nor
     the button that was focused; Escape gives up without changing anything. */
  React.useEffect(() => {
    if (!recording) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') {
        setRecording(null);
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) {
        setNotice('Shortcuts are single keys, with Shift if you like. Ctrl and Alt belong to Windows.');
        return;
      }
      const chord = chordOf(event);
      if (isReservedChord(chord)) {
        setNotice('The number keys jump through the film, and Escape closes things. Pick another.');
        return;
      }

      const current = useSettings.getState().keys;
      const next: Record<string, string[]> = { ...current };
      // Whoever had this key loses it, and is told so.
      const taken = BINDINGS.find((b) => b.id !== recording && chordsOf(b, current).includes(chord));
      if (taken) {
        next[taken.id] = chordsOf(taken, current).filter((c) => c !== chord);
        setNotice(`${chordLabel(chord)} was ${labelOf(taken, { seekShort, seekLong })}. That one has no key now.`);
      } else {
        setNotice('');
      }
      const binding = BINDINGS.find((b) => b.id === recording)!;
      const isDefault =
        JSON.stringify(defaultChords(binding)) === JSON.stringify([chord]);
      if (isDefault) delete next[recording];
      else next[recording] = [chord];
      set({ keys: next });
      setRecording(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [recording, set, seekShort, seekLong]);

  const groups = (Object.keys(GROUP_TITLES) as Binding['group'][]).map((group) => ({
    group,
    bindings: BINDINGS.filter((b) => b.group === group),
  }));

  return (
    <>
      {notice && (
        <p role="status" className="mb-4 rounded-[6px] bg-surface-2 px-3 py-2.5 text-fg">
          {notice}
        </p>
      )}
      {groups.map(({ group, bindings }) => (
        <SettingsGroup key={group} title={GROUP_TITLES[group]}>
          {bindings.map((binding) => {
            const chords = chordsOf(binding, keys);
            const rebound = binding.id in keys;
            const listening = recording === binding.id;
            const label = labelOf(binding, { seekShort, seekLong });
            return (
              <Row
                key={binding.id}
                label={label}
                keywords={`shortcut key keyboard ${chords.map(chordLabel).join(' ')}`}
                onReset={
                  rebound
                    ? () => {
                        const next = { ...useSettings.getState().keys };
                        delete next[binding.id];
                        set({ keys: next });
                      }
                    : undefined
                }
              >
                <div className="flex items-center gap-1.5">
                  {chords.length === 0 && !listening && (
                    <span className="text-fg-muted">No key</span>
                  )}
                  {!listening &&
                    chords.map((chord) => (
                      <Key key={chord}>{chordLabel(chord)}</Key>
                    ))}
                  <button
                    type="button"
                    onClick={() => {
                      setNotice('');
                      setRecording(listening ? null : binding.id);
                    }}
                    className={cn(
                      'ml-1 h-7 rounded-[6px] px-2.5 transition-colors duration-[120ms]',
                      listening
                        ? 'bg-accent text-accent-fg'
                        : 'text-fg-muted hover:bg-hover hover:text-fg',
                    )}
                    aria-label={listening ? 'Press a key, or Escape to cancel' : `Change the key for ${label}`}
                  >
                    {listening ? 'Press a key' : 'Change'}
                  </button>
                </div>
              </Row>
            );
          })}
        </SettingsGroup>
      ))}
      <SettingsGroup title="Always the same">
        {FIXED_KEYS.map(({ label, hint }) => (
          <Row key={label} label={label} keywords={`shortcut key keyboard ${hint}`}>
            <Key>{hint}</Key>
          </Row>
        ))}
      </SettingsGroup>
      <SettingsGroup>
        <Row label="Put every key back" keywords="reset shortcuts keys default">
          <ActionButton onClick={() => set({ keys: {} })} disabled={Object.keys(keys).length === 0}>
            Reset shortcuts
          </ActionButton>
        </Row>
      </SettingsGroup>
    </>
  );
}

function DiscordSection() {
  const discord = useDiscordStore();
  const query = React.useContext(QueryContext);
  return (
    <SettingsGroup
      title="Rich presence"
      footnote="Album art is looked up online by artist and album. Your files are never uploaded, and nothing is sent at all while this is off."
    >
      {/* Not a setting, so not a search result. */}
      {!query && (
        <div className="py-3">
          <DiscordStatusLine />
        </div>
      )}
      <Row
        label="Show what I am playing"
        description="On your Discord profile, for everyone who can see it."
        keywords="discord presence status profile"
      >
        <Switch label="Show what I am playing" checked={discord.enabled} onChange={discord.setEnabled} />
      </Row>
      <Row
        label="Include film titles"
        description="Off, a film shows as Watching something. Music always shows its title."
        keywords="discord film video title privacy"
      >
        <Switch
          label="Include film titles"
          checked={discord.videoTitles}
          disabled={!discord.enabled}
          onChange={discord.setVideoTitles}
        />
      </Row>
      <Row label="Show album art" keywords="discord album art cover">
        <Switch
          label="Show album art"
          checked={discord.albumArt}
          disabled={!discord.enabled}
          onChange={discord.setAlbumArt}
        />
      </Row>
    </SettingsGroup>
  );
}

function AboutSection() {
  const query = React.useContext(QueryContext);
  if (!matches(query, 'about version licence license credits ffmpeg terso')) return null;
  return (
    <div data-setting-row className="-mx-2.5 max-w-md">
      <AboutPanel />
    </div>
  );
}

/* ── The screen ── */

export interface SettingsScreenProps {
  updates: UpdateInfo;
}

export default function SettingsScreen({ updates }: SettingsScreenProps) {
  const [section, setSection] = React.useState<SectionId>('general');
  const [query, setQuery] = React.useState('');
  const searchRef = React.useRef<HTMLInputElement>(null);
  const body = React.useRef<HTMLDivElement>(null);
  const close = React.useCallback(() => useViewStore.getState().setSettings(false), []);

  /* Escape clears a search first and closes the screen second, and Ctrl+F
     goes to the search box, the way it does in every other window. */
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        if (query) setQuery('');
        else close();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [query, close]);

  const render = (id: SectionId) => {
    switch (id) {
      case 'general':
        return <GeneralSection updates={updates} />;
      case 'appearance':
        return <AppearanceSection />;
      case 'playback':
        return <PlaybackSection />;
      case 'video':
        return <VideoSection />;
      case 'audio':
        return <AudioSection />;
      case 'subtitles':
        return <SubtitlesSection />;
      case 'library':
        return <LibrarySection />;
      case 'keyboard':
        return <KeyboardSection />;
      case 'discord':
        return <DiscordSection />;
      case 'about':
        return <AboutSection />;
    }
  };

  const searching = query.trim().length > 0;
  const shown = searching ? SECTIONS : SECTIONS.filter((s) => s.id === section);

  return (
    <div
      role="region"
      aria-label="Settings"
      className="absolute inset-0 flex bg-base max-[899px]:flex-col"
    >
      <aside className="scroll-slim flex w-[216px] shrink-0 flex-col gap-3 overflow-y-auto pt-2 pr-3 pb-4 pl-7 max-[899px]:w-full max-[899px]:overflow-visible max-[899px]:px-4 max-[899px]:pb-2">
        <label className="flex h-8 shrink-0 items-center gap-2.5 rounded-[6px] bg-surface-2 px-2.5 text-fg-muted focus-within:outline-2 focus-within:outline-accent">
          <Icon name="search" size={16} className="shrink-0" />
          <input
            ref={searchRef}
            type="text"
            dir="auto"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search settings"
            aria-label="Search settings"
            className="min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-fg-muted"
          />
        </label>
        <nav
          aria-label="Settings sections"
          className="flex flex-col gap-px max-[899px]:-mx-4 max-[899px]:flex-row max-[899px]:overflow-x-auto max-[899px]:px-4 max-[899px]:py-0.5 max-[899px]:[scrollbar-width:none]"
        >
          {SECTIONS.map((item) => {
            const current = !searching && section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={(event) => {
                  setQuery('');
                  setSection(item.id);
                  body.current?.scrollTo({ top: 0 });
                  event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                }}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'flex h-8 shrink-0 items-center gap-3 rounded-[6px] px-2.5 text-left transition-colors duration-[120ms]',
                  current ? 'bg-selected text-fg' : 'text-fg-soft hover:bg-hover hover:text-fg',
                )}
              >
                <Icon name={item.icon} size={18} className="shrink-0 max-[899px]:hidden" />
                {item.label}
              </button>
            );
          })}
        </nav>
      </aside>

      <div ref={body} className="scroll-slim min-h-0 min-w-0 flex-1 overflow-y-auto">
        <QueryContext.Provider value={query.trim()}>
          <div className="group/found max-w-[760px] px-7 pt-1 pb-12 max-[899px]:px-4">
            {shown.map((item) => (
              <div key={item.id} className="not-has-[[data-setting-row]]:hidden">
                <h1 className="mb-5 font-display text-[28px] leading-[1.25] font-semibold text-fg">{item.label}</h1>
                {render(item.id)}
              </div>
            ))}
            {searching && (
              <p role="status" className="py-12 text-center text-fg-muted group-has-[[data-setting-row]]/found:hidden">
                No setting by that name
              </p>
            )}
          </div>
        </QueryContext.Provider>
      </div>
    </div>
  );
}
