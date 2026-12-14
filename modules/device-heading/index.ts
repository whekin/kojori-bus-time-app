import { NativeModule, requireOptionalNativeModule } from 'expo-modules-core';

declare class DeviceHeadingModule extends NativeModule<{
  /** Degrees clockwise from true north, and whether the compass trusts itself. Silent until it knows north at all. */
  onHeading(event: { degrees: number; sure: boolean }): void;
}> {}

/** Android only; null on iPhone, the web and in Expo Go. The compass is on while somebody listens. */
export default requireOptionalNativeModule<DeviceHeadingModule>('DeviceHeading');
