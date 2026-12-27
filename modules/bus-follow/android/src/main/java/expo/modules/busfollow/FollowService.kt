package expo.modules.busfollow

import android.app.AlarmManager
import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.util.Log
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import java.util.concurrent.Executors
import kotlin.math.max

/**
 * Follows one bus without the app: asks TTC itself and keeps the notification true.
 *
 * The phone sleeps between looks. While the bus is far it is woken now and then by an inexact alarm, and every time
 * the rider lights the screen the numbers are put right at once and TTC is asked again. In the last quarter of an
 * hour it holds a wake lock, so the minutes run on an always-on display too and the phone rings in time.
 */
class FollowService : Service() {
  private val main = Handler(Looper.getMainLooper())
  private val network = Executors.newSingleThreadExecutor()
  private lateinit var plan: FollowPlan
  private lateinit var memory: Memory
  private lateinit var awake: PowerManager.WakeLock
  private var started = false
  private var asking = false
  private var shown: Triple<View, Boolean, Boolean>? = null
  private val turn = Runnable { step() }

  private val news = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = step(glance = intent.action == Intent.ACTION_SCREEN_ON)
  }
  private val connection = object : ConnectivityManager.NetworkCallback() {
    override fun onAvailable(network: Network) { main.post { if (started) step(glance = true) } }
    override fun onLost(network: Network) { main.post { if (started) step() } }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == STOP) {
      finish()
      return START_NOT_STICKY
    }
    pending = false
    val saved = FollowStore.plan(this)
    val known = FollowStore.memory(this)
    if (saved == null || known == null) {
      // Let go of again before it got here. Whoever is asked to come forward has to, or the system closes the app.
      if (intent != null) forward(FollowNotification.empty(this))
      finish()
      return START_NOT_STICKY
    }
    plan = saved
    memory = known
    shown = null
    FollowNotification.prepareChannels(this, plan)
    if (!started) begin()
    step()
    return START_STICKY
  }

  private fun begin() {
    started = true
    awake = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "gzaap:follow").apply { setReferenceCounted(false) }
    ContextCompat.registerReceiver(this, news, IntentFilter(Intent.ACTION_SCREEN_ON).apply {
      addAction(Intent.ACTION_SCREEN_OFF)
      // Comes whenever the phone is awake at the turn of a minute, also for an always-on display.
      addAction(Intent.ACTION_TIME_TICK)
      addAction(Intent.ACTION_TIME_CHANGED)
    }, ContextCompat.RECEIVER_NOT_EXPORTED)
    ContextCompat.registerReceiver(this, news, IntentFilter(WAKE), ContextCompat.RECEIVER_NOT_EXPORTED)
    runCatching { getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(connection) }
  }

  /** Shows what is true now, asks TTC if it is time to, and arranges the next step. */
  private fun step(glance: Boolean = false) {
    if (!started) return
    main.removeCallbacks(turn)
    val now = System.currentTimeMillis()
    val online = isOnline()
    val view = FollowState.view(plan, memory, now, online)
    if (view.over) {
      if (shown == null) show(view, false)
      finish()
      return
    }
    val ring = FollowState.shouldRing(plan, memory, now)
    if (ring) remember(memory.copy(rangAt = now))
    show(view, ring)

    val nearFrom = FollowState.nearFrom(plan, memory, now)
    val near = now >= nearFrom
    if (near) awake.acquire(AWAKE_MS)
    val screenOn = getSystemService(PowerManager::class.java).isInteractive
    val next = FollowState.nextAsk(plan, memory, now, screenOn)
    // Whoever has just lit the screen reads it now, so the last answer has to be a fresh one.
    val due = next != null && (now >= next || (glance && now >= plan.watchFrom && now - memory.askedAt >= GLANCE_MS))
    if (due && online && !asking) ask()

    val change = FollowState.nextChange(plan, memory, now)
    val turnAt = if (next != null && online && !due) minOf(next, change) else change
    main.postDelayed(turn, max(250, turnAt - now))
    // Without a network there is nothing to wake up for but the last quarter of an hour.
    if (!near) wakeAt(max(now + MINUTE, if (next != null && online) minOf(next, nearFrom) else nearFrom))
  }

  private fun show(view: View, ring: Boolean) {
    val state = Triple(view, isNightNow(), memory.rangAt != 0L)
    if (state == shown && !ring) return
    val notification = FollowNotification.build(this, plan, view, rang = memory.rangAt != 0L, ring = ring)
    shown = state
    forward(notification)
  }

  private fun forward(notification: Notification) {
    try {
      ServiceCompat.startForeground(
        this, FollowNotification.ID, notification,
        if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE else 0,
      )
    } catch (error: RuntimeException) {
      // Restarted by the system at a moment when it lets no service come forward. The notification still counts by itself.
      Log.w("GzaapFollow", "Not in the foreground", error)
      if (FollowNotification.allowed(this)) runCatching { NotificationManagerCompat.from(this).notify(FollowNotification.ID, notification) }
    }
  }

  private fun ask() {
    asking = true
    awake.acquire(ASK_AWAKE_MS)
    val plan = plan
    val memory = memory
    network.execute {
      val answer = runCatching { look(plan, memory) }
      main.post {
        asking = false
        if (started && this.plan.key == plan.key) {
          val now = System.currentTimeMillis()
          remember(answer.fold(
            { (sighting, vehicles) -> FollowState.answered(plan, this.memory, sighting, vehicles, now) },
            { FollowState.failed(this.memory, now) },
          ))
          step()
          if (now < FollowState.nearFrom(plan, this.memory, now)) awake.release()
        }
      }
    }
  }

  /** Asks no more than the answer needs: one question while the bus cannot be near, two once it can. */
  private fun look(plan: FollowPlan, memory: Memory): Pair<Sighting, List<Vehicle>?> {
    val ttc = TtcClient(plan.ttcBase, plan.ttcKey, TtcJournal.of(this)::add)
    val now = System.currentTimeMillis()
    val mayWait = plan.start != null && memory.setOffAt == 0L && now >= plan.start.waitsFrom && now < plan.start.waitsUntil
    val close = memory.liveAt != null || now >= plan.from - 15 * MINUTE
    val vehicles = if (plan.needsVehicle || mayWait || close) ttc.vehicles(plan.routeId, plan.pattern) else null
    val arrivals = if (plan.needsVehicle && !FollowRules.anyComing(plan, vehicles.orEmpty(), System.currentTimeMillis())) emptyList() else ttc.arrivals(plan.lookupStopId)
    val asked = System.currentTimeMillis()
    return FollowRules.look(plan, arrivals, vehicles, memory.lastLive, asked, asked) to vehicles
  }

  private fun remember(next: Memory) {
    memory = next
    FollowStore.remember(this, next)
  }

  private fun finish() {
    FollowStore.clear(this)
    ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
    NotificationManagerCompat.from(this).cancel(FollowNotification.ID)
    stopSelf()
    FollowStore.onEnd?.invoke()
  }

  private fun isOnline(): Boolean {
    val manager = getSystemService(ConnectivityManager::class.java)
    return manager.getNetworkCapabilities(manager.activeNetwork ?: return false)
      ?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
  }

  private fun isNightNow() = (this as Context).isNight()

  /** Day and night have their own colours. */
  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    if (started) step()
  }

  /** Inexact on purpose: the app may not set exact alarms, and a few minutes do not matter while the bus is far. */
  private fun wakeAt(at: Long) {
    val delay = at - System.currentTimeMillis()
    getSystemService(AlarmManager::class.java)
      .setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + delay, wakeIntent())
  }

  private fun wakeIntent(): PendingIntent =
    PendingIntent.getBroadcast(this, FollowNotification.ID, Intent(WAKE).setPackage(packageName), PendingIntent.FLAG_IMMUTABLE)

  override fun onDestroy() {
    TtcJournal.of(this).keep(System.currentTimeMillis())
    main.removeCallbacksAndMessages(null)
    network.shutdown()
    if (started) {
      started = false
      unregisterReceiver(news)
      runCatching { getSystemService(ConnectivityManager::class.java).unregisterNetworkCallback(connection) }
      getSystemService(AlarmManager::class.java).cancel(wakeIntent())
      if (awake.isHeld) awake.release()
    }
    super.onDestroy()
  }

  companion object {
    internal const val STOP = "expo.modules.busfollow.STOP"
    private const val WAKE = "expo.modules.busfollow.WAKE"
    private const val MINUTE = 60_000L
    /** Taken anew at every step, so a stuck service cannot keep the phone awake. */
    private const val AWAKE_MS = 3 * MINUTE
    private const val ASK_AWAKE_MS = 30_000L
    /** An answer this young is good enough for a glance. */
    private const val GLANCE_MS = 20_000L

    /** Asked to start, and not there yet. */
    @Volatile private var pending = false

    fun start(context: Context) {
      FollowStore.plan(context)?.let { FollowNotification.prepareChannels(context, it) }
      pending = true
      try {
        ContextCompat.startForegroundService(context, Intent(context, FollowService::class.java))
      } catch (error: RuntimeException) {
        pending = false
        throw error
      }
    }

    /** A service stopped on its way to the front takes the app down with it. That one finds nothing to follow and leaves by itself. */
    fun stop(context: Context) {
      if (!pending) context.stopService(Intent(context, FollowService::class.java))
    }
  }
}
