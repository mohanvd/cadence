import type {
  BackendKind,
  DrawnSubtitle,
  EngineEventName,
  EngineEvents,
  EngineListener,
  EngineState,
  MediaSourceInput,
  MediaTrack,
  PictureLook,
  PlaybackEngine,
  SubtitleView,
} from './types';

const INITIAL_STATE: EngineState = {
  paused: true,
  currentTime: 0,
  duration: 0,
  buffered: 0,
  seeking: false,
  loading: true,
  ended: false,
  volume: 1,
  muted: false,
  rate: 1,
  bars: null,
};

/**
 * What the viewer is told when nothing here will decode a file. What the webview
 * said about it goes with the error as its cause: the viewer opened a file in a
 * player, and has no browser to think about.
 */
export const CANNOT_PLAY = 'This file is in a format Terso cannot play.';

/** And when it was playing, and then could not go on. */
export const STOPPED = 'Playback stopped. The file may be damaged from here on.';

/** And when nothing is wrong with it, and it stopped arriving. */
export const LOST = 'It could not be read. Check the connection, or the disk it is on.';

/**
 * Shared event emitter and state bookkeeping for every backend.
 *
 * State updates are coalesced: `statechange` fires at most once per animation
 * frame no matter how many fields were touched, so a backend that updates
 * `currentTime` on every decoded frame does not flood React with renders.
 */
export abstract class BaseBackend implements PlaybackEngine {
  abstract readonly kind: BackendKind;

  protected _state: EngineState = { ...INITIAL_STATE };
  protected _tracks: MediaTrack[] = [];
  protected container: HTMLElement | null = null;
  protected destroyed = false;

  private listeners = new Map<EngineEventName, Set<(payload: never) => void>>();
  private pendingStateFlush: number | null = null;

  get state(): Readonly<EngineState> {
    return this._state;
  }

  get tracks(): readonly MediaTrack[] {
    return this._tracks;
  }

  attach(container: HTMLElement): void {
    this.container = container;
    this.onAttach(container);
  }

  protected abstract onAttach(container: HTMLElement): void;

  abstract load(source: MediaSourceInput, startAt?: number): Promise<void>;
  abstract play(): Promise<void>;
  abstract pause(): void;
  abstract seek(seconds: number): void;
  abstract setVolume(gain: number): void;
  abstract setMuted(muted: boolean): void;
  abstract setRate(rate: number): void;
  abstract selectAudio(id: string): void;
  abstract readonly drawsSubtitles: boolean;
  abstract now(): number;
  abstract setLook(look: PictureLook): void;
  abstract setLoop(on: boolean): void;
  abstract setEqualizer(bands: readonly number[] | null): Promise<boolean>;
  abstract capture(): Promise<boolean>;
  abstract showSubtitle(subtitle: DrawnSubtitle | null): void;
  abstract setSubtitleView(view: SubtitleView): void;
  abstract getVideoElement(): HTMLVideoElement | null;

  on<K extends EngineEventName>(event: K, listener: EngineListener<K>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener as (payload: never) => void);
    return () => {
      set.delete(listener as (payload: never) => void);
    };
  }

  protected emit<K extends EngineEventName>(event: K, payload: EngineEvents[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const listener of set) {
      try {
        (listener as EngineListener<K>)(payload);
      } catch (err) {
        // A throwing listener must not stop the others or wedge the engine.
        console.error(`[engine] listener for "${event}" threw`, err);
      }
    }
  }

  /**
   * Merge a partial state update and schedule a coalesced `statechange`.
   * `immediate` bypasses the frame batching for transitions the UI must not
   * lag behind, such as play/pause.
   */
  protected setState(patch: Partial<EngineState>, immediate = false): void {
    if (this.destroyed) return;

    let changed = false;
    for (const [key, value] of Object.entries(patch)) {
      if (this._state[key as keyof EngineState] !== value) {
        changed = true;
        break;
      }
    }
    if (!changed) return;

    this._state = { ...this._state, ...patch };

    if (immediate) {
      if (this.pendingStateFlush !== null) {
        this.cancelFlush(this.pendingStateFlush);
        this.pendingStateFlush = null;
      }
      this.emit('statechange', this._state);
      return;
    }

    if (this.pendingStateFlush !== null) return;
    this.pendingStateFlush = this.scheduleFlush(() => {
      this.pendingStateFlush = null;
      if (this.destroyed) return;
      this.emit('statechange', this._state);
    });
  }

  /**
   * Schedule a coalesced flush.
   *
   * `requestAnimationFrame` never fires in a hidden or non-compositing tab, so
   * relying on it alone freezes every state update the moment the window is
   * backgrounded (position saving and playlist advancement included) both of
   * which must keep working while audio plays in the background. A timer
   * fallback keeps the engine alive at a much lower rate when frames stop.
   */
  private scheduleFlush(callback: () => void): number {
    if (typeof document !== 'undefined' && document.hidden) {
      return window.setTimeout(callback, 250);
    }
    return requestAnimationFrame(callback);
  }

  private cancelFlush(handle: number): void {
    // The two id spaces are distinct, but cancelling the wrong one is a no-op,
    // so clearing both is safe and avoids tracking which scheduler was used.
    cancelAnimationFrame(handle);
    window.clearTimeout(handle);
  }

  /** Set once a fatal error has been reported, so it is reported once. */
  private failed = false;

  /**
   * Report a failure.
   *
   * A fatal one is reported once. A broken stream tends to fail on several
   * fronts at the same moment, the element, the buffer and the fetch, and each
   * report used to start its own recovery: two new engines racing each other,
   * and two codecs distrusted for one fault.
   */
  protected fail(message: string, fatal = true, cause?: unknown, decode = false): void {
    if (this.destroyed) return;
    if (fatal) {
      if (this.failed) return;
      this.failed = true;
    }
    this.emit('error', { message, fatal, cause, decode });
    if (fatal) this.setState({ loading: false }, true);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.pendingStateFlush !== null) {
      this.cancelFlush(this.pendingStateFlush);
      this.pendingStateFlush = null;
    }
    this.onDestroy();
    this.listeners.clear();
    this.container = null;
  }

  protected abstract onDestroy(): void;
}
