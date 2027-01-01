import type { ResolvedLanguage } from '@/i18n/languages';

/** The buses are laid around this moment, see simulation.ts. */
export const OPENED_AT = Date.now();

/** The page around the demo says which language it is in. Anything else in the address means nothing. */
export function languageIn(search: string): ResolvedLanguage | null {
  const lang = new URLSearchParams(search).get('lang');
  return lang === 'en' || lang === 'ka' || lang === 'ru' ? lang : null;
}

/** Opened by itself, the demo speaks the browser's language. */
export function demoLanguage(search: string, preferred: readonly string[]): ResolvedLanguage {
  const known = preferred.map(code => languageIn(`lang=${code.slice(0, 2).toLowerCase()}`));
  return languageIn(search) ?? known.find(code => code != null) ?? 'en';
}
