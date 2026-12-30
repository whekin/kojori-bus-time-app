import type { SchedulePeriod, StopInfo } from "@/services/ttc";
import { localizedStopName, type OwnStopNames } from "@/i18n/stop-names";
import { translate } from "@/i18n/translations";
import type { ResolvedLanguage } from "@/i18n/languages";
import { transitCopy } from "./copy-values";
import { patternLabel } from "./kojori";
import {
  boardingKey,
  favoriteTitle,
  lookupStopId,
  ownBoardings,
  patternKey,
  tripRouteAccentIndex,
  scheduledDepartures,
  transitTime,
  tripStopId,
  tripStops,
  type Boarding,
  type Favorite,
  widgetPeriods,
} from "./model";
import { servedInstead } from "./detours";
import type { RideTrouble } from "./trip-exit";
import { bakedTypical, dayType, typicalSlotAt, typicalSlotFor, usualEnd, usualLead } from "./typical";

export const FAVORITES_WIDGET_SCHEMA = 3;

const WEEK = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];
/** A date of each day in WEEK, to ask for its usual times. */
const A_WEEK = ["2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08", "2026-01-09", "2026-01-10", "2026-01-11"];
type WidgetPeriod = {
  fromDay: string; toDay: string; serviceDates: string[]; minutes: number[];
  /** For each of the minutes, how many more the bus may take to come; absent where it leaves by the timetable. */
  waits?: number[];
};

/**
 * The widget reads plain times, so where buses usually come before the
 * timetable it is given the time to be at the stop, as the app shows it, and
 * how long the bus is worth waiting for from then on. That
 * differs by day, so a period is told day by day; one whose dates do not fill
 * its days stays whole and official.
 */
function usualPeriods(boarding: Boarding, period: WidgetPeriod, now: number): WidgetPeriod[] {
  const usual = bakedTypical(boarding);
  const first = WEEK.indexOf(period.fromDay), last = WEEK.indexOf(period.toDay);
  if (!usual || first < 0 || last < 0) return [period];
  const days = WEEK.map((_, day) => day).filter((day) =>
    first <= last ? day >= first && day <= last : day >= first || day <= last);
  const datesOn = (day: number) => period.serviceDates.filter((date) => (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7 === day);
  // The dates of other days only: a day repeated from them, see widgetPeriods.
  const borrowed = period.serviceDates.length > 0 && !days.some((day) => datesOn(day).length);
  if (period.serviceDates.length && !borrowed && (days.some((day) => !datesOn(day).length) ||
    days.flatMap(datesOn).length !== period.serviceDates.length)) return [period];
  return days.map((day) => {
    const times = period.minutes.map((minutes) => {
      const slot = typicalSlotAt(usual, dayType(A_WEEK[day]!), minutes, now);
      const from = Math.max(0, minutes + Math.floor(usualLead(slot) / 60_000));
      return { from, wait: minutes + Math.floor(usualEnd(slot) / 60_000) - from };
    });
    return {
      fromDay: WEEK[day]!, toDay: WEEK[day]!, serviceDates: borrowed ? period.serviceDates : datesOn(day),
      minutes: times.map(({ from }) => from),
      waits: times.map(({ wait }) => wait),
    };
  });
}

export type WidgetInks = { surface: string; raised: string; text: string; dim: string; accent: string };
export type WidgetChrome = Record<"dark" | "light", WidgetInks>;

export function buildFavoritesWidget(
  favorites: (Favorite & { trouble?: RideTrouble | null })[],
  schedules: Map<string, SchedulePeriod[]>,
  language: ResolvedLanguage,
  /** Route colours to write with, and `fills` of the same routes to put white text on. */
  palette: Record<"dark" | "light", { text: string[]; fills: string[] }>,
  ownStopNames: OwnStopNames = {},
  /** What the widget wears, as the app itself: one of its themes, by day and by night, or the phone's own colours. */
  chrome: WidgetChrome | "device" = "device",
  now = Date.now(),
) {
  const snapshots = favorites.map((favorite) => {
    const served = favorite.boardings.filter((b) => servedInstead(patternKey(b), lookupStopId(b), now) == null);
    const [without] = served.length ? [] : favorite.boardings;
    const periodGroups = served.map((boarding) => ({
      id: boardingKey(boarding),
      routeId: boarding.route.id,
      bus: boarding.route.shortName,
      periods: widgetPeriods(schedules.get(patternKey(boarding)) ?? []).flatMap((period) => usualPeriods(boarding, {
        fromDay: period.fromDay,
        toDay: period.toDay,
        serviceDates: period.serviceDates,
        minutes: (
          period.stops
            .find((stop) => stop.id === lookupStopId(boarding))
            ?.arrivalTimes.split(",") ?? []
        )
          .filter((value) => /^\s*\d{1,2}:\d{2}\s*$/.test(value))
          .map((time) => {
            const [hours, minutes] = time.trim().split(":").map(Number);
            return hours < 48 && minutes < 60 ? hours * 60 + minutes : -1;
          })
          .filter((minutes) => minutes >= 0),
      }, now)),
    }));
    const items = served
      .flatMap((boarding) =>
        scheduledDepartures(
          boarding,
          schedules.get(patternKey(boarding)) ?? [],
          now,
          now + 7 * 86_400_000,
        ).map((dep) => {
          const usual = bakedTypical(boarding);
          return { ...dep, epochMs: dep.epochMs + Math.floor(usualLead(usual && typicalSlotFor(usual, dep.scheduledEpochMs)) / 60_000) * 60_000 };
        }).filter((dep) => dep.epochMs >= now),
      )
      .sort((a, b) => a.epochMs - b.epochMs)
      .slice(0, 32)
      .map((dep) => ({
        key: dep.key,
        routeId: dep.boarding.route.id,
        bus: dep.boarding.route.shortName,
        time: transitTime(dep.epochMs),
        departureEpochMs: dep.epochMs,
      }));
    const stopId = tripStopId(favorite);
    const nameOf = (stop: StopInfo, locale: ResolvedLanguage) => localizedStopName(stop, locale, undefined, ownStopNames);
    // The trip is as it is boarded now, see WidgetSync; with an exit it still has its other stops along.
    const stopLabels = (locale: ResolvedLanguage) =>
      [
        [...new Set(tripStops(favorite).filter(({ id }) => id === stopId).map((stop) => nameOf(stop, locale)))].join(" · "),
        ...(favorite.exit ? [nameOf(favorite.exit, locale)] : []),
      ].join(" → ");
    const title =
      favorite.title.trim() ||
      [
        ...new Set(
          ownBoardings(favorite).map((b) =>
            patternLabel(b, (key) => translate(language, key), language),
          ),
        ),
      ].join(" / ") ||
      favoriteTitle(favorite);
    return {
      id: favorite.id,
      title,
      /** The rider named the trip, so its title is not simply where it goes. */
      named: favorite.title.trim() !== "",
      routeNumbers: [
        ...new Set(favorite.boardings.map((b) => b.route.shortName)),
      ].join(" + "),
      stopId,
      stopLabel: stopLabels(language),
      syncedAtEpochMs: now,
      status: items.length ? "ready" : "empty",
      message: without
        ? translate(language, "stopNotServed", { route: without.route.shortName })
        : favorite.exit && favorite.trouble
          ? translate(language, ({ unknown: "exitUnknown", here: "exitIsHere", none: "exitNone", "left-out": "exitNone" } as const)[favorite.trouble], { stop: nameOf(favorite.exit, language) })
          : translate(language, "widgetNoDepartures"),
      items,
      periodGroups,
      iosStop: {
        id: favorite.id,
        favoriteId: favorite.id,
        stopId,
        direction: [[...new Set(favorite.boardings.map((b) => b.route.shortName))].join(" + "), title].filter(Boolean).join(" · "),
        names: {
          en: stopLabels("en"),
          ru: stopLabels("ru"),
          ka: stopLabels("ka"),
        },
        routes: Object.fromEntries(
          periodGroups.map((group) => [group.id, group.periods]),
        ),
        routeNames: Object.fromEntries(
          periodGroups.map((group) => [group.id, group.bus]),
        ),
      },
    };
  });
  const directions = Object.fromEntries(
    snapshots.map(({ iosStop: _, ...snapshot }) => [snapshot.id, snapshot]),
  );
  // With no trip to show the widget asks for the one it calls "": it says whose it is and what to do.
  if (!favorites.length) {
    directions[""] = {
      id: "", title: "Gzaap", named: true, routeNumbers: "", stopId: "", stopLabel: "", syncedAtEpochMs: now,
      status: "empty", message: transitCopy[language].tripAdd, items: [], periodGroups: [],
    };
  }
  return {
    schemaVersion: FAVORITES_WIDGET_SCHEMA,
    favoriteOrder: favorites.map((f) => f.id),
    directions,
    colors: chrome === "device" ? "device" : "theme",
    ...(chrome === "device" ? null : { chrome }),
    // Native widgets colour by route id; the first trip a route appears in
    // decides, matching how the app colours that trip.
    routeColors: Object.fromEntries(
      favorites
        .flatMap((f) =>
          f.boardings.map((b) => {
            const index = tripRouteAccentIndex(b.route, f);
            return [
              b.route.id,
              {
                accent: index,
                dark: palette.dark.text[index],
                light: palette.light.text[index],
                fillDark: palette.dark.fills[index],
                fillLight: palette.light.fills[index],
              },
            ] as const;
          }),
        )
        .reverse(),
    ),
    strings: {
      openAppToLoad: translate(language, "widgetOpenLoad"),
      openAppToRefresh: translate(language, "widgetOpenRefresh"),
      noDeparturesSoon: translate(language, "widgetNoDepartures"),
      tomorrow: translate(language, "widgetTomorrow"),
      lastToday: translate(language, "homeLastDeparture"),
      now: translate(language, "commonNow"),
      until: translate(language, "homeUntil"),
      inMinutes: translate(language, "timePlusMinutes", {
        minutes: "{minutes}",
      }),
      countdownHours: translate(language, "widgetCountdownHours", {
        hours: "{hours}",
        minutes: "{minutes}",
      }),
      countdownWholeHours: translate(language, "widgetCountdownWholeHours", {
        hours: "{hours}",
      }),
      countdownCompactMinutes: translate(
        language,
        "widgetCountdownCompactMinutes",
        { minutes: "{minutes}" },
      ),
      countdownCompactHours: translate(
        language,
        "widgetCountdownCompactHours",
        { hours: "{hours}", minutes: "{minutes}" },
      ),
      countdownCompactWholeHours: translate(
        language,
        "widgetCountdownCompactWholeHours",
        { hours: "{hours}" },
      ),
      nextFavorite:
        language === "ru"
          ? "Следующее избранное"
          : language === "ka"
            ? "შემდეგი რჩეული"
            : "Next favorite",
    },
    iosSchedule: {
      schemaVersion: 2,
      bakedAt: new Date(now).toISOString(),
      stops: snapshots.map((snapshot) => snapshot.iosStop),
    },
  };
}
