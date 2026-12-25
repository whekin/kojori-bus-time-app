/**
 * The themes one can pick in the settings: backgrounds, cards, borders, text and the accent.
 * What a colour says (a route, live, late, broken) is the same in all of them, see `SIGNS` in theme.ts.
 * The steps between surfaces are the same too, so every screen keeps its depth.
 */
export type ThemeChrome = Record<
  | 'bg' | 'surface' | 'surfaceHigh' | 'surfaceRaised' | 'panel' | 'panelHigh'
  | 'border' | 'borderStrong' | 'text' | 'textDim' | 'textFaint' | 'primary',
  string
>;

export const THEME_IDS = ['mist', 'hillside', 'river', 'pines', 'saperavi', 'coal'] as const;
export type AppThemeId = (typeof THEME_IDS)[number];
/** What the system draws before the app starts wears it too: app.json, public/manifest.webmanifest, +html.tsx, the widget's colors.xml. */
export const DEFAULT_THEME: AppThemeId = 'mist';

/** Until 2.0 there were four palettes. Those who had picked another than the first get the theme closest to it. */
const AFTER_PALETTE = new Map<unknown, AppThemeId>([['brakeDust', 'hillside'], ['woodlandParty', 'hillside'], ['sorbetStatic', 'saperavi']]);
export const themeAfterPalette = (palette: unknown): AppThemeId => AFTER_PALETTE.get(palette) ?? DEFAULT_THEME;

export const THEMES: Record<AppThemeId, Record<'light' | 'dark', ThemeChrome>> = {
  // Cool and quiet, so the colours on the screen are those of the map and the routes.
  mist: {
    light: {
      bg: '#F2F6F8', surface: '#FCFDFE', surfaceHigh: '#E7EEF1', surfaceRaised: '#D8E1E5',
      panel: '#EDF2F5', panelHigh: '#E0E8EB', border: '#D5DDE1', borderStrong: '#B8C3C8',
      text: '#202E33', textDim: '#4A585D', textFaint: '#606D72', primary: '#1666AA',
    },
    dark: {
      bg: '#10171B', surface: '#1E262B', surfaceHigh: '#273136', surfaceRaised: '#343D44',
      panel: '#161E23', panelHigh: '#222B30', border: '#394349', borderStrong: '#535E65',
      text: '#EDF1F3', textDim: '#C2C8CC', textFaint: '#9EA6AB', primary: '#75C4FA',
    },
  },
  // The first look of Gzaap 2.0: paper and pine by day, dusk with lit windows in the dark.
  hillside: {
    light: {
      bg: '#FBF6EA', surface: '#FFFDF7', surfaceHigh: '#F3ECDB', surfaceRaised: '#E9DFC9',
      panel: '#F7F0E0', panelHigh: '#EFE6D2', border: '#E3DAC5', borderStrong: '#CBBFA3',
      text: '#143F38', textDim: '#46645C', textFaint: '#5B7269', primary: '#C63E21',
    },
    dark: {
      bg: '#171C33', surface: '#222846', surfaceHigh: '#2B3257', surfaceRaised: '#363E66',
      panel: '#1B2140', panelHigh: '#252C4E', border: '#3A4168', borderStrong: '#545C88',
      text: '#F6EAD9', textDim: '#C6C2CE', textFaint: '#A0A1BC', primary: '#FF8A68',
    },
  },
  // The Mtkvari.
  river: {
    light: {
      bg: '#F0F7FD', surface: '#FCFDFE', surfaceHigh: '#E4EEF8', surfaceRaised: '#D4E1F0',
      panel: '#EAF2FB', panelHigh: '#DCE8F4', border: '#D0DDEA', borderStrong: '#B2C3D5',
      text: '#182D42', textDim: '#44576C', textFaint: '#5A6C80', primary: '#1E59CD',
    },
    dark: {
      bg: '#091629', surface: '#15253C', surfaceHigh: '#1E2F49', surfaceRaised: '#2A3C58',
      panel: '#0F1D32', panelHigh: '#192A42', border: '#2F425E', borderStrong: '#475D7D',
      text: '#E9F1FC', textDim: '#BCC8DB', textFaint: '#95A6BE', primary: '#91C1FF',
    },
  },
  // The woods around Kojori.
  pines: {
    light: {
      bg: '#F1F8F3', surface: '#FBFEFC', surfaceHigh: '#E4F0E8', surfaceRaised: '#D5E4D9',
      panel: '#EAF4ED', panelHigh: '#DDEBE1', border: '#D1E0D5', borderStrong: '#B3C7B9',
      text: '#183222', textDim: '#455C4C', textFaint: '#5B7162', primary: '#006943',
    },
    dark: {
      bg: '#091A14', surface: '#152922', surfaceHigh: '#1E342C', surfaceRaised: '#294239',
      panel: '#0E211B', panelHigh: '#192E27', border: '#2F473E', borderStrong: '#486359',
      text: '#EAF2EF', textDim: '#BCCBC5', textFaint: '#96AAA2', primary: '#7BE9A5',
    },
  },
  // Red wine.
  saperavi: {
    light: {
      bg: '#FBF3F5', surface: '#FEFDFD', surfaceHigh: '#F6E9EB', surfaceRaised: '#ECDADE',
      panel: '#F9EEF0', panelHigh: '#F1E2E5', border: '#E7D7DA', borderStrong: '#D0BABF',
      text: '#3C2329', textDim: '#664E53', textFaint: '#7A6368', primary: '#971C49',
    },
    dark: {
      bg: '#210F18', surface: '#331C27', surfaceHigh: '#3F2632', surfaceRaised: '#4E323F',
      panel: '#2A151F', panelHigh: '#39212C', border: '#533744', borderStrong: '#715160',
      text: '#F8EDF1', textDim: '#D4C1C9', textFaint: '#B59DA7', primary: '#FEA6C1',
    },
  },
  // White by day. Truly black at night, which costs an OLED screen nothing.
  coal: {
    light: {
      bg: '#FFFFFF', surface: '#FFFFFF', surfaceHigh: '#EDECEB', surfaceRaised: '#E0DFDE',
      panel: '#F7F7F6', panelHigh: '#E7E6E5', border: '#DCDBDA', borderStrong: '#C1C1BF',
      text: '#2C2B29', textDim: '#565553', textFaint: '#6B6A68', primary: '#262626',
    },
    dark: {
      bg: '#000000', surface: '#141414', surfaceHigh: '#1F1F1E', surfaceRaised: '#2B2B2A',
      panel: '#0B0B0B', panelHigh: '#191918', border: '#2E2E2D', borderStrong: '#4C4C4A',
      text: '#F0F0EF', textDim: '#C7C7C6', textFaint: '#A5A4A3', primary: '#FFC93C',
    },
  },
};
