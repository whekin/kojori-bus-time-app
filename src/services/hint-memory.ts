import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * What the app has told once and will not tell again, kept on the phone. Five hints and no more: the way back, any stop
 * can be tapped, our usual time, the widget, and following a bus.
 */
export type HintId = 'back' | 'stop' | 'usual' | 'widget' | 'follow';
/** `news`: Kojoring Time is now Gzaap. `install`: the web app's icon, once a trip is worth keeping. */
export type ToldId = HintId | 'news' | 'install';
export type HintMemory = {
  told: ToldId[];
  /** The first days the app was opened on, as local dates: the widget is offered on the third. */
  days: string[];
};

const KEY = '@gzaap_hints_v1';
const MOST_DAYS = 3;

export function readHintMemory(raw: string | null): HintMemory {
  try {
    const { told, days } = JSON.parse(raw ?? '{}') as Partial<HintMemory>;
    const texts = (value: unknown) => Array.isArray(value) ? value.filter(item => typeof item === 'string') : [];
    return { told: texts(told) as ToldId[], days: texts(days) };
  } catch {
    return { told: [], days: [] };
  }
}

export function openedOn(memory: HintMemory, day: string): HintMemory {
  return memory.days.includes(day) || memory.days.length >= MOST_DAYS ? memory : { ...memory, days: [...memory.days, day] };
}

export function toldOnce(memory: HintMemory, id: ToldId): HintMemory {
  return memory.told.includes(id) ? memory : { ...memory, told: [...memory.told, id] };
}

export const isRegular = ({ days }: HintMemory) => days.length >= MOST_DAYS;

/** Null when the phone would not say: then nothing is told, rather than everything again. */
export async function loadHintMemory(): Promise<HintMemory | null> {
  try {
    return readHintMemory(await AsyncStorage.getItem(KEY));
  } catch {
    return null;
  }
}

export function saveHintMemory(memory: HintMemory) {
  void AsyncStorage.setItem(KEY, JSON.stringify(memory)).catch(() => {});
}
