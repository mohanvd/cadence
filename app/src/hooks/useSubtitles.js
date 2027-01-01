import { useState, useCallback, useRef, useEffect } from 'react';
import { decodeSubtitle, srtToVtt } from '../utils/subtitles';
import { readCues } from '../lib/cues';
import { DEFAULT_SUBTITLE_STYLE as DEFAULT_STYLE, SUBTITLE_OPTIONS } from '../lib/subtitleStyle';
import { useSettings } from '../store/settingsStore';
import {
  subtitleTrack,
  scriptSubtitleTrack,
  pictureSubtitleTrack,
  installedFonts,
  toPlayableUrl,
} from '@/desktop';

/* The style lives in the settings store, so the one the Settings screen shows
   and the one on screen over a film are the same style. The values it may take
   are in lib/subtitleStyle, and are re-exported here for the menus that have
   always read them from this module. */
export { SUBTITLE_OPTIONS };

/** What a file's name says is inside it. */
const extensionOf = (path) => path.split('.').pop()?.toLowerCase();

/**
 * @param {import('@/engine/types').PlaybackEngine|null} engine The one playing
 *   this film. Another can take it over half way, and may not draw what this one
 *   does.
 */
export function useSubtitles(engine) {
  /**
   * The lines of a track that is words.
   *
   * Never set at the same time as the three below. A track is words, which the
   * page draws in the viewer's style, or a script, or pictures, and those two are
   * drawn by the engine where it can and over the element where it cannot.
   */
  const [cues, setCues] = useState(null);
  /**
   * What the engine is drawing, and how to get the same thing another way.
   *
   * @type {[{ from: import('@/engine/types').DrawnSubtitle, again: () => void } | null, Function]}
   */
  const [drawn, setDrawn] = useState(null);
  const [label, setLabel] = useState('Subtitles');
  const [enabled, setEnabled] = useState(false);
  const [offset, setOffset] = useState(0); // in seconds
  const style = useSettings((s) => s.subtitleStyle);
  /**
   * Where the showing cues came from: `'file'` for one opened from disk, the
   * path of one found beside the film, or a demuxer stream index for one lifted
   * out of the video itself. Null when nothing is loaded.
   *
   * The menu needs it to mark which entry is on. Deriving that from the label
   * would work until two tracks in a film share a name, which is exactly what
   * an English track and an English SDH track usually do.
   */
  const [sourceId, setSourceId] = useState(null);
  /**
   * Which track is being lifted out of the container, or null.
   *
   * Separate from `sourceId`, and it has to be: `sourceId` names the track on
   * screen, and does not become the new one until the extraction has finished.
   * Marking the row that is working needs the id of the track that has not
   * arrived yet.
   */
  const [pendingId, setPendingId] = useState(null);

  /**
   * A picture subtitle track, when the chosen one is pictures.
   *
   * Only for an engine that does not draw them itself. The overlay walks the list.
   *
   * @type {[import('@/desktop').PictureTrack | null, Function]}
   */
  const [pictures, setPictures] = useState(null);

  /**
   * A script track, when the chosen one is ASS or SSA.
   *
   * Only for an engine that does not draw them itself.
   *
   * @type {[import('@/desktop').SubtitleScript | null, Function]}
   */
  const [script, setScript] = useState(null);
  /**
   * Bumped on every load. An extraction that was in flight when the viewer
   * chose a different track checks this before adopting, so the slower of two
   * requests cannot overwrite the one they actually waited for.
   */
  const requestRef = useRef(0);

  const engineRef = useRef(engine);
  engineRef.current = engine;

  /**
   * Put one kind on screen and take the others off it.
   *
   * @param {boolean} [again] The same subtitles brought another way, which stay
   *   as the viewer has them.
   */
  const show = useCallback((next, name, id, again = false) => {
    setCues(next.cues ?? null);
    setPictures(next.pictures ?? null);
    setScript(next.script ?? null);
    setDrawn(next.drawn ?? null);
    setLabel(name);
    setSourceId(id);
    if (again) return;
    setEnabled(true);
    setOffset(0);
  }, []);

  /* A film that libmpv gave up on carries on in the other engine, and so do its
     subtitles. */
  useEffect(() => {
    if (!engine || !drawn) return undefined;
    if (!engine.drawsSubtitles) {
      drawn.again();
      return undefined;
    }
    engine.showSubtitle(drawn.from);
    return () => engine.showSubtitle(null);
  }, [engine, drawn]);

  /**
   * Do something that takes a while and show what comes of it, unless something
   * else was asked for in the meantime.
   *
   * @param {string} id What the menu marks as on its way.
   * @param {() => Promise<object>} load
   * @param {boolean} [again] See `show`.
   * @returns {Promise<{ ok: boolean, error?: string }>}
   */
  const bring = useCallback(
    async (id, name, load, again) => {
      requestRef.current += 1;
      const request = requestRef.current;
      setPendingId(id);
      try {
        const next = await load();
        // A slower one must not land on top of a faster one the viewer chose
        // afterwards, and neither may land at all once the file is closed.
        if (request !== requestRef.current) return { ok: false };
        show(next, name, id, again);
        return { ok: true };
      } catch (err) {
        if (request !== requestRef.current) return { ok: false };
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      } finally {
        if (request === requestRef.current) setPendingId(null);
      }
    },
    [show]
  );

  /**
   * Show a track of words from inside the film.
   *
   * Lifting it out is a pass over the container, so it is seconds on a large
   * film rather than instant, and `pendingId` is what lets the menu say so.
   *
   * @param {string} path The film.
   * @param {number} index Demuxer stream index of the subtitle track.
   * @param {string} name Shown in the menu.
   */
  const loadEmbedded = useCallback(
    (path, index, name) =>
      bring(String(index), name, async () => ({ cues: await readCues(await subtitleTrack(path, index)) })),
    [bring]
  );

  /**
   * Show a track that draws itself: a script, or the pictures a disc carries.
   *
   * ASS says where each line sits, in what face, at what angle and in what
   * colour, and a Blu-ray's lines were drawn when the disc was made. Neither is
   * converted, because what a conversion keeps is the words and little else.
   *
   * @param {string} path The film.
   * @param {number} index Demuxer stream index of the subtitle track.
   * @param {string} name Shown in the menu.
   * @param {'script'|'pictures'} kind
   */
  const loadDrawn = useCallback(
    (path, index, name, kind, again) => {
      const load = async () => {
        if (engineRef.current?.drawsSubtitles) {
          return { drawn: { from: { stream: String(index) }, again: () => void loadDrawn(path, index, name, kind, true) } };
        }
        return kind === 'script'
          ? { script: await scriptSubtitleTrack(path, index) }
          : { pictures: await pictureSubtitleTrack(path, index) };
      };
      return bring(String(index), name, load, again);
    },
    [bring]
  );

  /**
   * Show a subtitle file.
   *
   * @param {string} path
   * @param {string} name Shown in the menu.
   * @param {string} [id] `'file'` for one the viewer brought. One found beside
   *   the film goes by its path.
   */
  const loadFile = useCallback(
    (path, name, id = path, kept = false) => {
      const again = () => void loadFile(path, name, id, true);
      const load = async () => {
        const ext = extensionOf(path);
        const draws = engineRef.current?.drawsSubtitles;
        if (ext === 'sup') {
          // Pictures, with no letters in them to have an encoding.
          return draws
            ? { drawn: { from: { path, encoding: 'utf-8' }, again } }
            : { pictures: await pictureSubtitleTrack(path, 0) };
        }

        const read = await fetch(toPlayableUrl(path))
          .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject()))
          .catch(() => {
            throw new Error('That file could not be read');
          });
        const { text, encoding } = decodeSubtitle(read);
        if (ext === 'ass' || ext === 'ssa') {
          return draws
            ? { drawn: { from: { path, encoding }, again } }
            : { script: { text, fonts: [], installed: await installedFonts() } };
        }
        return { cues: await readCues(ext === 'srt' ? srtToVtt(text) : text) };
      };
      return bring(id, name, load, kept);
    },
    [bring]
  );

  const changeOffset = useCallback((delta) => setOffset((by) => by + delta), []);

  const changeStyle = useCallback((key, value) => {
    const { subtitleStyle, set } = useSettings.getState();
    set({ subtitleStyle: { ...subtitleStyle, [key]: value } });
  }, []);

  const resetStyle = useCallback(() => {
    useSettings.getState().set({ subtitleStyle: { ...DEFAULT_STYLE } });
  }, []);

  const hasSubtitles = !!cues || !!pictures || !!script || !!drawn;

  const toggle = useCallback(() => {
    if (hasSubtitles) setEnabled((v) => !v);
  }, [hasSubtitles]);

  const clear = useCallback(() => {
    // Bumped so an extraction still running is disowned rather than adopted
    // into the file that replaced the one it was asked for.
    requestRef.current += 1;
    show({}, 'Subtitles', null);
    setPendingId(null);
    setEnabled(false);
  }, [show]);

  return {
    cues,
    label,
    sourceId,
    pendingId,
    loading: pendingId !== null,
    enabled,
    pictures,
    script,
    /** They say themselves how they look. */
    drawnAlready: !!pictures || !!script || !!drawn,
    hasSubtitles,
    offset,
    style,
    loadFile,
    loadEmbedded,
    loadDrawn,
    toggle,
    clear,
    changeOffset,
    changeStyle,
    resetStyle,
    isStyleDefault: Object.keys(DEFAULT_STYLE).every((key) => style[key] === DEFAULT_STYLE[key]),
  };
}
