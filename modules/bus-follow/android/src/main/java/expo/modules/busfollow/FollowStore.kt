package expo.modules.busfollow

import android.content.Context

/** The followed bus on disk: it outlives the app, the service and a restart of the phone. */
internal object FollowStore {
  private const val PLAN = "plan"
  private const val MEMORY = "memory"
  /** Whether it is followed in a notification, or only inside the app because the rider did not allow one. */
  private const val NOTIFY = "notify"

  /** Told when the phone or the rider lets go of the bus outside the app. */
  @Volatile var onEnd: (() -> Unit)? = null

  fun save(context: Context, planJson: String, notify: Boolean) {
    val before = plan(context)
    val plan = FollowPlan.read(planJson) ?: throw IllegalArgumentException("Unreadable plan")
    val edit = prefs(context).edit().putString(PLAN, planJson).putBoolean(NOTIFY, notify)
    // The same bus with new words, or once more after a restart, keeps what is known about it.
    if (before?.key != plan.key || memory(context) == null) edit.putString(MEMORY, Memory.atFirst(plan, System.currentTimeMillis()).toJson())
    edit.apply()
  }

  fun remember(context: Context, memory: Memory) = prefs(context).edit().putString(MEMORY, memory.toJson()).apply()

  fun planJson(context: Context): String? = prefs(context).getString(PLAN, null)
  fun plan(context: Context): FollowPlan? = FollowPlan.read(planJson(context))
  fun memory(context: Context): Memory? = Memory.read(prefs(context).getString(MEMORY, null))
  fun notifies(context: Context): Boolean = prefs(context).getBoolean(NOTIFY, false)
  fun clear(context: Context) = prefs(context).edit().clear().apply()

  private fun prefs(context: Context) = context.getSharedPreferences("gzaap_follow", Context.MODE_PRIVATE)
}
