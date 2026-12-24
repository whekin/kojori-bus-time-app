package expo.modules.kojoriwidget

import android.content.Context
import android.content.Intent
import android.appwidget.AppWidgetManager
import android.view.View
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import org.json.JSONObject
import java.util.Calendar

class WidgetListService : RemoteViewsService() {
  override fun onGetViewFactory(intent: Intent): RemoteViewsFactory {
    return WidgetListFactory(
      applicationContext,
      intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID),
    )
  }
}

// Colours are resources or day/night pairs (WidgetTheme), so the launcher picks
// the right ones when the phone switches between day and night.
class WidgetListFactory(
  private val context: Context,
  private val appWidgetId: Int,
) : RemoteViewsService.RemoteViewsFactory {
  private companion object {
    // Render every departure in a rolling 24-hour window. The synced state
    // carries a full week, so the list can cross midnight without reopening
    // the app and without an arbitrary row-count cutoff.
    const val DISPLAY_WINDOW_MS = 24L * 60 * 60 * 1000
    const val WEEK_MS = 7L * 24 * 60 * 60 * 1000
    const val COUNTDOWN_HIDE_BELOW_WIDTH_DP = 180
    const val COUNTDOWN_FULL_BELOW_WIDTH_DP = 250
  }

  private enum class RowType { DAY_HEADER, FEATURED_DEPARTURE, DEPARTURE }
  private enum class CountdownMode { HIDDEN, SHORT, FULL }
  private data class WidgetRow(
    val id: Long,
    val type: RowType,
    val label: String? = null,
    val bus: String? = null,
    val routeId: String? = null,
    val time: String? = null,
    val remainingMins: Int? = null,
    val until: String? = null,
    val isLastToday: Boolean = false,
  )
  private data class DepartureRow(
    val bus: String,
    val routeId: String,
    val time: String,
    val remainingMins: Int,
    val departureEpochMs: Long,
    /** The end of a usual time, or the departure itself. */
    val untilEpochMs: Long,
    val until: String?,
    val dayKey: Int,
  )

  private var direction: String = "kojori"
  private var countdownMode: CountdownMode = CountdownMode.FULL
  private var stopId: String = ""
  private var rows: List<WidgetRow> = emptyList()
  private var sizes = WidgetRows.of(context, appWidgetId)
  private var strings: JSONObject? = null
  private var stateRoot: JSONObject? = null

  override fun onCreate() {}

  override fun onDataSetChanged() {
    rows = emptyList()
    stopId = ""
    sizes = WidgetRows.of(context, appWidgetId)
    val stateJson = WidgetPrefs.getStateJson(context) ?: return
    val root = runCatching { JSONObject(stateJson) }.getOrNull() ?: return
    if (!isSupportedWidgetState(root)) return
    strings = root.optJSONObject("strings")
    stateRoot = root
    direction = WidgetPrefs.getDirection(context, appWidgetId)
    val snapshot = root.optJSONObject("directions")?.optJSONObject(direction) ?: return
    val items = WidgetSchedules.items(snapshot, System.currentTimeMillis())

    countdownMode = resolveCountdownMode()
    stopId = snapshot.optString("stopId", "")
    val syncedAtEpochMs = snapshot.optLong("syncedAtEpochMs", 0L)
    val nowMs = System.currentTimeMillis()
    val windowEndMs = nowMs + DISPLAY_WINDOW_MS
    val todayKey = localDayKey(nowMs)

    val departures = (0 until items.length()).mapNotNull { i ->
      val item = items.optJSONObject(i) ?: return@mapNotNull null
      val time = item.optString("time", "--:--")
      var departureEpochMs = item.optLong("departureEpochMs", 0L)
      if (departureEpochMs <= 0L && syncedAtEpochMs > 0L && item.has("minsUntilAtSync")) {
        departureEpochMs = syncedAtEpochMs + item.optInt("minsUntilAtSync", 0) * 60_000L
      }
      if (departureEpochMs <= 0L) return@mapNotNull null
      // The synced items cover a full week and the timetable repeats weekly
      // (Georgia has no DST), so past departures are projected forward to
      // their next weekly occurrence instead of expiring.
      if (departureEpochMs < nowMs && !snapshot.has("periodGroups")) {
        val weeksBehind = Math.floorDiv(nowMs - departureEpochMs, WEEK_MS) + 1
        departureEpochMs += weeksBehind * WEEK_MS
      }
      DepartureRow(
        bus = item.optString("bus", "--"),
        routeId = item.optString("routeId", item.optString("bus", "--")),
        time = time,
        remainingMins = Math.floorDiv(departureEpochMs - nowMs, 60_000L).toInt(),
        departureEpochMs = departureEpochMs,
        untilEpochMs = item.optLong("untilEpochMs", departureEpochMs),
        until = item.optString("until").ifBlank { null },
        dayKey = localDayKey(departureEpochMs),
      )
    }
      .sortedBy { it.departureEpochMs }
      .filter { it.untilEpochMs >= nowMs && it.departureEpochMs < windowEndMs }

    val lastTodayEpochMs = departures.lastOrNull { it.dayKey == todayKey }?.departureEpochMs
    val tomorrowLabel = localizedString("tomorrow", "Tomorrow")
    rows = buildList {
      // Today goes without saying.
      var previousDayKey = todayKey
      departures.forEachIndexed { index, row ->
        if (row.dayKey != previousDayKey) {
          add(
            WidgetRow(
              id = -row.dayKey.toLong(),
              type = RowType.DAY_HEADER,
              label = tomorrowLabel,
            ),
          )
          previousDayKey = row.dayKey
        }
        add(
          WidgetRow(
            id = row.departureEpochMs xor row.routeId.hashCode().toLong(),
            type = if (index == 0) RowType.FEATURED_DEPARTURE else RowType.DEPARTURE,
            bus = row.bus,
            routeId = row.routeId,
            time = row.time,
            remainingMins = row.remainingMins,
            until = row.until,
            isLastToday = row.departureEpochMs == lastTodayEpochMs,
          ),
        )
      }
    }
  }

  override fun onDestroy() {
    rows = emptyList()
  }

  override fun getCount(): Int = rows.size

  override fun getViewAt(position: Int): RemoteViews {
    val row = rows[position]
    return when (row.type) {
      RowType.DAY_HEADER -> dayHeaderRow(row)
      RowType.FEATURED_DEPARTURE -> featuredDepartureRow(row)
      RowType.DEPARTURE -> departureRow(row)
    }
  }

  override fun getLoadingView(): RemoteViews? = null
  override fun getViewTypeCount(): Int = RowType.entries.size
  override fun getItemId(position: Int): Long = rows[position].id
  override fun hasStableIds(): Boolean = false

  private fun dayHeaderRow(row: WidgetRow): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.widget_list_day_header)
    views.setTextViewText(R.id.day_label, row.label ?: "")
    WidgetTheme.dress(views, stateRoot, text = mapOf(R.id.day_label to WidgetTheme.Ink.DIM))
    setRowHeight(views, R.id.day_root, sizes.rowPadding)
    views.setOnClickFillInIntent(R.id.day_root, openAppIntent())
    return views
  }

  private fun featuredDepartureRow(row: WidgetRow): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.widget_list_featured)
    val bus = row.bus ?: "--"
    val countdown = featuredCountdownLabel(row.remainingMins, row.until)

    views.setTextViewText(R.id.featured_bus, bus)
    WidgetTheme.setRouteTag(context, views, R.id.featured_bus, stateRoot, row.routeId ?: bus)
    views.setTextViewText(R.id.featured_time, row.time ?: "--:--")
    views.setTextViewText(
      R.id.featured_countdown,
      if (row.isLastToday) "$countdown · ${localizedString("lastToday", "Last bus today")}" else countdown,
    )
    WidgetTheme.dress(
      views, stateRoot,
      text = mapOf(R.id.featured_time to WidgetTheme.Ink.TEXT, R.id.featured_countdown to WidgetTheme.Ink.DIM),
      background = mapOf(R.id.featured_root to WidgetTheme.Ink.RAISED),
    )
    setRowHeight(views, R.id.featured_root, sizes.featuredPadding)
    views.setOnClickFillInIntent(R.id.featured_root, openAppIntent())
    return views
  }

  private fun departureRow(row: WidgetRow): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.widget_list_item)
    val bus = row.bus ?: "--"

    views.setTextViewText(R.id.item_bus, bus)
    WidgetTheme.setRouteTag(context, views, R.id.item_bus, stateRoot, row.routeId ?: bus)
    views.setTextViewText(R.id.item_time, row.time ?: "--:--")
    // In a narrow widget the day that follows says it: "Tomorrow" stands right below the last bus.
    val note = when {
      countdownMode == CountdownMode.HIDDEN -> ""
      row.isLastToday -> localizedString("lastToday", "Last bus today")
      else -> countdownLabel(row.remainingMins, row.until)
    }
    views.setTextViewText(R.id.item_countdown, note)
    WidgetTheme.dress(
      views, stateRoot,
      text = mapOf(R.id.item_time to WidgetTheme.Ink.TEXT, R.id.item_countdown to WidgetTheme.Ink.DIM),
    )
    setRowHeight(views, R.id.item_root, sizes.rowPadding)
    views.setOnClickFillInIntent(R.id.item_root, openAppIntent())
    return views
  }

  private fun setRowHeight(views: RemoteViews, viewId: Int, padding: Int) {
    views.setViewPadding(viewId, sidePadding, padding, sidePadding, padding)
  }

  private val sidePadding = (10 * context.resources.displayMetrics.density).toInt()

  private fun localizedString(key: String, fallback: String): String {
    return strings?.optString(key, fallback)?.ifBlank { fallback } ?: fallback
  }

  // Narrow widgets show only the departure time; medium ones a short countdown,
  // which fits in Russian too; wide ones the full label.
  private fun countdownLabel(remainingMins: Int?, until: String?): String {
    if (remainingMins == null) return ""
    if (remainingMins <= 0) return dueLabel(until)
    return relativeLabel(remainingMins, countdownMode != CountdownMode.FULL)
  }

  // Once a usual time has begun, what matters is how long the bus is worth waiting for.
  private fun dueLabel(until: String?) =
    if (until == null) localizedString("now", "now") else localizedString("until", "until {time}").replace("{time}", until)

  // It has a line of its own, in the narrowest widget too.
  private fun featuredCountdownLabel(remainingMins: Int?, until: String?): String {
    if (remainingMins == null || remainingMins <= 0) return dueLabel(until)
    return relativeLabel(remainingMins, compact = false)
  }

  // Departures an hour or more out still get a countdown — the list spans a
  // rolling 24 hours, so hiding them left most rows without one.
  private fun relativeLabel(remainingMins: Int, compact: Boolean): String {
    if (remainingMins < 60) {
      val key = if (compact) "countdownCompactMinutes" else "inMinutes"
      val fallback = if (compact) "{minutes} min" else "in {minutes} mins"
      return localizedString(key, fallback).replace("{minutes}", remainingMins.toString())
    }

    val hours = remainingMins / 60
    val minutes = remainingMins % 60
    val key = when {
      compact && minutes == 0 -> "countdownCompactWholeHours"
      compact -> "countdownCompactHours"
      minutes == 0 -> "countdownWholeHours"
      else -> "countdownHours"
    }
    val fallback = when {
      compact && minutes == 0 -> "{hours}h"
      compact -> "{hours}h {minutes}m"
      minutes == 0 -> "in {hours}h"
      else -> "in {hours}h {minutes}m"
    }
    return localizedString(key, fallback)
      .replace("{hours}", hours.toString())
      .replace("{minutes}", minutes.toString())
  }

  private fun localDayKey(epochMs: Long): Int {
    val calendar = Calendar.getInstance(java.util.TimeZone.getTimeZone("Asia/Tbilisi")).apply { timeInMillis = epochMs }
    return calendar.get(Calendar.YEAR) * 1000 + calendar.get(Calendar.DAY_OF_YEAR)
  }

  private fun resolveCountdownMode(): CountdownMode {
    if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID) return CountdownMode.FULL
    val options = AppWidgetManager.getInstance(context).getAppWidgetOptions(appWidgetId)
    val minWidth = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0)
    return when {
      minWidth <= 0 -> CountdownMode.SHORT
      minWidth in 1 until COUNTDOWN_HIDE_BELOW_WIDTH_DP -> CountdownMode.HIDDEN
      minWidth in COUNTDOWN_HIDE_BELOW_WIDTH_DP until COUNTDOWN_FULL_BELOW_WIDTH_DP -> CountdownMode.SHORT
      else -> CountdownMode.FULL
    }
  }

  private fun openAppIntent() = baseActionIntent(stopId).apply {
    action = "expo.modules.kojoriwidget.OPEN_APP"
    putExtra("direction", direction)
    putExtra("stop_id", stopId)
  }

  private fun baseActionIntent(seed: String): Intent {
    return Intent().apply {
      putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
      putExtra("action_token", WidgetPrefs.getActionToken(context))
      data = android.net.Uri.parse("kojoriwidget://$seed/$appWidgetId")
    }
  }
}
