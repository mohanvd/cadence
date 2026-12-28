import { formatLanguage } from './format.ts';
import { nameOf, stemOf } from './identity.ts';
import { fold } from './search.ts';

/** A subtitle file found in the film's folder. */
export interface SubtitleBeside {
  path: string;
  /** Its language, or the rest of its name where that says nothing about one. */
  name: string;
  kind: string;
}

/** What a file's name says about its lines, besides their language. */
const KINDS: Record<string, string> = {
  forced: 'signs only',
  signs: 'signs only',
  sdh: 'with sounds',
  cc: 'with sounds',
};
const NOTHING = new Set(['sub', 'subs', 'subtitle', 'subtitles', 'default', 'full', 'und']);

/** Languages that names spell out, in English, in Arabic or in the language itself. */
const SPELT_OUT = [
  'ar', 'en', 'fr', 'de', 'es', 'it', 'pt', 'nl', 'tr', 'fa', 'ur', 'he', 'ru', 'uk', 'pl', 'cs',
  'ro', 'hu', 'el', 'sv', 'da', 'nb', 'fi', 'hi', 'id', 'ms', 'th', 'vi', 'zh', 'ja', 'ko',
];

/** Folded, and without what Arabic adds: "عربي", "عربية" and "العربية" are one word. */
const bare = (word: string): string => fold(word).replace(/^ال/, '').replace(/ه$/, '');

let spelt: Map<string, string> | null = null;

function speltOut(word: string): string | undefined {
  if (!spelt) {
    spelt = new Map();
    for (const code of SPELT_OUT) {
      for (const locale of ['en', 'ar', code]) {
        spelt.set(bare(new Intl.DisplayNames(locale, { type: 'language' }).of(code) ?? ''), code);
      }
    }
  }
  return spelt.get(bare(word));
}

/** The language a word stands for: `ar`, `eng`, `pt-BR`, "English", "عربي". */
function languageOf(word: string): string | undefined {
  if (/^[a-z]{2,3}(-([a-z]{4}|[a-z]{2}|\d{3}))?$/i.test(word)) {
    try {
      const known = new Intl.DisplayNames('en', { type: 'language', fallback: 'none' });
      if (known.of(word)) return word;
    } catch {
      // Not a tag at all.
    }
  }
  return speltOut(word);
}

/**
 * Read the part of a subtitle file's name that follows the film's.
 *
 * The language is the last word that is not about something else, which is
 * where every convention puts it: "ar", "en.forced", "2_English".
 */
export function readSuffix(suffix: string): { language?: string; kind?: string } {
  const words = suffix
    .replace(/(^|[^a-z])([a-z]{2,3})_([A-Z]{2})(?![A-Za-z])/g, '$1$2-$3')
    .split(/[.\s_()[\]]+/)
    .flatMap((word) => (languageOf(word) ? [word] : word.split('-')))
    .filter(Boolean);

  let kind: string | undefined;
  while (words.length > 0) {
    const word = words.pop()!;
    const plain = word.toLowerCase();
    if (KINDS[plain]) kind = KINDS[plain];
    // Hindi on its own, and "hearing impaired" after another language.
    else if (plain === 'hi' && words.length > 0 && languageOf(words.at(-1)!)) kind = KINDS.sdh;
    else if (!NOTHING.has(plain) && !/^\d{1,2}$/.test(plain)) {
      const language = languageOf(word);
      return { ...(language && { language }), ...(kind && { kind }) };
    }
  }
  return kind ? { kind } : {};
}

/** Subtitle files as the panel lists them: by language, and those that name none last. */
export function describeBeside(film: string, files: readonly string[]): SubtitleBeside[] {
  const after = stemOf(film).length;
  const read = files.map((path) => {
    const { language, kind = 'in the folder' } = readSuffix(stemOf(path).slice(after));
    return { path, language: language && formatLanguage(language), kind };
  });

  return read
    .map(({ path, language, kind }) => {
      // Two in one language are told apart by what is left of their names.
      const rest = nameOf(path).slice(after).replace(/^[.\s_-]+/, '');
      const alone = read.filter((one) => one.language === language && one.kind === kind).length === 1;
      const name = !language
        ? stemOf(path).length === after ? nameOf(path) : rest
        : alone ? language : `${language}, ${rest}`;
      return { path, name, kind, language };
    })
    .sort((a, b) =>
      a.language && b.language
        ? a.language.localeCompare(b.language)
        : Number(!a.language) - Number(!b.language),
    )
    .map(({ path, name, kind }) => ({ path, name, kind }));
}
