import { useState, useCallback, useEffect, useMemo } from 'react';
import { EQ_BANDS } from '../engine/audioChain';
import { DEFAULT_EQ_GAINS, useSettings } from '../store/settingsStore';

/**
 * Bass, voice clarity and the rest, as gains for the engine to apply.
 *
 * The filters are not built here. Whichever engine is playing has one chain for
 * the equalizer and the amplifier together, with a limiter at its end, because a
 * band lifted by 8 dB clips exactly like an amplifier does.
 */

const BANDS = EQ_BANDS;

export const EQ_PRESETS = [
  { name: 'Flat', gains: [0, 0, 0, 0, 0] },
  { name: 'Bass Boost', gains: [8, 5, 0, 0, 0] },
  { name: 'Voice Clarity', gains: [-2, 0, 4, 6, 2] },
  { name: 'Treble Boost', gains: [0, 0, 0, 4, 7] },
  { name: 'Cinema', gains: [5, 3, 0, 3, 5] },
  { name: 'Podcast', gains: [-3, 0, 5, 4, 0] },
  { name: 'Loudness', gains: [6, 3, -1, 3, 6] },
];

/*
 * The curve is kept in the settings store rather than here, so that the one
 * the Settings screen shows is the one the player applies. Whether the
 * equalizer is on is not: switching it on routes the audio through Web Audio,
 * which is a step taken per film, from the player.
 */
/** @param {import('@/engine/types').PlaybackEngine|null} engine */
export function useEqualizer(engine) {
  const gains = useSettings((s) => s.eqGains);
  const activePreset = useSettings((s) => s.eqPreset);
  const set = useSettings((s) => s.set);
  const [isEnabled, setIsEnabled] = useState(false);

  const isFlat = useMemo(() => gains.every((g) => g === 0), [gains]);

  /** Apply the stored curve, where this source can take one. */
  const initAudio = useCallback(async () => {
    if (await engine?.setEqualizer(gains)) setIsEnabled(true);
  }, [engine, gains]);

  /* The curve is applied wherever it was changed from, this menu or the
     Settings screen, for as long as the equalizer is on. Off, the bands stay
     flat whatever the curve says. */
  useEffect(() => {
    if (isEnabled) void engine?.setEqualizer(gains);
  }, [engine, gains, isEnabled]);

  const updateGain = useCallback(
    (index, value) => {
      const clamped = Math.max(-12, Math.min(12, value));
      const next = [...useSettings.getState().eqGains];
      next[index] = clamped;
      set({ eqGains: next, eqPreset: null });
    },
    [set],
  );

  const applyPreset = useCallback(
    (preset) => set({ eqGains: [...preset.gains], eqPreset: preset.name }),
    [set],
  );

  const resetEQ = useCallback(
    () => set({ eqGains: [...DEFAULT_EQ_GAINS], eqPreset: 'Flat' }),
    [set],
  );

  // Toggle EQ on/off
  const toggleEQ = useCallback(() => {
    if (!isEnabled) {
      void initAudio();
      return;
    }
    void engine?.setEqualizer(null);
    setIsEnabled(false);
  }, [engine, isEnabled, initAudio]);

  /*
   * Forget that the equalizer was on when the file changes.
   *
   * Every engine starts flat, so a menu still claiming "on" would be describing
   * a curve that is not being applied.
   */
  useEffect(() => {
    if (!engine) return undefined;
    return () => setIsEnabled(false);
  }, [engine]);

  return {
    bands: BANDS,
    gains,
    activePreset,
    isEnabled,
    isFlat,
    initAudio,
    updateGain,
    applyPreset,
    resetEQ,
    toggleEQ,
  };
}
