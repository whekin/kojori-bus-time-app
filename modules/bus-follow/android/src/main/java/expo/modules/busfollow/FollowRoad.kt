package expo.modules.busfollow

import android.content.Context
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.view.View as AndroidView
import androidx.core.content.ContextCompat
import kotlin.math.roundToInt

internal fun Context.isNight() =
  resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES

internal fun FollowPlan.busPicture(look: Look) = when (look) {
  Look.DRIVING -> if (minibus) R.drawable.follow_minibus else R.drawable.follow_bus
  Look.PARKED -> if (minibus) R.drawable.follow_minibus_parked else R.drawable.follow_bus_parked
  Look.EXPECTED, Look.GONE -> if (minibus) R.drawable.follow_minibus_expected else R.drawable.follow_bus_expected
}

/**
 * The bus on its road to the rider's stop, as src/components/approach-road.tsx draws it on the next bus's card. For
 * Android before 16, which has no such progress bar of its own.
 */
internal object FollowRoad {
  private const val ROAD = 7f
  private const val STOP = 5f

  /** `short` leaves out the stops, for the little room beside the words. */
  fun draw(context: Context, plan: FollowPlan, view: View, widthDp: Int, heightDp: Int, color: Int, short: Boolean): Bitmap {
    val density = context.resources.displayMetrics.density
    val bitmap = Bitmap.createBitmap((widthDp * density).roundToInt(), (heightDp * density).roundToInt(), Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    canvas.scale(density, density)
    if (context.resources.configuration.layoutDirection == AndroidView.LAYOUT_DIRECTION_RTL) canvas.scale(-1f, 1f, widthDp / 2f, 0f)

    val busHeight = if (short) 20f else 28f
    val signHeight = heightDp - 2f
    val roadY = heightDp - 9f
    fun picture(id: Int, height: Float, centre: Float, foot: Float) {
      val drawable = ContextCompat.getDrawable(context, id) ?: return
      val width = height * drawable.intrinsicWidth / drawable.intrinsicHeight
      canvas.save()
      canvas.translate(centre - width / 2, foot - height)
      canvas.scale(width / drawable.intrinsicWidth, height / drawable.intrinsicHeight)
      drawable.setBounds(0, 0, drawable.intrinsicWidth, drawable.intrinsicHeight)
      drawable.draw(canvas)
      canvas.restore()
    }

    val parked = view.look == Look.PARKED
    val here = plan.start?.here == true
    val half = busHeight * 0.98f
    // Parked, the bus stands behind the sign of the stop it leaves from.
    val begin = if (parked) signHeight * 0.32f + half else half
    val end = widthDp - signHeight * (if (short) 0.3f else 0.34f)
    val roadEnd = if (parked && here) widthDp - 4f else end
    // Arrived, its front is at the sign.
    val arrived = end - half
    val bus = begin + (arrived - begin) * view.position / 1000f

    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { strokeWidth = ROAD; style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND; this.color = color }
    if (view.look == Look.EXPECTED || view.look == Look.GONE) {
      paint.alpha = 110
      paint.strokeCap = Paint.Cap.BUTT
      paint.pathEffect = DashPathEffect(floatArrayOf(9f, 6f), 0f)
      canvas.drawLine(4f, roadY, roadEnd, roadY, paint)
    } else {
      paint.alpha = 77
      canvas.drawLine(4f, roadY, roadEnd, roadY, paint)
      paint.alpha = 255
      canvas.drawLine(bus.coerceAtMost(roadEnd), roadY, roadEnd, roadY, paint)
      if (view.stopsShown && !short) {
        val dot = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = if (context.isNight()) 0xFF2A2547.toInt() else 0xFFFFFAF0.toInt() }
        for (stop in 1..FollowState.STOPS) {
          canvas.drawCircle(half + begin + (arrived - begin) * (1000 - stop * FollowState.STOP_GAP) / 1000f, roadY, STOP / 2, dot)
        }
      }
    }
    // Every other stop has a smaller sign than the rider's, as on the map.
    if (parked) picture(if (here) R.drawable.follow_sign else R.drawable.follow_sign_first, if (here) signHeight else signHeight * 0.78f, signHeight * 0.3f, heightDp - 1f)
    if (!(parked && here)) picture(R.drawable.follow_sign, signHeight, end, heightDp - 1f)
    picture(plan.busPicture(view.look), busHeight, bus, roadY + 4f)
    return bitmap
  }
}
