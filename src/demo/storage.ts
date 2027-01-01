/**
 * Stands in for AsyncStorage: everything lives in this page's memory and is gone with it. It imports nothing, as nearly
 * everything imports it; seed.ts says what it begins with.
 */
const kept = new Map<string, string>();

export function keep(key: string, value: unknown) {
  kept.set(key, JSON.stringify(value));
}

const storage = {
  getItem: async (key: string) => kept.get(key) ?? null,
  setItem: async (key: string, value: string) => void kept.set(key, value),
  removeItem: async (key: string) => void kept.delete(key),
  getAllKeys: async () => [...kept.keys()],
  multiGet: async (keys: readonly string[]) => keys.map((key): [string, string | null] => [key, kept.get(key) ?? null]),
  multiSet: async (pairs: readonly (readonly [string, string])[]) => pairs.forEach(([key, value]) => kept.set(key, value)),
  multiRemove: async (keys: readonly string[]) => keys.forEach(key => kept.delete(key)),
};
export default storage;
