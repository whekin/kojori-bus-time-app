package expo.modules.busfollow

import android.content.Context
import android.util.Log
import androidx.core.os.bundleOf
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class BusFollowModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw IllegalStateException("React context unavailable")

  override fun definition() = ModuleDefinition {
    Name("BusFollow")
    Events("onEnd")

    /** Follows the bus of this plan instead of any other, in a notification or, without one, just remembers it. */
    Function("start") { planJson: String, notify: Boolean ->
      FollowStore.save(context, planJson, notify)
      // An app that is just leaving the screen may not start a service any more; it does when it is back.
      if (notify) runCatching { FollowService.start(context) }.onFailure { Log.w("GzaapFollow", "Could not start", it) }
      else FollowService.stop(context)
    }

    Function("stop") {
      FollowStore.clear(context)
      FollowService.stop(context)
    }

    /** The plan of the followed bus, or null. */
    Function("current") { FollowStore.planJson(context) }

    Function("canNotify") { FollowNotification.allowed(context) }

    /** What the service asked TTC since the last call: see TtcJournal. */
    Function("takeTtcRequests") { TtcJournal.of(context).take() }

    OnCreate { FollowStore.onEnd = { sendEvent("onEnd", bundleOf()) } }
    OnDestroy { FollowStore.onEnd = null }
  }
}
