import type { ResolvedLanguage } from '@/i18n/languages';
import { gzaapApiUrl } from './backend';
import type { FollowPlan } from './follow';
import type { FollowedBus } from './follow-state';
import { plannedWindow, type EstimatedDeparture } from './our-times';

const MAX_AHEAD = 26 * 60 * 60_000;
const CONFIRMED = '@gzaap_push_confirmed_v1';
export const LEAD = '@gzaap_push_lead_v1';
export const LEADS = [5, 10, 15, 20, 30, 45, 60] as const;
export type LeadMinutes = typeof LEADS[number];
export const DEFAULT_LEAD: LeadMinutes = 10;
const TOKEN = '@gzaap_push_token_v1';
export const REMINDER = '@gzaap_push_v1';
const ROUTE = /^[a-zA-Z0-9-]{1,12}$/;
const PROVIDERS = ['web.push.apple.com', 'fcm.googleapis.com', 'updates.push.services.mozilla.com'];

export function savedLead(): LeadMinutes {
  try {
    const value = localStorage.getItem(LEAD);
    return LEADS.find(minutes => String(minutes) === value) ?? DEFAULT_LEAD;
  } catch {
    return DEFAULT_LEAD;
  }
}

// Permission alone doesn't mean the rider has ever registered a reminder here.
export function confirmed() {
  try {
    return Notification.permission === 'granted' && localStorage.getItem(CONFIRMED) === '1';
  } catch {
    return false;
  }
}

type Timing = { from: number; to: number; liveAt: number | null };

// TTC can disappear after registration. Both the fallback and live arrival must have enough time.
export function hasTime({ from, to, liveAt }: Timing, lead: LeadMinutes, now = Date.now()) {
  return Math.min(from, liveAt ?? Infinity) >= now + lead * 60_000 && Math.max(to, liveAt ?? 0) <= now + MAX_AHEAD;
}

// Keep the bell if the rider can still choose a shorter interval.
export function eligible(dep: EstimatedDeparture, now = Date.now()) {
  return hasTime({ ...plannedWindow(dep), liveAt: dep.ttcLiveMs }, LEADS[0], now) && ROUTE.test(dep.boarding.route.shortName);
}

// Allow-list even nested fields. FollowPlan includes coordinates, stop names and a TTC key.
export function reminderFor(p: FollowPlan, lang: ResolvedLanguage, leadMinutes: LeadMinutes) {
  const { key, boardingKey, tripId, stop, scheduledAt, from, to, basis, liveAt, skips } = p;
  const { id: routeId, shortName: route, pattern } = p.route;
  const bus: FollowedBus = { key, boardingKey, tripId, stop, from, route: { shortName: route } };
  const slots = p.slots.map(({ at, expected, earliest }) => ({ at, expected, earliest }))
    .sort((a, b) => Math.abs(a.at - scheduledAt) - Math.abs(b.at - scheduledAt))
    .slice(0, 16).sort((a, b) => a.at - b.at);
  const plan = {
    routeId, route, pattern, stopId: p.lookupStopId, scheduledAt, from, to, basis, lang, leadMinutes, liveAt, slots,
    skips: skips && { minutes: skips.minutes, past: skips.past, ahead: skips.ahead },
  };
  return { bus, plan };
}

export type Reminder = ReturnType<typeof reminderFor>;
type Receipt = { id: string; expiresAt: number };
type Active = Receipt & { bus: FollowedBus };
// After the alert the server can already have forgotten the bus when the rider taps it.
type Saved = { active?: Active; last?: Active; pending?: { bus: FollowedBus; expiresAt: number } };

function valid(receipt: Receipt | null): receipt is Receipt {
  return !!receipt && typeof receipt.id === 'string' && !!receipt.id && Number.isSafeInteger(receipt.expiresAt);
}

function decodeKey(key: string) {
  if (!/^[\w-]{87}$/.test(key)) return null;
  const bytes = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  return bytes.length === 65 && bytes[0] === 4 ? bytes : null;
}

async function request(path: 'config' | 'follow' | 'status' | 'stop', body?: object) {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), 12_000);
  try {
    const response = await fetch(`${gzaapApiUrl}/v1/web-push/${path}`, {
      method: body ? 'POST' : 'GET', cache: 'no-store', credentials: 'omit', redirect: 'error',
      referrerPolicy: 'no-referrer', signal: timeout.signal,
      headers: body && { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body),
    });
    if (!response.ok) throw new Error('Reminder request failed');
    return path === 'stop' ? null : await response.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function configuration() {
  const data = await request('config');
  return data?.enabled === true && typeof data.publicKey === 'string' ? decodeKey(data.publicKey) : null;
}

function token() {
  const existing = localStorage.getItem(TOKEN);
  if (existing && /^[\w-]{43}$/.test(existing)) return existing;
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const value = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  localStorage.setItem(TOKEN, value);
  return value;
}

function save(value: Saved) {
  if (value.active || value.last || value.pending) localStorage.setItem(REMINDER, JSON.stringify(value));
  else localStorage.removeItem(REMINDER);
}

export function savedReminder(now = Date.now()): Saved {
  try {
    const raw = localStorage.getItem(REMINDER);
    if (!raw) return {};
    const saved: Saved = JSON.parse(raw);
    for (const k of ['active', 'last', 'pending'] as const) {
      const entry = saved[k];
      if (!entry) continue;
      if (!entry.bus?.stop?.id || !entry.bus.route?.shortName || !entry.bus.key || !Number.isSafeInteger(entry.expiresAt) || !(entry.expiresAt > now) || entry.expiresAt > now + 28 * 3_600_000
        || (k !== 'pending' && !valid(saved[k] ?? null))) delete saved[k];
    }
    if (JSON.stringify(saved) !== raw) save(saved);
    return saved;
  } catch {
    return {};
  }
}

function register(active: Active, last?: Active) {
  save({ active, last });
  localStorage.setItem(CONFIRMED, '1');
}

export async function reconcile() {
  const saved = savedReminder();
  if (!saved.active && !saved.pending) return;
  const before = localStorage.getItem(REMINDER);
  const { active } = await request('status', { token: token() });
  // A replacement in this or another tab takes precedence over an older read.
  if (before !== localStorage.getItem(REMINDER)) return;
  if (active === null) {
    save({ last: saved.active ?? saved.last });
    return null;
  }
  if (!valid(active)) throw new Error('Invalid reminder status');
  const bus = active.id === saved.active?.id ? saved.active?.bus : saved.pending?.bus;
  if (!bus) return save({});
  const restored = { id: active.id, expiresAt: active.expiresAt, bus };
  register(restored, saved.last);
  return restored;
}

export async function stopReminder(id: string) {
  await request('stop', { token: token(), id });
  const saved = savedReminder();
  if (saved.active?.id === id) save({ pending: saved.pending, last: saved.last });
}

export function finishReminder(id: string) {
  const saved = savedReminder();
  // A delayed notification for a previous selection must not cancel a replacement.
  if (saved.active?.id === id) save({ last: saved.active, pending: saved.pending });
}

export type PushReady = { manager: PushManager; key: Uint8Array<ArrayBuffer> };

export async function startReminder({ manager, key }: PushReady, { bus, plan }: Reminder) {
  const ahead = () => hasTime(plan, plan.leadMinutes);
  if (!ahead() || !plan.slots.some(s => s.at === plan.scheduledAt)) return 'pushExpired';
  // Called directly by the bell or confirmation button. No await before asking the system.
  const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  if (permission !== 'granted') return 'pushDenied';
  const value = token();
  // subscribe() reuses the registration's subscription for the same key.
  const sub = await manager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const url = new URL(sub.endpoint);
  if (url.protocol !== 'https:' || url.port || url.username || url.password || !PROVIDERS.includes(url.hostname)) {
    return 'pushUnsupported';
  }
  const { p256dh, auth } = sub.toJSON().keys ?? {};
  if (!auth || !p256dh) return 'pushUnsupported';
  if (!ahead()) return 'pushExpired';
  const subscription = { endpoint: sub.endpoint, keys: { p256dh, auth } };
  // A lost POST response can still mean success. Keep enough to recover via /status after reload.
  const saved = savedReminder();
  save({ ...saved, pending: { bus, expiresAt: Math.max(plan.to, plan.liveAt ?? 0) + 30 * 60_000 } });
  const result = await request('follow', { version: 1, token: value, plan, subscription });
  if (!valid(result)) throw new Error('Invalid reminder receipt');
  register({ id: result.id, expiresAt: result.expiresAt, bus }, saved.last);
  return null;
}
