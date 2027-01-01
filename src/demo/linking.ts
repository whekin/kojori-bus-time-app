/** Stands in for expo-linking: no address opens anything in the demo, and none leads out of it. */
export const addEventListener = () => ({ remove() {} });
export const parse = () => ({ hostname: null, path: null, queryParams: {}, scheme: null });
export const openURL = async () => true;
export const openSettings = async () => {};
