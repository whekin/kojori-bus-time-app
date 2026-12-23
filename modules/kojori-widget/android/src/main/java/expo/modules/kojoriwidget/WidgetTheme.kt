package expo.modules.kojoriwidget

import android.content.Context
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Color
import android.os.Build
import android.widget.RemoteViews
import androidx.annotation.ColorRes
import androidx.core.content.ContextCompat
import org.json.JSONObject

// The widget is dressed as the app: in the app's own colours, or in the phone's (Android 12+)
// when those are chosen in the app's settings. The colours are day/night resources, so the widget
// always matches the phone's day or night. Only the colours of routes come from the synced app
// state, as day/night pairs.
//
// Colours are handed to RemoteViews so that the launcher, not this process,
// picks the day or night one when it applies the views (Android 12+). The
// launcher re-applies widgets when the phone switches between day and night,
// so the widget follows at once instead of at the next minute's refresh.
// Android 11 and earlier can only take one colour: there resource colours set
// in the layouts still follow, and route colours are one of four drawables.
object WidgetTheme {
  /** What a colour is for, in the app's palette and in the phone's. */
  enum class Ink(@ColorRes val app: Int, @ColorRes val device: Int) {
    SURFACE(R.color.widget_surface, R.color.widget_device_surface),
    RAISED(R.color.widget_surface_high, R.color.widget_device_surface_high),
    TEXT(R.color.widget_text, R.color.widget_device_text),
    DIM(R.color.widget_text_dim, R.color.widget_device_text_dim),
  }

  /** Puts views in the phone's colours when the app wears them. The app's own are already in the layouts. */
  fun dress(
    views: RemoteViews,
    root: JSONObject?,
    text: Map<Int, Ink> = emptyMap(),
    background: Map<Int, Ink> = emptyMap(),
    icon: Map<Int, Ink> = emptyMap(),
  ) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || root?.optString("colors") != "device") return
    text.forEach { (id, ink) -> views.setColorStateList(id, "setTextColor", ink.device) }
    background.forEach { (id, ink) -> views.setColorStateList(id, "setBackgroundTintList", ink.device) }
    icon.forEach { (id, ink) -> views.setColorStateList(id, "setImageTintList", ink.device) }
  }

  /** Fills a route's tag with the colour the route has in its trip, under white type. */
  fun setRouteTag(context: Context, views: RemoteViews, viewId: Int, root: JSONObject?, routeId: String) {
    val route = root?.optJSONObject("routeColors")?.optJSONObject(routeId)
    val accent = route?.optInt("accent", 0)?.coerceIn(0, TAGS.lastIndex) ?: 0
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      views.setColorStateList(
        viewId,
        "setBackgroundTintList",
        ColorStateList.valueOf(parseColor(route?.optString("fillLight")) { color(context, TAG_COLORS[accent], night = false) }),
        ColorStateList.valueOf(parseColor(route?.optString("fillDark")) { color(context, TAG_COLORS[accent], night = true) }),
      )
    } else {
      views.setInt(viewId, "setBackgroundResource", TAGS[accent])
    }
  }

  /** Sets a text colour from a resource, which the launcher resolves for its own day or night. */
  fun setTextColor(context: Context, views: RemoteViews, viewId: Int, @ColorRes colorRes: Int) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      views.setColorStateList(viewId, "setTextColor", colorRes)
    } else {
      views.setTextColor(viewId, ContextCompat.getColor(context, colorRes))
    }
  }

  private val TAGS = intArrayOf(R.drawable.widget_bus_chip, R.drawable.widget_bus_chip_1, R.drawable.widget_bus_chip_2, R.drawable.widget_bus_chip_3)
  private val TAG_COLORS = intArrayOf(R.color.widget_pill_0, R.color.widget_pill_1, R.color.widget_pill_2, R.color.widget_pill_3)

  private fun isNight(context: Context) =
    (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES

  /** A resource colour as it is in day or night, whatever the phone is in now. */
  private fun color(context: Context, @ColorRes res: Int, night: Boolean): Int {
    if (isNight(context) == night) return ContextCompat.getColor(context, res)
    val config = Configuration(context.resources.configuration).apply {
      uiMode = (uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or
        (if (night) Configuration.UI_MODE_NIGHT_YES else Configuration.UI_MODE_NIGHT_NO)
    }
    return ContextCompat.getColor(context.createConfigurationContext(config), res)
  }

  private inline fun parseColor(hex: String?, fallback: () -> Int): Int =
    if (hex.isNullOrBlank()) fallback() else runCatching { Color.parseColor(hex) }.getOrElse { fallback() }
}
