package expo.modules.kojoriwidget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject

open class KojoriBusWidgetProvider : AppWidgetProvider() {
  override fun onReceive(context: Context, intent: Intent) {
    super.onReceive(context, intent)

    when (intent.action) {
      ACTION_SET_DIRECTION -> {
        if (!isTrustedWidgetAction(context, intent)) return
        val nextDirection = intent.getStringExtra(EXTRA_DIRECTION) ?: return
        val switchedId = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, -1)
        WidgetPrefs.setDirection(context, nextDirection, switchedId)
        refreshAll(context, switchedId)
      }
      ACTION_REFRESH -> {
        if (!isTrustedWidgetAction(context, intent)) return
        WidgetPrefs.setRefreshingUntil(context, System.currentTimeMillis() + REFRESH_ANIMATION_MS)
        scheduleRefreshAnimationClear(context)
        refreshAll(context)
      }
      ACTION_TICK -> {
        if (!isTrustedWidgetAction(context, intent)) return
        refreshAll(context)
      }
      ACTION_CLEAR_REFRESH_ANIMATION -> {
        if (!isTrustedWidgetAction(context, intent)) return
        WidgetPrefs.clearRefreshing(context)
        refreshAll(context)
      }
      ACTION_OPEN_APP -> {
        if (!isTrustedWidgetAction(context, intent)) return
        val widgetId = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, -1)
        val direction = intent.getStringExtra(EXTRA_DIRECTION) ?: WidgetPrefs.getDirection(context, widgetId)
        val stopId = intent.getStringExtra(EXTRA_STOP_ID) ?: ""
        context.startActivity(appIntent(context, direction, stopId))
      }
    }
  }

  override fun onUpdate(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetIds: IntArray,
  ) {
    scheduleMinuteTick(context)
    appWidgetIds.forEach { appWidgetId ->
      updateWidget(context, appWidgetManager, appWidgetId)
    }
  }

  override fun onEnabled(context: Context) {
    super.onEnabled(context)
    scheduleMinuteTick(context)
  }

  override fun onDisabled(context: Context) {
    super.onDisabled(context)
    // onDisabled fires per provider class (size), but the tick alarm is shared:
    // keep it while any other widget size is still on the home screen.
    if (!hasAnyWidgets(context)) cancelMinuteTick(context)
  }

  override fun onAppWidgetOptionsChanged(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetId: Int,
    newOptions: android.os.Bundle,
  ) {
    super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions)
    // The rows depend on the size of the widget (countdown, height), so re-query them.
    appWidgetManager.notifyAppWidgetViewDataChanged(intArrayOf(appWidgetId), R.id.widget_list)
    updateWidget(context, appWidgetManager, appWidgetId)
  }

  companion object {
    private const val ACTION_SET_DIRECTION = "expo.modules.kojoriwidget.SET_DIRECTION"
    private const val ACTION_REFRESH = "expo.modules.kojoriwidget.REFRESH"
    private const val ACTION_TICK = "expo.modules.kojoriwidget.TICK"
    private const val ACTION_CLEAR_REFRESH_ANIMATION = "expo.modules.kojoriwidget.CLEAR_REFRESH_ANIMATION"
    private const val ACTION_OPEN_APP = "expo.modules.kojoriwidget.OPEN_APP"
    private const val EXTRA_DIRECTION = "direction"
    private const val EXTRA_STOP_ID = "stop_id"
    private const val EXTRA_ACTION_TOKEN = "action_token"
    private const val TICK_INTERVAL_MS = 60_000L
    private const val TICK_REQUEST_CODE = 9999
    private const val CLEAR_REFRESH_REQUEST_CODE = 10000
    private const val OPEN_APP_REQUEST_CODE = 10001
    private const val REFRESH_ANIMATION_MS = 1800L

    private val PROVIDER_CLASSES: Array<Class<out KojoriBusWidgetProvider>> = arrayOf(
      KojoriBusWidgetProvider::class.java,
      KojoriBusWidget2x2::class.java,
      KojoriBusWidget3x3::class.java,
    )

    fun refreshAll(context: Context, switchedId: Int = -1) {
      val appWidgetManager = AppWidgetManager.getInstance(context)
      for (cls in PROVIDER_CLASSES) {
        val component = ComponentName(context, cls)
        val appWidgetIds = appWidgetManager.getAppWidgetIds(component)
        if (appWidgetIds.isEmpty()) continue
        appWidgetManager.notifyAppWidgetViewDataChanged(appWidgetIds, R.id.widget_list)
        appWidgetIds.forEach { appWidgetId ->
          updateWidget(context, appWidgetManager, appWidgetId, switched = appWidgetId == switchedId)
        }
      }
    }

    private fun hasAnyWidgets(context: Context): Boolean {
      val appWidgetManager = AppWidgetManager.getInstance(context)
      return PROVIDER_CLASSES.any { cls ->
        appWidgetManager.getAppWidgetIds(ComponentName(context, cls)).isNotEmpty()
      }
    }

    private fun updateWidget(
      context: Context,
      appWidgetManager: AppWidgetManager,
      appWidgetId: Int,
      switched: Boolean = false,
    ) {
      val views = RemoteViews(context.packageName, R.layout.kojori_bus_widget)
      val currentDirection = WidgetPrefs.getDirection(context, appWidgetId)
      val stateJson = WidgetPrefs.getStateJson(context)
      val root = stateJson?.let { runCatching { JSONObject(it) }.getOrNull() }

      bindTop(context, appWidgetId, views, root, currentDirection)

      val listIntent = Intent(context, WidgetListService::class.java).apply {
        putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
        data = Uri.parse(toUri(Intent.URI_INTENT_SCHEME))
      }
      views.setRemoteAdapter(R.id.widget_list, listIntent)
      views.setPendingIntentTemplate(R.id.widget_list, widgetCollectionPendingIntent(context, appWidgetId))

      val snapshot = root
        ?.optJSONObject("directions")
        ?.optJSONObject(currentDirection)
      // Without a trip there are no rows to tap: all of the widget opens the app, which asks for the first one.
      val hasTrip = isSupportedWidgetState(root) && snapshot != null && root?.optJSONArray("favoriteOrder")?.length() != 0
      views.setOnClickPendingIntent(android.R.id.background, if (hasTrip) null else openAppPendingIntent(context))

      if (stateJson.isNullOrBlank() || !isSupportedWidgetState(root)) {
        bindEmptyState(context, views, root)
        appWidgetManager.updateAppWidget(appWidgetId, views)
        return
      }

      if (snapshot == null) {
        bindEmptyState(context, views, root)
        appWidgetManager.updateAppWidget(appWidgetId, views)
        return
      }

      val message = snapshot.optString("message", "")
      val items = snapshot.optJSONArray("items")
      val hadSnapshotItems = items != null && items.length() > 0
      val hasItems = hasUpcomingItems(snapshot)
      val displayMessage = when {
        snapshot.optString("status") == "error" -> message.ifBlank { root.localizedString("openAppToRefresh", context.getString(R.string.widget_open_app_to_refresh)) }
        !hasItems && hadSnapshotItems -> root.localizedString("openAppToRefresh", context.getString(R.string.widget_open_app_to_refresh))
        message.isBlank() -> root.localizedString("noDeparturesSoon", context.getString(R.string.widget_no_departures_soon))
        else -> message
      }

      views.setTextViewText(R.id.widget_message, displayMessage)
      if (snapshot.optString("status") == "error") {
        WidgetTheme.setTextColor(context, views, R.id.widget_message, R.color.widget_warning)
      } else {
        WidgetTheme.dress(views, root, text = mapOf(R.id.widget_message to WidgetTheme.Ink.DIM))
      }

      views.setViewVisibility(R.id.widget_message, if (hasItems) View.GONE else View.VISIBLE)
      views.setViewVisibility(R.id.widget_list, if (hasItems) View.VISIBLE else View.GONE)
      // The next bus of the other trip, not wherever the last list was scrolled.
      if (switched && hasItems) views.setScrollPosition(R.id.widget_list, 0)
      appWidgetManager.updateAppWidget(appWidgetId, views)
    }

    // The list factory projects past departures forward week by week (the
    // timetable repeats weekly), so any item with a resolvable departure time
    // counts as upcoming — the widget never falls back to "open app to refresh".
    private fun hasUpcomingItems(snapshot: JSONObject): Boolean {
      val now = System.currentTimeMillis()
      val items = WidgetSchedules.items(snapshot, now)
      val syncedAtEpochMs = snapshot.optLong("syncedAtEpochMs", 0L)

      for (index in 0 until items.length()) {
        val item = items.optJSONObject(index) ?: continue
        val epoch = item.optLong("departureEpochMs", 0L)
        if (snapshot.has("periodGroups")) {
          if (item.optLong("untilEpochMs", epoch) >= now && epoch < now + 24L * 60 * 60 * 1000) return true
        } else if (epoch > 0L) return true
        if (syncedAtEpochMs > 0L && item.has("minsUntilAtSync")) return true
      }

      return false
    }

    /** Where the trip goes, where it is boarded, and the switch to the next trip. */
    private fun bindTop(
      context: Context,
      appWidgetId: Int,
      views: RemoteViews,
      root: JSONObject?,
      currentDirection: String,
    ) {
      val snapshot = root?.optJSONObject("directions")?.optJSONObject(currentDirection)
      val order = root?.optJSONArray("favoriteOrder")
      val title: String
      val next: String?
      val label: String
      if (order != null) {
        val ids = (0 until order.length()).map { order.optString(it) }
        title = snapshot?.optString("title", "") ?: ""
        next = if (ids.size < 2) null else ids[(ids.indexOf(currentDirection).coerceAtLeast(0) + 1) % ids.size]
        label = "$title. ${root.localizedString("nextFavorite", context.getString(R.string.widget_next_favorite))}."
      } else {
        // Before the app has synced its trips there are only the two ways of the Kojori buses.
        val toKojori = currentDirection == "kojori"
        title = root.localizedString(
          if (toKojori) "cityKojori" else "cityTbilisi",
          if (toKojori) context.getString(R.string.widget_city_kojori) else "Tbilisi",
        )
        next = if (toKojori) "tbilisi" else "kojori"
        label = title
      }

      views.setTextViewText(R.id.widget_title, title)
      // A name the rider gave is no destination.
      views.setViewVisibility(R.id.widget_arrow, if (snapshot?.optBoolean("named") == true) View.GONE else View.VISIBLE)
      val stop = snapshot?.optString("stopLabel", "") ?: ""
      views.setTextViewText(R.id.widget_stop, stop)
      val showsStop = stop.isNotBlank() && WidgetRows.of(context, appWidgetId).showsStop
      views.setViewVisibility(R.id.widget_stop, if (showsStop) View.VISIBLE else View.GONE)

      views.setViewVisibility(R.id.widget_swap, if (next == null) View.GONE else View.VISIBLE)
      if (next != null) {
        val pending = directionPendingIntent(context, appWidgetId, next)
        views.setContentDescription(R.id.widget_swap, label)
        views.setOnClickPendingIntent(R.id.widget_swap, pending)
        views.setOnClickPendingIntent(R.id.widget_heading, pending)
      } else {
        // The launcher keeps what the last update has set. A heading that did nothing would also take the tap from the rest.
        views.setOnClickPendingIntent(R.id.widget_heading, if (order?.length() == 0) openAppPendingIntent(context) else null)
      }
      WidgetTheme.dress(
        views, root,
        text = mapOf(R.id.widget_title to WidgetTheme.Ink.TEXT, R.id.widget_stop to WidgetTheme.Ink.DIM),
        background = mapOf(android.R.id.background to WidgetTheme.Ink.SURFACE, R.id.widget_swap_icon to WidgetTheme.Ink.RAISED),
        icon = mapOf(R.id.widget_arrow to WidgetTheme.Ink.TEXT, R.id.widget_swap_icon to WidgetTheme.Ink.TEXT),
      )
    }

    private fun bindEmptyState(
      context: Context, views: RemoteViews, root: JSONObject?,
    ) {
      views.setTextViewText(R.id.widget_message, root.localizedString("openAppToLoad", context.getString(R.string.widget_open_app_to_load)))
      WidgetTheme.dress(views, root, text = mapOf(R.id.widget_message to WidgetTheme.Ink.DIM))
      views.setViewVisibility(R.id.widget_list, View.GONE)
      views.setViewVisibility(R.id.widget_message, View.VISIBLE)
    }

    private fun JSONObject?.localizedString(key: String, fallback: String): String {
      return this?.optJSONObject("strings")?.optString(key, fallback)?.ifBlank { fallback } ?: fallback
    }

    private fun widgetCollectionPendingIntent(context: Context, appWidgetId: Int): PendingIntent {
      val intent = Intent(context, KojoriBusWidgetProvider::class.java).apply {
        putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
        putExtra(EXTRA_ACTION_TOKEN, WidgetPrefs.getActionToken(context))
      }
      return PendingIntent.getBroadcast(
        context,
        appWidgetId + 7000,
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE,
      )
    }

    /** The app at a trip and its stop, or without a trip where it asks for the first one: see _layout.tsx. */
    private fun appIntent(context: Context, direction: String, stopId: String): Intent {
      val uri = Uri.Builder().scheme("kojoribs").authority("").apply {
        if (direction == "kojori" || direction == "tbilisi") {
          appendQueryParameter("widgetMode", direction); appendQueryParameter("widgetStopId", stopId)
        } else appendQueryParameter("widgetFavoriteId", direction)
      }.build()
      return Intent(Intent.ACTION_VIEW, uri).apply {
        setPackage(context.packageName)
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
      }
    }

    private fun openAppPendingIntent(context: Context): PendingIntent =
      PendingIntent.getActivity(
        context, OPEN_APP_REQUEST_CODE, appIntent(context, "", ""),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )

    private fun directionPendingIntent(
      context: Context, appWidgetId: Int, direction: String,
    ): PendingIntent {
      val intent = Intent(context, KojoriBusWidgetProvider::class.java).apply {
        action = ACTION_SET_DIRECTION
        putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
        putExtra(EXTRA_DIRECTION, direction)
        putExtra(EXTRA_ACTION_TOKEN, WidgetPrefs.getActionToken(context))
      }
      return PendingIntent.getBroadcast(
        context, appWidgetId + if (direction == "kojori") 100 else 200,
        intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
    }

    private fun isTrustedWidgetAction(context: Context, intent: Intent): Boolean {
      return intent.getStringExtra(EXTRA_ACTION_TOKEN) == WidgetPrefs.getActionToken(context)
    }

    private fun tickPendingIntent(context: Context): PendingIntent {
      val intent = Intent(context, KojoriBusWidgetProvider::class.java).apply {
        action = ACTION_TICK
        putExtra(EXTRA_ACTION_TOKEN, WidgetPrefs.getActionToken(context))
      }
      return PendingIntent.getBroadcast(
        context, TICK_REQUEST_CODE, intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
    }

    private fun clearRefreshAnimationPendingIntent(context: Context): PendingIntent {
      val intent = Intent(context, KojoriBusWidgetProvider::class.java).apply {
        action = ACTION_CLEAR_REFRESH_ANIMATION
        putExtra(EXTRA_ACTION_TOKEN, WidgetPrefs.getActionToken(context))
      }
      return PendingIntent.getBroadcast(
        context, CLEAR_REFRESH_REQUEST_CODE, intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
    }

    private fun scheduleMinuteTick(context: Context) {
      val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      alarmManager.setInexactRepeating(
        AlarmManager.ELAPSED_REALTIME,
        SystemClock.elapsedRealtime() + TICK_INTERVAL_MS,
        TICK_INTERVAL_MS,
        tickPendingIntent(context),
      )
    }

    private fun scheduleRefreshAnimationClear(context: Context) {
      val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      alarmManager.set(
        AlarmManager.ELAPSED_REALTIME,
        SystemClock.elapsedRealtime() + REFRESH_ANIMATION_MS,
        clearRefreshAnimationPendingIntent(context),
      )
    }

    private fun cancelMinuteTick(context: Context) {
      val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      alarmManager.cancel(tickPendingIntent(context))
      alarmManager.cancel(clearRefreshAnimationPendingIntent(context))
    }

  }
}
