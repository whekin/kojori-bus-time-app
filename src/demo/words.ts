import type { ResolvedLanguage } from '@/i18n/languages';

export const DEMO_WORDS = {
  en: { mark: 'Demo · sample times', title: 'Gzaap demo', about: 'This is a demo: the buses and times here are made up, and nothing is saved. For real departures, open Gzaap.' },
  ka: { mark: 'დემო · დრო პირობითია', title: 'Gzaap-ის დემო', about: 'ეს დემოა: ავტობუსები და დრო აქ გამოგონილია და არაფერი ინახება. ნამდვილი გასვლებისთვის გახსენი Gzaap.' },
  ru: { mark: 'Демо · время условное', title: 'Демо Gzaap', about: 'Это демо: автобусы и время здесь придуманы, ничего не сохраняется. Настоящие отправления — в самом Gzaap.' },
} as const satisfies Record<ResolvedLanguage, Record<string, string>>;
