/** An input that holds words. A slider and a tick box are inputs too, and do not. */
const WORDS = new Set(['text', 'search', 'url', 'email', 'tel', 'password', 'number']);

export type Field = HTMLInputElement | HTMLTextAreaElement;

/** The text field this is, or null when it is anything else. */
export function fieldOf(target: EventTarget | null): Field | null {
  if (target instanceof HTMLTextAreaElement) return target;
  return target instanceof HTMLInputElement && WORDS.has(target.type) ? target : null;
}
