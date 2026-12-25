#!/usr/bin/env bun
/**
 * Says whether the timetable in assets/ttc-baked.ts may ship. TTC lists only ~a week
 * of serviceDates; past them the app repeats the timetable by weekday (periodForDate
 * in src/transit/model.ts). So a bake that has run out of dates still ships with a
 * warning while it covers every weekday and is at most a month old: 380 and 316 kept
 * their departures in every bake from April to December 2026. Older ones fail.
 *
 * Run: bun scripts/check-baked-freshness.ts [--min-days=3] [--today=YYYY-MM-DD]
 *
 * Store builds (`release:android:store-checks`, run by every production
 * `release:android:build*` script) re-bake and then ask for --min-days=5, since
 * Play review delays the install. A fresh bake covers today plus about 6 days,
 * so anything above 6 would always warn.
 */

export interface BakedPeriodLike {
  serviceDates: string[];
  fromDay?: string;
  toDay?: string;
}

export interface RouteCoverage {
  key: string;
  coversToday: boolean;
  coverageEnd: string | null;
  /** Whole days of service left after today, 0 when coverage ends today. */
  daysAhead: number;
  problem: string | null;
}

export interface CoverageReport {
  ok: boolean;
  today: string;
  minDaysAhead: number;
  routes: RouteCoverage[];
}

export const DEFAULT_MIN_DAYS_AHEAD = 3;
export const MAX_REPEATED_DAYS = 30;

const WEEK = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

function coversWeek(periods: BakedPeriodLike[]) {
  const days = new Set<number>();
  for (const { fromDay = '', toDay = '' } of periods) {
    const from = WEEK.indexOf(fromDay);
    const to = WEEK.indexOf(toDay);
    if (from < 0 || to < 0) continue;
    for (let i = 0; i <= (to - from + 7) % 7; i += 1) days.add((from + i) % 7);
  }
  return days.size === 7;
}

/** True when the app can go on repeating these timetables by weekday. */
export function mayRepeat(schedules: Record<string, BakedPeriodLike[]>, bakedAt: string, today = formatToday()) {
  const lines = Object.values(schedules);
  const age = daysBetween(formatToday(new Date(bakedAt)), today);
  return lines.length > 0 && age >= 0 && age <= MAX_REPEATED_DAYS && lines.every(coversWeek);
}

function toUtcMs(serviceDate: string) {
  const [year, month, day] = serviceDate.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

function daysBetween(from: string, to: string) {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / 86_400_000);
}

/** Today's date in Tbilisi (UTC+4, no DST), the zone bakes and timetables use. */
export function formatToday(date = new Date()) {
  return new Date(date.getTime() + 4 * 3_600_000).toISOString().slice(0, 10);
}

export function evaluateBakedCoverage(
  schedules: Record<string, BakedPeriodLike[]>,
  today = formatToday(),
  minDaysAhead = DEFAULT_MIN_DAYS_AHEAD,
): CoverageReport {
  const routes = Object.entries(schedules).map<RouteCoverage>(([key, periods]) => {
    const serviceDates = periods.flatMap(period => period.serviceDates ?? []);
    const coverageEnd = serviceDates.length
      ? serviceDates.reduce((latest, date) => (date > latest ? date : latest))
      : null;
    const coversToday = serviceDates.includes(today);
    const daysAhead = coverageEnd ? Math.max(0, daysBetween(today, coverageEnd)) : 0;

    let problem: string | null = null;
    if (!coverageEnd) {
      problem = 'no serviceDates baked';
    } else if (!coversToday) {
      problem = `today (${today}) is not covered; baked data ends ${coverageEnd}`;
    } else if (daysAhead < minDaysAhead) {
      problem = `only ${daysAhead} day(s) of service left (ends ${coverageEnd}), need ${minDaysAhead}`;
    }

    return { key, coversToday, coverageEnd, daysAhead, problem };
  });

  const hasRoutes = routes.length > 0;
  return {
    ok: hasRoutes && routes.every(route => route.problem === null),
    today,
    minDaysAhead,
    routes,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const minDaysArg = args.find(arg => arg.startsWith('--min-days='))?.split('=')[1];
  const todayArg = args.find(arg => arg.startsWith('--today='))?.split('=')[1];
  const minDaysAhead = minDaysArg ? Number(minDaysArg) : DEFAULT_MIN_DAYS_AHEAD;

  if (!Number.isInteger(minDaysAhead) || minDaysAhead < 0) {
    console.error(`Invalid --min-days value: ${minDaysArg}`);
    process.exit(1);
  }

  const { BAKED_AT, BAKED_SCHEDULES } = await import('../assets/ttc-baked');
  const schedules = BAKED_SCHEDULES as unknown as Record<string, BakedPeriodLike[]>;
  const report = evaluateBakedCoverage(schedules, todayArg || formatToday(), minDaysAhead);

  console.log(`Baked TTC data (baked ${BAKED_AT}), checked against ${report.today}:`);
  for (const route of report.routes) {
    const state = route.problem ? `✗ ${route.problem}` : `✓ ${route.daysAhead} day(s) left (ends ${route.coverageEnd})`;
    console.log(`  ${route.key.padEnd(16)} ${state}`);
  }

  if (report.routes.length === 0) {
    console.error('\nNo baked schedules found in assets/ttc-baked.ts.');
    console.error('Re-bake with: bun scripts/bake-ttc.ts');
    process.exit(1);
  }

  if (!report.ok && mayRepeat(schedules, BAKED_AT, report.today)) {
    console.warn(
      `\nThe timetable lists too few days, but it is at most ${MAX_REPEATED_DAYS} days old and the app repeats it by weekday, so it may ship.`,
    );
    console.warn('Look by hand if a public holiday comes after the last listed day.');
    return;
  }

  if (!report.ok) {
    console.error(
      `\nBundled timetable is too old to ship: it must cover today and at least ${report.minDaysAhead} more day(s), or be at most ${MAX_REPEATED_DAYS} days old.`,
    );
    console.error('Re-bake with: bun scripts/bake-ttc.ts');
    process.exit(1);
  }

  console.log(`\nBaked TTC data is fresh ✓ (covers today plus ≥ ${report.minDaysAhead} day(s))`);
}

if (import.meta.main) {
  await main();
}
