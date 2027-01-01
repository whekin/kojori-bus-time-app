/** Stands in for expo-location. Nobody is asked where they are, and the browser never hears of it. */
export enum PermissionStatus { GRANTED = 'granted', UNDETERMINED = 'undetermined', DENIED = 'denied' }
export enum Accuracy { Lowest = 1, Low, Balanced, High, Highest, BestForNavigation }

const refused = { status: PermissionStatus.DENIED, granted: false, canAskAgain: false, expires: 'never' as const };
export const getForegroundPermissionsAsync = async () => refused;
export const requestForegroundPermissionsAsync = async () => refused;
export const getLastKnownPositionAsync = async () => null;
export async function getCurrentPositionAsync(): Promise<never> {
  throw new Error('The demo does not know where you are');
}
const nothing = async () => ({ remove() {} });
export const watchPositionAsync = nothing;
export const watchHeadingAsync = nothing;
