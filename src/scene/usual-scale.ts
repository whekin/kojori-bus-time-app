import { countryside, type ScenePoint } from './projection';

const PHONE_WIDTH = 390;
const CITY_SCALE = 0.345;
const COUNTRY_SCALE = 0.24;

/** The zoom a place is usually shown at, in dp a metre: closer in the city, wider in the hills, bigger on big screens. */
export function usualScale(screenWidth: number) {
  const zoom = Math.min(Math.max(screenWidth / PHONE_WIDTH, 0.85), 1.35);
  return (place: ScenePoint) => {
    'worklet';
    return zoom * (CITY_SCALE + (COUNTRY_SCALE - CITY_SCALE) * countryside(place));
  };
}
