import { StyleSheet, Text, type TextProps } from 'react-native';

import { TripFonts } from '@/constants/theme';
import { useFitWidth } from '@/hooks/use-fit-width';
import { useI18n } from '@/hooks/use-i18n';

/** Text in the app's heading face. Nunito has no Georgian letters, and a system face in their place would come out thin. */
export function Heading({ style, ...props }: TextProps) {
  const line = useFitWidth(props.adjustsFontSizeToFit === true && props.numberOfLines === 1, props.minimumFontScale ?? 0.5);
  return <Text {...props} ref={line} style={[style, useHeadingFace()]} />;
}

/** The face alone, for a heading that is not a plain Text, such as a field the rider types in. */
export function useHeadingFace() {
  const { resolvedLanguage } = useI18n();
  return resolvedLanguage === 'ka' ? styles.georgian : styles.heading;
}

const styles = StyleSheet.create({
  // The weight is in the file: asking for it again makes Android thicken the letters once more.
  heading: { fontFamily: TripFonts.heading, fontWeight: 'normal' },
  georgian: { fontFamily: TripFonts.georgian, fontWeight: 'normal', letterSpacing: 0 },
});
