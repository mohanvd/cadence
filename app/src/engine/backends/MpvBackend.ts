import {
  closeFilm,
  hearFilm,
  openFilm,
  orderFilm,
  placeFilm,
  type FilmOrder,
  type FilmPlaying,
  type FilmSaid,
  type FilmTrack,
} from '@/desktop';
import { BaseBackend, CANNOT_PLAY } from '../BaseBackend';
import type { BackendKind, MediaSourceInput, MediaTrack, ProbeResult } from '../types';

/**
 * How long a seek may go unanswered. The shell answers the ones libmpv refuses,
 * so this is for an answer that was lost: without it the clock would stand still
 * and every later seek would wait behind this one.
 */
const SEEK_PATIENCE_MS = 10_000;

/**
 * The number a film is known by, always larger than the last one.
 *
 * From the clock rather than from one, because the shell remembers the last
 * number it was given and a page that was loaded again does not.
 */
let last = 0;
const nextSession = (): number => (last = Math.max(last + 1, Date.now()));

/**
 * Plays a film with libmpv, which draws it in a window under this page.
 *
 * There is no element here. What this does instead is keep a hole in the page
 * where the picture goes, and tell the shell where the hole is.
 */
export class MpvBackend extends BaseBackend {
  readonly kind: BackendKind = 'mpv';

  private readonly session = nextSession();
  private readonly probed: readonly MediaTrack[];
  private readonly durationHint: number;

  private opened = false;
  private gain = 1;
  /** What was last asked for, until the shell says it is so. */
  private pausing: boolean | null = null;
  /** Arrivals when the seek under way was asked for, or null when there is none. */
  private seekingSince: number | null = null;
  /**
   * Where the viewer last asked to go while a seek was still under way. A drag
   * along the timeline is one seek at a time, each to wherever the pointer is
   * by then.
   */
  private pendingSeek: number | null = null;
  private arrivals = 0;
  private seekTimer: ReturnType<typeof setTimeout> | undefined;
  /** What the shell said last, kept for when a seek comes to nothing. */
  private told: FilmPlaying | null = null;

  private observer: ResizeObserver | null = null;
  private stopHearing: (() => void) | null = null;

  constructor(probe: ProbeResult) {
    super();
    this.probed = probe.tracks;
    this.durationHint = probe.durationHint ?? 0;
  }

  protected onAttach(container: HTMLElement): void {
    this.observer = new ResizeObserver(this.place);
    this.observer.observe(container);
    window.addEventListener('resize', this.place);
    window.addEventListener('pagehide', this.close);
  }

  /** Tell the shell where the picture goes. */
  private readonly place = (): void => {
    const box = this.container?.getBoundingClientRect();
    // Nothing to say while the player is put away: the film is paused under it.
    if (!box || box.width === 0 || box.height === 0) return;
    const real = (length: number) => Math.round(length * window.devicePixelRatio);
    placeFilm({
      left: real(box.left),
      top: real(box.top),
      right: real(window.innerWidth - box.right),
      bottom: real(window.innerHeight - box.bottom),
    });
  };

  private readonly close = (): void => closeFilm(this.session);

  async load(source: MediaSourceInput, startAt = 0): Promise<void> {
    if (source.kind !== 'path') throw new Error('Only a file on disk can be opened here.');
    const start = Math.max(0, startAt);
    this.setState({ loading: true, ended: false, currentTime: start, buffered: 0 }, true);

    try {
      const stop = await hearFilm(this.hear);
      if (this.destroyed) return stop();
      this.stopHearing = stop;

      this.place();
      const picture = this.probed.find((track) => track.type === 'video');
      const { playing, tracks } = await openFilm(this.session, {
        path: source.path,
        start,
        gain: this.gain,
        muted: this._state.muted,
        rate: this._state.rate,
        width: picture?.width ?? null,
        height: picture?.height ?? null,
        transfer: picture?.transfer ?? null,
      });
      if (this.destroyed) return;

      this.opened = true;
      this._tracks = this.probed.length > 0 ? [...this.probed] : tracks.map(trackFrom);
      document.documentElement.dataset.picture = 'under';
      this.apply(playing);
      this.emit('loadedmetadata', { duration: this._state.duration, tracks: this._tracks });

      const asked = this.pendingSeek;
      if (asked !== null && this.seekingSince === null) this.seek(asked);
    } catch (err) {
      if (this.destroyed) return;
      console.warn('[engine] libmpv could not open this film', err);
      // Before a picture was seen, so another engine may do better.
      this.fail(CANNOT_PLAY, true, err, true);
    }
  }

  private readonly hear = ({ session, playing, failed }: FilmSaid): void => {
    if (session !== this.session || !this.opened || this.destroyed) return;
    if (failed !== null) this.fail('Playback failed.', true, failed);
    else if (playing) this.apply(playing);
  };

  private apply(playing: FilmPlaying): void {
    this.told = playing;
    this.arrivals = playing.arrivals;
    if (this.pausing === playing.paused) this.pausing = null;

    const landed = this.seekingSince !== null && playing.arrivals > this.seekingSince;
    if (landed) this.settle();
    if (landed && this.pendingSeek !== null) this.seek(this.pendingSeek);

    const still = {
      paused: this.pausing ?? playing.paused,
      duration: playing.duration || this.durationHint,
      buffered: playing.buffered,
      loading: playing.waiting,
    };
    /* Under way, the shell is still where it was. Passing that on makes the thumb
       snap back, and passing on that it had ended there starts the next film. */
    if (this.seekingSince !== null) {
      this.setState(still);
      return;
    }

    const ends = playing.ended && !this._state.ended;
    this.setState(
      { ...still, currentTime: playing.time, seeking: false, ended: playing.ended },
      landed || ends || still.paused !== this._state.paused,
    );
    this.emit('timeupdate', { currentTime: playing.time });
    if (ends) this.emit('ended', undefined);
  }

  /** No seek is under way any more. */
  private settle(): void {
    clearTimeout(this.seekTimer);
    this.seekingSince = null;
  }

  private readonly giveUp = (): void => {
    console.warn('[engine] a seek was never answered');
    this.settle();
    if (this.pendingSeek !== null) this.seek(this.pendingSeek);
    else if (this.told) this.apply(this.told);
  };

  /** Orders given before the film is open are in what it is opened with. */
  private order(order: FilmOrder): void {
    if (this.opened && !this.destroyed) orderFilm(this.session, order);
  }

  async play(): Promise<void> {
    if (!this.opened || this.destroyed) return;
    this.pausing = false;
    this.order({ do: 'play' });
    this.setState({ paused: false, ended: false }, true);
  }

  pause(): void {
    if (!this.opened) return;
    this.pausing = true;
    this.order({ do: 'pause' });
    this.setState({ paused: true }, true);
  }

  seek(seconds: number): void {
    if (!Number.isFinite(seconds)) return;
    const { duration } = this._state;
    const to = Math.max(0, duration > 0 ? Math.min(seconds, duration) : seconds);
    // At once, so the scrubber does not snap back while the seek is under way.
    this.setState({ currentTime: to, seeking: true, ended: false }, true);

    if (!this.opened || this.seekingSince !== null) {
      this.pendingSeek = to;
      return;
    }
    this.pendingSeek = null;
    this.seekingSince = this.arrivals;
    this.seekTimer = setTimeout(this.giveUp, SEEK_PATIENCE_MS);
    this.order({ do: 'seek', to });
  }

  setVolume(gain: number): void {
    this.gain = gain;
    this.order({ do: 'volume', gain });
    this.setState({ volume: Math.max(0, Math.min(1, gain)) });
  }

  setMuted(muted: boolean): void {
    this.order({ do: 'mute', muted });
    this.setState({ muted });
  }

  setRate(rate: number): void {
    if (!Number.isFinite(rate) || rate <= 0) return;
    this.order({ do: 'rate', rate });
    this.setState({ rate });
  }

  selectTrack(type: 'audio' | 'subtitle', id: string | null): void {
    this.order({ do: 'track', kind: type, stream: id === null ? null : Number(id) });
  }

  getVideoElement(): null {
    return null;
  }

  getRenderSurface(): null {
    return null;
  }

  protected onDestroy(): void {
    clearTimeout(this.seekTimer);
    this.observer?.disconnect();
    window.removeEventListener('resize', this.place);
    window.removeEventListener('pagehide', this.close);
    this.stopHearing?.();
    // The page is solid again before the picture goes from under it.
    delete document.documentElement.dataset.picture;
    this.close();
  }
}

/** For a file ffprobe could not read, or a shell without one. */
function trackFrom(track: FilmTrack): MediaTrack {
  return {
    id: String(track.stream),
    type: track.kind,
    codec: track.codec,
    language: track.language ?? undefined,
    label: track.title ?? undefined,
    default: track.default,
    forced: track.forced,
    playable: true,
    channels: track.channels ?? undefined,
    width: track.width ?? undefined,
    height: track.height ?? undefined,
  };
}
