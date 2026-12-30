import type { SchedulePeriod } from "@/services/ttc";

const REGULAR = {
  toKojori: { "1:3932": "7:10,7:41,8:21,9:01,9:41,10:21,11:41,12:21,13:01,14:21,15:01,15:41,16:50,17:41,18:21,19:01,19:41,20:21,21:01,21:51" },
  toTbilisi: {
    "1:2475": "7:00,7:40,8:20,9:00,9:40,10:20,11:00,11:40,13:00,13:40,14:20,15:40,16:20,17:00,18:00,19:00,19:40,20:20,21:00,21:40,22:20,23:00",
    "1:3078": "7:28,8:08,8:48,9:28,10:08,10:48,11:28,12:08,13:28,14:06,14:48,16:08,16:48,17:28,18:36,19:28,20:08,20:52,21:28,22:08,22:48,23:27",
  },
} as const;
const MORE = {
  toKojori: { "1:3932": ",22:21,23:01,23:41,24:21,25:01,25:41,26:30" },
  toTbilisi: { "1:2475": ",23:40,24:20,25:00,25:40,26:20,27:00", "1:3078": ",24:08,24:48,25:28,26:08,26:48,27:28" },
} as const;

/** What New Year's Eve adds to 316 in the night. */
export const NEW_YEAR_316 = {
  eveningAtBaratashvili: ["22:21", "23:01", "23:41"],
  nightAtBaratashvili: ["00:21", "01:01", "01:41", "02:30"],
  nightAtKojoriCenter: ["00:08", "00:48", "01:28", "02:08", "02:48", "03:28"],
};

/** 316 as TTC listed it on 31 December 2026, at a few of its stops: that day alone has buses all night. */
export function newYear316(direction: keyof typeof REGULAR, afterwards = ["2027-01-04", "2027-01-05", "2027-01-06"]): SchedulePeriod[] {
  const period = (fromDay: string, toDay: string, serviceDates: string[], more?: Record<string, string>): SchedulePeriod => ({
    fromDay, toDay, serviceDates,
    stops: Object.entries(REGULAR[direction]).map(([id, times], i) => ({ id, name: id, position: i + 1, arrivalTimes: times + (more?.[id] ?? "") })),
  });
  return [
    period("MONDAY", "WEDNESDAY", afterwards),
    period("THURSDAY", "THURSDAY", ["2026-12-31"], MORE[direction]),
    period("FRIDAY", "SUNDAY", ["2027-01-01", "2027-01-02", "2027-01-03"]),
  ];
}
