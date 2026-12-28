import { create } from 'zustand';

/**
 * User-facing appearance settings.
 *
 * These write CSS custom properties onto the document root rather than being
 * threaded through components as props. That is why the roles in
 * `styles/brand-tokens.css` are variables: one assignment re-colours the
 * player, the library and every menu at once, including the parts rendered
 * into portals that a React context would not reach.
 *
 * Bone and Midnight are the tokens as they ship, so choosing them writes
 * nothing. The rest are authored in OKLCH, where a hue rotation keeps
 * lightness and chroma constant, so every accent reads with the same weight.
 */

export interface AccentOption {
  id: string;
  label: string;
  /** Hue and chroma in OKLCH; the lightness is fixed across the set. Absent
      for Bone, which is the accent the tokens already carry. */
  tint?: { hue: number; chroma: number };
}

export const ACCENTS: readonly AccentOption[] = [
  /* Cadence's own, and first because it is the default. See brand/README.md. */
  { id: 'bone', label: 'Bone' },
  { id: 'ember', label: 'Ember', tint: { hue: 45, chroma: 0.17 } },
  { id: 'blue', label: 'Blue', tint: { hue: 250, chroma: 0.17 } },
  { id: 'violet', label: 'Violet', tint: { hue: 292, chroma: 0.17 } },
  { id: 'magenta', label: 'Magenta', tint: { hue: 340, chroma: 0.17 } },
  { id: 'amber', label: 'Amber', tint: { hue: 75, chroma: 0.16 } },
  { id: 'green', label: 'Green', tint: { hue: 155, chroma: 0.16 } },
  { id: 'cyan', label: 'Cyan', tint: { hue: 205, chroma: 0.14 } },
];

export interface ThemeOption {
  id: string;
  label: string;
  hint: string;
  /** The surface roles this background replaces. Absent for Midnight, which is
      the one the tokens already carry. */
  roles?: Readonly<Record<string, string>>;
}

/** The neutral of the ink ramp, at any lightness. */
const ink = (lightness: number) => `oklch(${lightness} 0.005 265)`;

export const THEMES: readonly ThemeOption[] = [
  { id: 'midnight', label: 'Midnight', hint: 'The default near-black' },
  {
    id: 'black',
    label: 'True black',
    hint: 'Saves power on OLED',
    roles: {
      '--cd-bg': '#000000',
      '--cd-surface-1': ink(0.145),
      '--cd-transport': ink(0.165),
      '--cd-surface-2': ink(0.185),
      '--cd-hover': ink(0.2),
      '--cd-selected': ink(0.24),
      '--cd-surface-3': ink(0.25),
      '--cd-line': ink(0.25),
      '--cd-line-strong': ink(0.32),
    },
  },
  {
    id: 'slate',
    label: 'Slate',
    hint: 'Lifted, easier in daylight',
    roles: {
      '--cd-bg': ink(0.215),
      '--cd-surface-1': ink(0.235),
      '--cd-transport': ink(0.253),
      '--cd-surface-2': ink(0.266),
      '--cd-hover': ink(0.274),
      '--cd-selected': ink(0.305),
      '--cd-surface-3': ink(0.317),
      '--cd-line': ink(0.317),
      '--cd-line-strong': ink(0.375),
      // Lifted with the ground, to stay at 4.5:1 on a selected row.
      '--cd-text-subtle': ink(0.7),
    },
  },
];

/** Control-bar scale. Touch screens and TVs want the roomier one. */
export const DENSITIES = [
  { id: 'comfortable', label: 'Comfortable', scale: 1 },
  { id: 'compact', label: 'Compact', scale: 0.9 },
  { id: 'large', label: 'Large', scale: 1.15 },
] as const;

export type DensityId = (typeof DENSITIES)[number]['id'];

export interface AppearanceState {
  accentId: string;
  themeId: string;
  densityId: DensityId;
  /** Take a colour from the sleeve of what is playing. */
  liveColour: boolean;
  setAccent: (id: string) => void;
  setTheme: (id: string) => void;
  setDensity: (id: DensityId) => void;
  setLiveColour: (on: boolean) => void;
  reset: () => void;
}

const STORAGE_KEY = 'cadence-appearance';

const DEFAULTS = {
  accentId: 'bone',
  themeId: 'midnight',
  densityId: 'comfortable' as DensityId,
  liveColour: true,
};

function load(): typeof DEFAULTS {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<typeof DEFAULTS>;
    return {
      // Validated against the current option lists, not trusted: a value saved
      // by an older build may name an accent that no longer exists, and an
      // unknown id would otherwise render the accent variable invalid and take
      // every focus ring and playhead with it.
      accentId: ACCENTS.some((a) => a.id === parsed.accentId)
        ? parsed.accentId!
        : DEFAULTS.accentId,
      themeId: THEMES.some((t) => t.id === parsed.themeId)
        ? parsed.themeId!
        : DEFAULTS.themeId,
      densityId: DENSITIES.some((d) => d.id === parsed.densityId)
        ? (parsed.densityId as DensityId)
        : DEFAULTS.densityId,
      liveColour: parsed.liveColour !== false,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

function persist(state: typeof DEFAULTS): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* Private browsing; the choice just won't outlive the session. */
  }
}

/** The accent roles for a tint, each a step of lightness from the last. */
function accentRoles({ tint }: AccentOption): Record<string, string> {
  if (!tint) return {};
  const at = (lightness: number, alpha = '') => `oklch(${lightness} ${tint.chroma} ${tint.hue}${alpha})`;
  return {
    '--cd-accent': at(0.72),
    '--cd-accent-hover': at(0.78),
    '--cd-accent-pressed': at(0.64),
    '--cd-accent-text': at(0.78),
    '--cd-accent-soft': at(0.72, ' / 0.14'),
    '--cd-accent-ring': at(0.72),
  };
}

/** Every role a choice can replace, so that going back to the shipped look
    takes away what the last choice wrote. */
const REPLACEABLE = new Set([
  ...ACCENTS.flatMap((accent) => Object.keys(accentRoles(accent))),
  ...THEMES.flatMap((theme) => Object.keys(theme.roles ?? {})),
]);

/** Push the current selection onto the document root. */
export function applyAppearance(state: typeof DEFAULTS): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  const accent = ACCENTS.find((a) => a.id === state.accentId) ?? ACCENTS[0]!;
  const theme = THEMES.find((t) => t.id === state.themeId) ?? THEMES[0]!;
  const roles: Record<string, string> = { ...theme.roles, ...accentRoles(accent) };
  for (const role of REPLACEABLE) {
    const value = roles[role];
    if (value) root.style.setProperty(role, value);
    else root.style.removeProperty(role);
  }

  const density = DENSITIES.find((d) => d.id === state.densityId) ?? DENSITIES[0];
  root.style.setProperty('--control-scale', String(density.scale));
}

export const useAppearanceStore = create<AppearanceState>((set, get) => {
  const initial = load();
  applyAppearance(initial);

  const commit = (patch: Partial<typeof DEFAULTS>) => {
    const next = { ...pick(get()), ...patch };
    applyAppearance(next);
    persist(next);
    set(patch);
  };

  return {
    ...initial,
    setAccent: (accentId) => commit({ accentId }),
    setTheme: (themeId) => commit({ themeId }),
    setDensity: (densityId) => commit({ densityId }),
    setLiveColour: (liveColour) => commit({ liveColour }),
    reset: () => commit({ ...DEFAULTS }),
  };
});

function pick(state: AppearanceState): typeof DEFAULTS {
  return {
    accentId: state.accentId,
    themeId: state.themeId,
    densityId: state.densityId,
    liveColour: state.liveColour,
  };
}

/**
 * Apply the saved appearance before the first render.
 *
 * Called from the entry point rather than left to whichever component happens
 * to import the store first. That component is inside the player, so the home
 * screen would otherwise paint in the default theme until a file was opened.
 */
export function initAppearance(): void {
  applyAppearance(pick(useAppearanceStore.getState()));
}

/** Swatch colour for the picker, so the UI never rebuilds the OKLCH string. */
export function accentSwatch({ tint }: AccentOption): string {
  return tint ? `oklch(0.72 ${tint.chroma} ${tint.hue})` : 'var(--cd-bone)';
}
