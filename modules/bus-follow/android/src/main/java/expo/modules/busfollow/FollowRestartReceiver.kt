package expo.modules.busfollow

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/** Picks the bus up again after the phone was restarted or the app updated. */
class FollowRestartReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Intent.ACTION_BOOT_COMPLETED && intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
    if (FollowStore.plan(context) == null || !FollowStore.notifies(context)) return
    runCatching { FollowService.start(context) }.onFailure { Log.w("GzaapFollow", "Could not go on following", it) }
  }
}
