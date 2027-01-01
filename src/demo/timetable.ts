import { KOJORI_LINES, layKojoriLine } from './kojori-lines';
import { OPENED_AT } from './session';
import { scheduleOf } from './simulation';

/** Stands in for assets/ttc-baked.ts: the same stops and roads, with the demo's own buses in the timetable. */
export { BAKED_POLYLINES, BAKED_STOPS, BAKED_STOP_NAMES } from '@/assets/ttc-baked';

export const kojoriLines = KOJORI_LINES.map(name => layKojoriLine(name, OPENED_AT));
/** As new as it gets, so the app never says that it is out of date. */
export const BAKED_AT = new Date(OPENED_AT).toISOString();
export const BAKED_SCHEDULES = Object.fromEntries(KOJORI_LINES.map((name, index) => [name, scheduleOf(kojoriLines[index]!, OPENED_AT)]));
