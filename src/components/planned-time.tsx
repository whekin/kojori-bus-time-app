import { StyleSheet, Text, View } from 'react-native';

import { useAppColors } from '@/hooks/use-app-colors';

/** The timetable's time for a bus that is not keeping to it. */
export function PlannedTime({ time }: { time: string }) {
  const { textFaint } = useAppColors();
  return (
    <View style={styles.box}>
      <Text style={[styles.time, { color: textFaint }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>{time}</Text>
      {/* Android drops `line-through` from a text once it updates, so the line is drawn here. */}
      <View style={[styles.strike, { backgroundColor: textFaint }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexShrink: 0, justifyContent: 'center' },
  time: { fontSize: 15, lineHeight: 20, fontWeight: '500', fontVariant: ['tabular-nums'] },
  strike: { position: 'absolute', left: -1, right: -1, height: 1.5 },
});
