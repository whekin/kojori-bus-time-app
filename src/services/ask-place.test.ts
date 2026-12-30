// @ts-expect-error Bun provides the test module at runtime.
import { afterEach, describe, expect, it, jest, mock } from 'bun:test';

const platform = { OS: 'android' };
const place = (accuracy: number) => ({ coords: { latitude: 41.68, longitude: 44.74, accuracy }, timestamp: 1 });
const phone = {
  asked: 0, looked: [] as boolean[], services: async () => true,
  permission: async (): Promise<unknown> => ({ status: 'granted', android: { accuracy: 'fine' } }),
  current: async (_window: boolean): Promise<unknown> => place(20),
};
mock.module('react-native', () => ({ Platform: platform }));
mock.module('expo-location', () => ({
  Accuracy: { Balanced: 3, High: 4 },
  requestForegroundPermissionsAsync: () => { phone.asked += 1; return phone.permission(); },
  getLastKnownPositionAsync: async () => null,
  getCurrentPositionAsync: ({ mayShowUserSettingsDialog: window }: { mayShowUserSettingsDialog: boolean }) => {
    phone.looked.push(window);
    return phone.current(window);
  },
  hasServicesEnabledAsync: () => phone.services(),
}));

const { betterPlace, requestNearby } = await import('./ask-place');
const start = { ...phone };
afterEach(() => {
  Object.assign(phone, start, { looked: [] });
  platform.OS = 'android';
});

describe('a tap on "Buses nearby"', () => {
  it('asks once however often it is tapped, and anew after the answer', async () => {
    const first = requestNearby();
    expect(requestNearby()).toBe(first);
    expect(await first).toMatchObject({ rough: false, place: { latitude: 41.68 } });
    expect([phone.asked, phone.looked]).toEqual([1, [false]]);
    expect(requestNearby()).not.toBe(first);
    await requestNearby();
    expect(phone.asked).toBe(2);
  });

  it('has no place without the permission, and does not look for one', async () => {
    phone.permission = async () => ({ status: 'denied' });
    expect(await requestNearby()).toBeNull();
    expect(phone.looked).toEqual([]);
  });

  it('knows an area from a street', async () => {
    phone.current = async () => place(1_800);
    expect(await requestNearby()).toMatchObject({ rough: true });
    phone.current = async () => place(20);
    phone.permission = async () => ({ status: 'granted', android: { accuracy: 'coarse' } });
    expect(await requestNearby()).toMatchObject({ rough: true });
  });

  it('shows the window of Android only when the location is switched off', async () => {
    phone.current = async window => window ? place(20) : Promise.reject(new Error('off'));
    expect(await requestNearby()).toBeNull();
    phone.services = async () => false;
    phone.looked = [];
    expect(await requestNearby()).toMatchObject({ rough: false });
    expect(phone.looked).toEqual([false, true]);
  });

  it('does without an Android that never says whether the location is on', async () => {
    jest.useFakeTimers();
    try {
      phone.current = async () => { throw new Error('off'); };
      phone.services = () => new Promise(() => {});
      let answer: unknown = 'none yet';
      const first = requestNearby();
      void first.then(found => { answer = found; });
      for (let i = 0; i < 50; i += 1) await Promise.resolve();
      expect(answer).toBe('none yet');
      jest.advanceTimersByTime(1_500);
      for (let i = 0; i < 50; i += 1) await Promise.resolve();
      expect(answer).toBeNull();
      // The next tap asks anew instead of waiting for the same silence.
      Object.assign(phone, start, { looked: [] });
      expect(requestNearby()).not.toBe(first);
      for (let i = 0; i < 50; i += 1) await Promise.resolve();
      expect(await requestNearby()).toMatchObject({ rough: false });
    } finally {
      jest.useRealTimers();
    }
  });

  it('puts one question in a browser, and lives with a refusal or with no geolocation at all', async () => {
    platform.OS = 'web';
    let questions = 0;
    const answers = (tell: (ok: (found: unknown) => void, fail: (error: unknown) => void) => void) =>
      Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: (ok: () => void, fail: () => void) => { questions += 1; tell(ok, fail); } } });
    answers(ok => ok(place(5)));
    expect(await requestNearby()).toMatchObject({ rough: false, place: { accuracy: 5 } });
    answers((_, fail) => fail({ code: 1 }));
    expect(await requestNearby()).toBeNull();
    expect(questions).toBe(2);
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: undefined });
    expect(await requestNearby()).toBeNull();
    expect(phone.asked).toBe(0);
  });
});

it('keeps a good place when the phone, asked again, knows less', () => {
  const at = (accuracy: number, rough: boolean) => ({ place: { latitude: 41.68, longitude: 44.74, accuracy, timestamp: accuracy }, rough });
  const street = at(20, false), corner = at(8, false), area = at(1_800, true), otherArea = at(2_000, true);
  expect(betterPlace(street, null)).toBe(street);
  expect(betterPlace(street, area)).toBe(street);
  expect(betterPlace(street, corner)).toBe(corner);
  expect(betterPlace(area, null)).toBe(area);
  expect(betterPlace(area, otherArea)).toBe(otherArea);
  expect(betterPlace(area, street)).toBe(street);
  expect(betterPlace(null, area)).toBe(area);
  expect(betterPlace(null, null)).toBeNull();
});
