package expo.modules.kojoriwidget

import android.content.Context
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Color
import android.os.Build
import android.widget.RemoteViews
import androidx.annotation.ColorRes
import androidx.annotation.DrawableRes
import androidx.core.content.ContextCompat
import org.json.JSONObject

// Base widget colors come from day/night resources so the widget always
// matches the device theme, regardless of the theme selected inside the app.
// Android 12+ resource variants use wallpaper-derived Material You colors;
// older versions use the app's HILLSIDE palette. Only route colours come from
// the synced app state, as day/night pairs.
//
// Colours are handed to RemoteViews so that the launcher, not this process,
// picks the day or night one when it applies the views (Android 12+). The
// launcher re-applies widgets when the phone switches between day and night,
// so the widget follows at once instead of at the next minute's refresh.
// Android 11 and earlier can only take one colour: there resource colours set
// in the layouts still follow, route colours follow at the next refresh.
object WidgetTheme {
  data class DayNight(val day: Int, val night: Int)

  /**
   * The colour a route's number is written in, by the colour it has in its trip.
   * A route the app has not synced yet is written in plain text, not in another route's colour.
   */
  fun routeAccent(context: Context, root: JSONObject?, routeId: String): DayNight =
    pair(context, root?.optJSONObject("routeColors")?.optJSONObject(routeId), R.color.widget_text)

  /** The fill of a trip's pill: the trip's colour, as its card in the app, under white type. */
  fun tripPill(context: Context, snapshot: JSONObject?): Pill {
    val pill = snapshot?.optJSONObject("pill")
    val accent = pill?.optInt("accent", 0)?.coerceIn(0, PILLS.lastIndex) ?: 0
    return Pill(pair(context, pill, PILL_COLORS[accent]), PILLS[accent])
  }

  /** The pills of the original Kojori ↔ Tbilisi switch: 380's towards Kojori, 316's towards Tbilisi. */
  fun legacyPill(context: Context, root: JSONObject?, toKojori: Boolean): Pill {
    val palette = root?.optJSONObject("palette")
    val key = if (toKojori) "route380" else "route316"
    val index = if (toKojori) 0 else 1
    return Pill(
      DayNight(
        parseColor(palette?.optJSONObject("light")?.optString(key)) { color(context, PILL_COLORS[index], night = false) },
        parseColor(palette?.optJSONObject("dark")?.optString(key)) { color(context, PILL_COLORS[index], night = true) },
      ),
      PILLS[index],
    )
  }

  /** A pill's colours, and the drawable in the same colour for Android 11 and earlier. */
  data class Pill(val color: DayNight, @DrawableRes val fallback: Int)

  fun setTextColor(context: Context, views: RemoteViews, viewId: Int, color: DayNight) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      views.setColorInt(viewId, "setTextColor", color.day, color.night)
    } else {
      views.setTextColor(viewId, if (isNight(context)) color.night else color.day)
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

  fun setPill(views: RemoteViews, viewId: Int, pill: Pill) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      views.setColorStateList(
        viewId,
        "setBackgroundTintList",
        ColorStateList.valueOf(pill.color.day),
        ColorStateList.valueOf(pill.color.night),
      )
    } else {
      // No tint before Android 12: the drawable of the same route colour,
      // which resolves day or night by itself.
      views.setInt(viewId, "setBackgroundResource", pill.fallback)
    }
  }

  private val PILLS = intArrayOf(R.drawable.widget_pill_0, R.drawable.widget_pill_1, R.drawable.widget_pill_2, R.drawable.widget_pill_3)
  private val PILL_COLORS = intArrayOf(R.color.widget_pill_0, R.color.widget_pill_1, R.color.widget_pill_2, R.color.widget_pill_3)

  private fun pair(context: Context, json: JSONObject?, @ColorRes fallback: Int) = DayNight(
    parseColor(json?.optString("light")) { color(context, fallback, night = false) },
    parseColor(json?.optString("dark")) { color(context, fallback, night = true) },
  )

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
