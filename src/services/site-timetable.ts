/**
 * The timetable of 380 and 316 as our site has it (scripts/build-pwa.ts writes it from
 * assets/ttc-baked.ts). The phone apps ask for it only when TTC does not answer, so that a
 * timetable that changed reaches them without a new version. The web app needs no such file:
 * it is always as new as the site.
 */
import { withTimeout } from './fetch-timeout';

export const SITE_TIMETABLE_URL = 'https://gzaap.whekin.dev/app/timetable.json';

export type SiteTimetable = { version: 1; bakedAt: string; schedules: Record<string, unknown> };

const KEEP_MS = 6 * 3_600_000;
/** As often as a failed timetable is asked for again. */
const RETRY_MS = 5 * 60_000;

let last: { until: number; answer: Promise<SiteTimetable | null> } | null = null;

async function load(): Promise<SiteTimetable | null> {
  const body = await withTimeout(async signal => {
    const response = await fetch(SITE_TIMETABLE_URL, { signal });
    if (!response.ok) throw new Error(`Site timetable HTTP ${response.status}`);
    return response.json();
  }) as Partial<SiteTimetable> | null;
  const readable = body?.version === 1 && Number.isFinite(Date.parse(body.bakedAt ?? '')) &&
    typeof body.schedules === 'object' && body.schedules !== null;
  return readable ? body as SiteTimetable : null;
}

/** One request serves all four lines; null when there is no answer or it cannot be read. */
export function siteTimetable(now = Date.now()): Promise<SiteTimetable | null> {
  if (last && now < last.until) return last.answer;
  const asked = {
    until: now + KEEP_MS,
    answer: load().catch(() => null).then(answer => {
      if (!answer) asked.until = now + RETRY_MS;
      return answer;
    }),
  };
  last = asked;
  return asked.answer;
}

export function forgetSiteTimetable() {
  last = null;
}
