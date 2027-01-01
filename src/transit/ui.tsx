import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { StyleSheet, Text, View } from "react-native";

import { alpha, Fonts, type AppColors } from "@/constants/theme";
import { useI18n } from "@/hooks/use-i18n";
import { useAppColors } from "@/hooks/use-app-colors";
import { patternLabel } from "./kojori";
import {
  isMinibus,
  isPlainBus,
  ownBoardings,
  tripAccentIndex,
  tripRouteAccentIndex,
  type Favorite,
  type RouteKind,
  type TransitRoute,
} from "./model";

function accents(colors: AppColors) {
  return [colors.route380, colors.route316, colors.route3, colors.route4];
}

/** A route's accent, distinct from the other routes of `favorite` if given. */
export function routeColor(
  route: RouteKind,
  colors: AppColors,
  favorite?: Favorite,
) {
  return accents(colors)[tripRouteAccentIndex(route, favorite)];
}

/** The colour a trip is drawn in; see `tripAccentIndex`. */
export function tripAccent(favorite: Favorite | undefined, colors: AppColors) {
  return accents(colors)[tripAccentIndex(favorite)];
}

export function transitModeIcon(route: Pick<TransitRoute, "mode" | "shortName">) {
  if (isMinibus(route)) return "van-passenger";
  return route.mode === "SUBWAY" ? "train" : route.mode === "GONDOLA" ? "gondola" : "bus";
}

/**
 * The route's number on its colour, as on the tags of the map. `quiet` for buses after the next one: on a mere tint, or
 * a list of them would catch the eye before its times do.
 */
export function RouteTag({
  route,
  trip,
  large = false,
  compact = false,
  quiet = false,
}: {
  route: TransitRoute;
  trip: Favorite;
  large?: boolean;
  compact?: boolean;
  quiet?: boolean;
}) {
  const colors = useAppColors();
  const color = routeColor(route, colors, trip);
  const ink = quiet ? color : colors.bg;
  return (
    <View style={[tagStyles.tag, large && tagStyles.tagLarge, compact && tagStyles.compact, { backgroundColor: quiet ? alpha(color, TINT) : color }]}>
      {!isPlainBus(route) ? (
        <MaterialCommunityIcons name={transitModeIcon(route)} size={large ? 19 : 14} color={ink} />
      ) : null}
      <Text style={[tagStyles.text, large && tagStyles.textLarge, compact && tagStyles.compactText, { color: ink }]} maxFontSizeMultiplier={1.3}>
        {route.shortName}
      </Text>
    </View>
  );
}

/** How much of its colour a quiet tag has: 8%, as the end of a hex colour. With more, 316 gets hard to read on it. */
const TINT = "14";

const tagStyles = StyleSheet.create({
  tag: {
    minWidth: 44,
    height: 26,
    paddingHorizontal: 8,
    borderRadius: 13,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  compact: { minWidth: 36, height: 22, paddingHorizontal: 6, gap: 2 },
  compactText: { fontSize: 12, lineHeight: 16 },
  tagLarge: { minWidth: 64, height: 42, paddingHorizontal: 13, borderRadius: 21, gap: 6 },
  text: { fontSize: 14, lineHeight: 18, fontWeight: "800", fontVariant: ["tabular-nums"] },
  textLarge: { fontSize: 21, lineHeight: 26, fontFamily: Fonts.rounded },
});

export function useFavoriteTitle() {
  const { t, resolvedLanguage } = useI18n();
  return (favorite: Favorite) =>
    favorite.title.trim() ||
    [...new Set(ownBoardings(favorite).map((boarding) => patternLabel(boarding, t, resolvedLanguage)))].join(" / ");
}
