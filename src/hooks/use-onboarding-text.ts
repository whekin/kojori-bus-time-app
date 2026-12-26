import { useI18n } from '@/hooks/use-i18n';
import { onboardingText, type OnboardingText } from '@/i18n/onboarding-texts';

export function useOnboardingText() {
  const { resolvedLanguage } = useI18n();
  return (key: OnboardingText, params?: Record<string, string | number>) => onboardingText(key, resolvedLanguage, params);
}
