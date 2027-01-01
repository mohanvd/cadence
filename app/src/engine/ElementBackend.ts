import { audioChain, EQ_BANDS } from './audioChain';
import { BaseBackend } from './BaseBackend';
import type { PictureLook } from './types';

/**
 * What the two backends that play in a `<video>` element have in common: the
 * picture, the sound and the clock are the element's, and so is everything that
 * is done to them.
 */
export abstract class ElementBackend extends BaseBackend {
  /** Scripts and pictures go over the element, which will not draw either. */
  readonly drawsSubtitles = false;

  protected video: HTMLVideoElement | null = null;

  now(): number {
    return this.video?.currentTime ?? 0;
  }

  /** The compositor does all of it, so it costs nothing to change. */
  setLook({ fit, zoom, x, y, brightness, contrast, saturation, hue }: PictureLook): void {
    const style = this.video?.style;
    if (!style) return;
    // Over the `object-contain` the element is built with.
    style.objectFit = fit;
    style.transformOrigin = 'center center';
    style.transform = zoom > 1 ? `scale(${zoom}) translate(${x}%, ${y}%)` : '';
    style.filter = [
      brightness !== 100 && `brightness(${brightness}%)`,
      contrast !== 100 && `contrast(${contrast}%)`,
      saturation !== 100 && `saturate(${saturation}%)`,
      hue !== 0 && `hue-rotate(${hue}deg)`,
    ]
      .filter(Boolean)
      .join(' ');
  }

  setLoop(on: boolean): void {
    if (this.video) this.video.loop = on;
  }

  async setEqualizer(bands: readonly number[] | null): Promise<boolean> {
    // Flat rather than taken out: the graph cannot be, and flat is off.
    if (bands && !(await audioChain.ensure())) return false;
    EQ_BANDS.forEach((_, index) => audioChain.setEqGain(index, bands?.[index] ?? 0));
    return true;
  }

  async capture(): Promise<boolean> {
    const { captureScreenshot } = await import('../utils/screenshot');
    if (!this.video?.videoWidth) return false;
    if (!captureScreenshot(this.video)) throw new Error('A video played from a link cannot be captured');
    return true;
  }

  showSubtitle(): void {}
  setSubtitleView(): void {}

  /**
   * Keep the browser from drawing subtitles of its own. It finds the ones inside
   * an MP4 and can switch them on by itself, and every line would be there twice.
   */
  protected readonly hideOwnSubtitles = (): void => {
    for (const track of Array.from(this.video?.textTracks ?? [])) track.mode = 'disabled';
  };

  getVideoElement(): HTMLVideoElement | null {
    return this.video;
  }
}
