/** How far ahead a guess may be before it was not a guess but a move. */
const SLACK_S = 0.25;
/** How long to go on without news. Past this something has stopped. */
const SILENCE_S = 1.5;

/**
 * The time in a film between two messages about it.
 *
 * The shell says where the film is ten times a second, and a subtitle that
 * waited for the next of those would be a tenth of a second late. So the time in
 * between is worked out from the last one and the speed.
 *
 * It does not go back unless the film did. A message takes a little longer or a
 * little shorter to arrive, and a clock that followed that would take a line off
 * the screen just after putting it there.
 */
export class Clock {
  private at = 0;
  private told = 0;
  private rate = 0;
  private floor = -Infinity;

  /**
   * @param rate how fast it is going, 0 when it stands still.
   * @param moved the film was sent somewhere, so an earlier time is no mistake.
   */
  tell(at: number, rate: number, moved = false): void {
    const before = this.now();
    this.floor = !moved && rate > 0 && before - at < SLACK_S ? before : -Infinity;
    this.at = at;
    this.rate = rate;
    this.told = performance.now();
  }

  now(): number {
    const since = Math.min((performance.now() - this.told) / 1000, SILENCE_S);
    return Math.max(this.floor, this.at + since * this.rate);
  }
}
