import { NativeModule, requireOptionalNativeModule } from 'expo-modules-core';

declare class BusFollowModule extends NativeModule<{
  /** The phone let go of the bus: it has gone, or the rider stopped following it in the notification. */
  onEnd(): void;
}> {
  /** Follows the bus of this plan (src/transit/follow.ts) instead of any other. Without `notify` it is only remembered. */
  start(planJson: string, notify: boolean): void;
  stop(): void;
  /** The plan of the bus being followed. */
  current(): string | null;
  /** Whether the rider would see the notification. */
  canNotify(): boolean;
}

/** Android only: nothing else keeps a bus on the lock screen without a server that pushes. */
export default requireOptionalNativeModule<BusFollowModule>('BusFollow');
