import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAppColors, useResolvedAppThemeMode } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import { SCENE_INK, sceneLookFor } from '@/scene/scene-look';

const SIZES = [
  { size: '2x2', columns: 2, rows: 2, name: 'widgetSizeCompact' },
  { size: '2x3', columns: 2, rows: 3, name: 'widgetSizeTall' },
  { size: '3x3', columns: 3, rows: 3, name: 'widgetSizeLarge' },
] as const;
/** A home screen cell in the pictures. */
const CELL = { width: 30, height: 36 };

/** The sizes of the widget, each drawn as it will stand on the home screen. */
export function WidgetSizeCards({ onPick }: { onPick: (size: (typeof SIZES)[number]['size']) => void }) {
  const colors = useAppColors();
  const { t } = useI18n();

  return (
    <View style={styles.cards}>
      {SIZES.map(({ size, columns, rows, name }) => (
        <Pressable
          key={size}
          accessibilityRole="button"
          accessibilityLabel={`${t(name)}, ${columns} × ${rows}`}
          onPress={() => onPick(size)}
          style={({ pressed }) => [styles.card, pressed && { backgroundColor: colors.panel }]}>
          <View style={styles.stage}>
            <WidgetPicture columns={columns} rows={rows} />
          </View>
          <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{t(name)}</Text>
          <Text style={[styles.cells, { color: colors.textDim }]}>{columns} × {rows}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function WidgetPicture({ columns, rows }: { columns: number; rows: number }) {
  const colors = useAppColors();
  const { tags } = SCENE_INK[sceneLookFor(useResolvedAppThemeMode())];
  const line = (width: number | `${number}%`, height: number, color: string) =>
    <View style={{ width, height, borderRadius: height / 2, backgroundColor: color }} />;
  const departure = (index: number) => (
    <View key={index} style={styles.departure}>
      {line(13, 7, tags[index % 2])}
      {line(16, 5, colors.text)}
      {columns > 2 ? <View style={styles.countdown}>{line(14, 4, colors.textFaint)}</View> : null}
    </View>
  );

  return (
    <View
      importantForAccessibility="no-hide-descendants"
      style={[styles.widget, {
        width: columns * CELL.width, height: rows * CELL.height,
        backgroundColor: colors.bg, borderColor: colors.border,
      }]}>
      <View style={styles.top}>
        <View style={styles.titles}>
          {line('75%', 6, colors.text)}
          {line('55%', 3, colors.textFaint)}
        </View>
        <View style={[styles.swap, { backgroundColor: colors.surfaceHigh }]} />
      </View>
      <View style={[styles.next, { backgroundColor: colors.surfaceHigh }]}>
        <View style={styles.departure}>
          {line(13, 7, tags[0])}
          {line(22, 8, colors.text)}
        </View>
      </View>
      {Array.from({ length: rows === 2 ? 1 : 3 }, (_, index) => departure(index + 1))}
    </View>
  );
}

const styles = StyleSheet.create({
  cards: { flexDirection: 'row', padding: 8, gap: 4 },
  card: { flex: 1, minWidth: 0, alignItems: 'center', borderRadius: 14, paddingTop: 12, paddingBottom: 10 },
  stage: { height: 3 * CELL.height, justifyContent: 'flex-end', marginBottom: 10 },
  name: { fontSize: 14, lineHeight: 19, fontWeight: '700' },
  cells: { fontSize: 12, lineHeight: 17 },
  widget: { borderRadius: 12, borderWidth: 1, padding: 6, gap: 4 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  titles: { flex: 1, gap: 3 },
  swap: { width: 11, height: 11, borderRadius: 6 },
  next: { borderRadius: 6, paddingHorizontal: 4, paddingVertical: 6 },
  departure: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 10 },
  countdown: { marginLeft: 'auto', marginRight: 4 },
});
