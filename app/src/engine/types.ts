/**
 * Core playback engine types.
 *
 * The UI layer talks *only* to the `PlaybackEngine` interface and never learns
 * which backend is actually driving the pixels. That indirection is what lets a
 * file the browser opens by itself and a file arriving from FFmpeg through
 * Media Source be swapped per-file without the React tree knowing.
 */

/**
 * How a source is being played back. Surfaced in the UI for diagnostics.
 *
 * There used to be a third, `decode`, for files whose codecs no browser could
 * handle. It existed to explain a refusal. With FFmpeg behind the media element
 * there is nothing left to refuse: a codec the browser cannot take is converted
 * to one it can, which is a slower way to play a file rather than a reason not
 * to.
 *
 * `mpv` is the one that films on disk are given to first. The other two play
 * music and links, and any film it cannot.
 */
export type BackendKind = 'native' | 'stream' | 'mpv';

export type MediaSourceInput =
  /** A file the shell named, which is every file opened on the desktop. */
  | { kind: 'path'; path: string; name: string }
  /** A `File` with nothing behind it. Only the browser dev server makes these. */
  | { kind: 'file'; file: File; name: string }
  | { kind: 'url'; url: string; name: string };

/** A selectable track inside the container. */
export interface MediaTrack {
  /** Stable id: the demuxer stream index, or a synthetic id for native tracks. */
  id: string;
  type: 'video' | 'audio' | 'subtitle';
  /** Codec string as reported by the demuxer, e.g. `h264`, `aac`, `ac3`. */
  codec: string;
  /** BCP-47-ish language tag from container metadata, when present. */
  language?: string;
  /** Human label from container metadata, when present. */
  label?: string;
  /** True for the track the container marks as default. */
  default?: boolean;
  /**
   * Marked forced: the handful of lines that have to be read even by someone
   * who speaks the language, a sign on a wall, a line in another tongue. A
   * viewer scanning a list of four English tracks needs this to tell which one
   * is the film and which is a dozen captions.
   */
  forced?: boolean;
  /** Marked for the hard of hearing: dialogue plus the sounds around it. */
  hearingImpaired?: boolean;
  /** Whether this specific track can be played by the active backend. */
  playable: boolean;
  /**
   * A subtitle track that is pictures rather than words, what a Blu-ray
   * carries. It plays, but by a different route and with nothing to restyle,
   * which is why it is marked rather than merely playable.
   */
  pictures?: boolean;
  /**
   * A subtitle track that is a script, ASS or SSA, carrying not only the
   * words but where they go, in what font and at what angle. Drawn by libass
   * rather than converted, which is what keeps a translated sign on the wall
   * it is written on.
   */
  script?: boolean;
  channels?: number;
  sampleRate?: number;
  width?: number;
  height?: number;
  /** The curve its brightness is stored with, as FFmpeg names it: `smpte2084` is HDR. */
  transfer?: string;
}

/** Result of inspecting a file before choosing a backend. */
export interface ProbeResult {
  container: string;
  tracks: MediaTrack[];
  durationHint: number | null;
  /** Backend chosen for this source, with the reasoning kept for the UI. */
  backend: BackendKind;
  reason: string;
  /**
   * Whether each stream reaches the browser untouched.
   *
   * Worth carrying rather than deriving, for two reasons. The viewer is told,
   * because a file that costs nothing to play and one that keeps a core busy
   * for as long as it runs are not the same thing. And the backend has to
   * declare what is in the stream before any of it arrives, which it cannot do
   * without knowing which tracks FFmpeg is about to replace.
   */
  copyVideo: boolean;
  copyAudio: boolean;
  /**
   * What a converted audio track would arrive as, by stream index.
   *
   * An ffmpeg codec name, `aac` or `flac`, rather than an RFC 6381 string,
   * because it is the shell's word for what its encoder is about to produce.
   * Keyed by index because the viewer can change audio track without anything
   * being inspected again, and a lossless mix and a lossy commentary in the
   * same film do not convert to the same thing.
   */
  audioFallbacks: Record<string, string>;
  /**
   * Whether each audio track can be copied, by stream index. `copyAudio` above
   * is the answer for the first track; another track in the same film can hold
   * a codec with a different answer.
   */
  audioCopies: Record<string, boolean>;
  /**
   * FFmpeg looked and could make nothing of the file. Said only of a file on
   * disk, and only when FFmpeg was there to look: a link that leads nowhere and
   * a broken install fail the same way, and neither is a damaged file.
   */
  unreadable?: boolean;
}

/** How the picture is shown. The sliders' own numbers, whichever engine draws it. */
export interface PictureLook {
  /** All of it, with bars, or enough of it to fill the window. */
  fit: 'contain' | 'cover';
  zoom: number;
  /** How far a zoomed picture is dragged, in hundredths of its own size. */
  x: number;
  y: number;
  /** Percent, where 100 changes nothing. */
  brightness: number;
  contrast: number;
  saturation: number;
  /** Degrees. */
  hue: number;
  /** Fill the bars with the picture's own colours. */
  glow: boolean;
  /** Only the sound is wanted, and the picture need not be made at all. */
  hidden: boolean;
}

/** Subtitles the engine is to draw: a stream in the film, or a file of their own. */
export type DrawnSubtitle = { stream: string } | { path: string; encoding: string };

/** How the ones it draws are shown. */
export interface SubtitleView {
  shown: boolean;
  /** Seconds later than the file says. */
  delay: number;
  /** How much of the window's height they step up by, clear of the controls. */
  lift: number;
}

/** What is left of the window on each side of the picture, in CSS pixels. */
export interface Bars {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface EngineState {
  paused: boolean;
  /** Seconds. Authoritative clock, whichever backend is active. */
  currentTime: number;
  duration: number;
  /** End of the furthest contiguous buffered range, in seconds. */
  buffered: number;
  seeking: boolean;
  /** True between a load starting and the first frame being presentable. */
  loading: boolean;
  ended: boolean;
  volume: number;
  muted: boolean;
  rate: number;
  /** Where the engine fills the bars itself, or null where the page can. */
  bars: Bars | null;
}

export interface EngineEvents {
  statechange: EngineState;
  /** Fired once metadata is known and tracks are enumerable. */
  loadedmetadata: { duration: number; tracks: MediaTrack[] };
  timeupdate: { currentTime: number };
  ended: void;
  /**
   * `decode` is true only when the browser itself refused the media before a
   * single frame played: the one failure that says something about a codec.
   * A stream that dropped, a disk that went to sleep, a corrupt packet an hour
   * in, all leave it false, and are retried rather than learned from.
   */
  error: { message: string; fatal: boolean; cause?: unknown; decode?: boolean };
  /** Emitted when a backend falls back to another after a load failure. */
  backendchange: { from: BackendKind; to: BackendKind; reason: string };
}

export type EngineEventName = keyof EngineEvents;

export type EngineListener<K extends EngineEventName> = (
  payload: EngineEvents[K],
) => void;

/**
 * The contract every backend satisfies.
 *
 * Implementations own their own rendering surface and append it into the
 * container element handed to `attach`.
 */
export interface PlaybackEngine {
  readonly kind: BackendKind;
  readonly state: Readonly<EngineState>;
  readonly tracks: readonly MediaTrack[];

  /** Mount the rendering surface into `container`. Called once. */
  attach(container: HTMLElement): void;
  /** @param startAt seconds to begin at, for a retry picking up where it failed. */
  load(source: MediaSourceInput, startAt?: number): Promise<void>;

  play(): Promise<void>;
  pause(): void;
  seek(seconds: number): void;

  /**
   * @param gain 0 to 1 is the element's own volume; above 1 is amplification.
   *
   * One number rather than two, because the slider and the amplifier are not
   * two loudnesses stacked on each other: the amplifier raises the ceiling the
   * slider runs to, and this is where that arithmetic ends up.
   */
  setVolume(gain: number): void;
  setMuted(muted: boolean): void;
  setRate(rate: number): void;

  /** Select an audio track by `MediaTrack.id`. */
  selectAudio(id: string): void;

  /** The time in the file at this moment, for what has to be exactly in step. */
  now(): number;

  setLook(look: PictureLook): void;
  /** Begin again at the end, without ending. */
  setLoop(on: boolean): void;
  /**
   * One gain for each of `EQ_BANDS`, in decibels, or null for off.
   * Resolves to whether this source can take it.
   */
  setEqualizer(bands: readonly number[] | null): Promise<boolean>;
  /**
   * Save the picture that is showing. Resolves to false when there is none, and
   * rejects with what to tell the viewer when it could not be saved.
   */
  capture(): Promise<boolean>;

  /**
   * Whether the engine draws scripts and a disc's pictures with the film. Where
   * it does not, the page lays them over it. Words are always the page's.
   */
  readonly drawsSubtitles: boolean;
  showSubtitle(subtitle: DrawnSubtitle | null): void;
  setSubtitleView(view: SubtitleView): void;

  /**
   * The element that is playing, for what the page lays over it and samples
   * from it. Null where the picture is not in the page at all.
   */
  getVideoElement(): HTMLVideoElement | null;

  on<K extends EngineEventName>(event: K, listener: EngineListener<K>): () => void;
  destroy(): void;
}
