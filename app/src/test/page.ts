import { registerHooks } from 'node:module';

/**
 * Enough of a webview to run the playback code in a test.
 *
 * Nothing here decodes anything. The element, the Media Source and the shell do
 * what a test tells them to, and the store and the backends under test are the
 * real ones. Import this first, and the code under test with `await import`.
 */

const SRC = new URL('../', import.meta.url);

registerHooks({
  resolve(specifier, context, next) {
    // The shell, whose real module asks Vite and Tauri for things.
    if (specifier === '@/desktop') return next('./desktop.ts', { ...context, parentURL: import.meta.url });
    const ours = context.parentURL?.startsWith(SRC.href);
    const path = specifier.startsWith('@/')
      ? new URL(specifier.slice(2), SRC).href
      : ours && specifier.startsWith('.')
        ? new URL(specifier, context.parentURL).href
        : null;
    // Vite finds the extension by itself, and Node does not.
    return next(path === null ? specifier : path.endsWith('.ts') ? path : `${path}.ts`, context);
  },
});

type Range = [from: number, to: number];

const rangesOf = (ranges: Range[]) => ({
  length: ranges.length,
  start: (i: number) => ranges[i]![0],
  end: (i: number) => ranges[i]![1],
});

/** What the webview and the shell will do next. A test changes these. */
export const page = {
  /** Every element made, newest last. */
  videos: [] as Video[],
  /** Called when an element is given an address of a file to play. */
  onFile: (_video: Video): void => {},
  /** Whether Media Source takes what it is told is coming. */
  accepts: (_mime: string): boolean => true,
  /** What a stream asked for from `start` carries before it stops. */
  stream: (start: number): Range => [start, start + 10],
  /** Where each stream asked for began. */
  asked: [] as number[],
  /** How many streams were declared finished. */
  finished: 0,
};

export class Video extends EventTarget {
  paused = true;
  seeking = false;
  duration = NaN;
  currentTime = 0;
  volume = 1;
  muted = false;
  playbackRate = 1;
  defaultPlaybackRate = 1;
  error: { code: number; message: string } | null = null;
  ranges: Range[] = [];
  /** How many times it was asked to play. */
  played = 0;
  private address = '';

  get buffered() {
    return rangesOf(this.ranges);
  }
  get src() {
    return this.address;
  }
  set src(next: string) {
    this.address = next;
    this.ranges = [];
    this.currentTime = 0;
    sources.get(next)?.open(this);
  }

  say(name: string): void {
    this.dispatchEvent(new Event(name));
  }
  refuse(code: number, message = ''): void {
    this.error = { code, message };
    this.say('error');
  }
  load(): void {
    if (this.address) setTimeout(() => page.onFile(this));
  }
  play(): Promise<void> {
    this.played += 1;
    this.paused = false;
    this.say('play');
    return Promise.resolve();
  }
  pause(): void {
    this.paused = true;
    this.say('pause');
  }
  canPlayType(): string {
    return 'probably';
  }
  setAttribute(): void {}
  removeAttribute(): void {
    this.address = '';
  }
  remove(): void {}
}

class Buffered extends EventTarget {
  updating = false;
  private readonly video: Video;

  constructor(video: Video) {
    super();
    this.video = video;
  }
  get buffered() {
    return this.video.buffered;
  }
  appendBuffer(chunk: Uint8Array): void {
    this.video.ranges = [JSON.parse(new TextDecoder().decode(chunk)) as Range];
    setTimeout(() => this.dispatchEvent(new Event('updateend')));
  }
}

class Source extends EventTarget {
  static isTypeSupported = (mime: string): boolean => page.accepts(mime);
  readyState = 'closed';
  duration = NaN;
  private video: Video | null = null;

  open(video: Video): void {
    this.video = video;
    setTimeout(() => {
      this.readyState = 'open';
      this.dispatchEvent(new Event('sourceopen'));
    });
  }
  addSourceBuffer = () => new Buffered(this.video!);
  endOfStream(): void {
    this.readyState = 'ended';
    page.finished += 1;
  }
}

const sources = new Map<string, Source>();

URL.createObjectURL = (source: unknown) => {
  const address = `blob:${sources.size}`;
  sources.set(address, source as Source);
  return address;
};

const kept = new Map<string, string>();

Object.assign(globalThis, {
  window: globalThis,
  document: {
    hidden: false,
    documentElement: { dataset: {} },
    createElement: () => {
      const video = new Video();
      page.videos.push(video);
      return video;
    },
  },
  ResizeObserver: class {
    observe(): void {}
    disconnect(): void {}
  },
  MediaSource: Source,
  MediaError: { MEDIA_ERR_DECODE: 3, MEDIA_ERR_SRC_NOT_SUPPORTED: 4 },
  requestAnimationFrame: (run: () => void) => setTimeout(run),
  cancelAnimationFrame: clearTimeout,
  devicePixelRatio: 1,
  innerWidth: 1280,
  innerHeight: 760,
  addEventListener() {},
  removeEventListener() {},
  fetch: (address: string) => {
    const start = Number(address);
    page.asked.push(start);
    return Promise.resolve(new Response(JSON.stringify(page.stream(start))));
  },
});
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
    removeItem: (key: string) => kept.delete(key),
  },
});

/** Where the picture goes. */
export const container = {
  appendChild() {},
  getBoundingClientRect: () => ({ left: 0, top: 0, right: 1280, bottom: 760, width: 1280, height: 760 }),
} as unknown as HTMLElement;

/** Wait until something is so, or say what was being waited for. */
export async function until(what: string, so: () => boolean): Promise<void> {
  for (let waited = 0; waited < 3000; waited += 10) {
    if (so()) return;
    await new Promise((done) => setTimeout(done, 10));
  }
  throw new Error(`waited for ${what}`);
}
