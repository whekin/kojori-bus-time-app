import { BAKED_SCHEDULES } from "@/assets/ttc-baked";
import type { SchedulePeriod } from "@/services/ttc";

// The recorded journeys are from December 2026. TTC rolls its calendar forward on
// every bake. Keep the timetable under test, but give the recordings their own dates.
export function december380(direction: "toTbilisi" | "toKojori"): SchedulePeriod[] {
  const dates = ["2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29"];
  const weekday = (date: string) => new Date(date).getUTCDay();
  return BAKED_SCHEDULES[`380_${direction}`].map(period => ({
    ...period,
    serviceDates: dates.filter(date => period.serviceDates.some(day => weekday(day) === weekday(date))),
    stops: [...period.stops],
  }));
}
