package expo.modules.kojoriwidget

import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.res.Configuration
import android.util.TypedValue
import kotlin.math.max

/**
 * How tall the parts of the list are, in pixels, so that it shows whole rows and never half of one.
 * The sizes are those of the layouts: widget_top, widget_list_featured, widget_list_item.
 */
class WidgetRows private constructor(
  /** Above and below the content of the next departure. */
  val featuredPadding: Int,
  /** Above and below the content of every row after it. */
  val rowPadding: Int,
  /** A low widget has no room for the name of the stop. */
  val showsStop: Boolean,
) {
  companion object {
    private const val PADDING_DP = 12f
    private const val LIST_GAP_DP = 8f
    private const val SWAP_DP = 42f
    private const val HEADING_SP = 25f
    private const val STOP_SP = 18f
    private const val FEATURED_SP = 34f
    private const val COUNTDOWN_SP = 19f
    private const val ROW_SP = 24f
    private const val LOW_WIDGET_DP = 140f

    fun of(context: Context, appWidgetId: Int): WidgetRows {
      val metrics = context.resources.displayMetrics
      fun dp(value: Float) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value, metrics)
      // As a view rounds the sizes in its layout.
      fun sp(value: Float) = (TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, value, metrics) + 0.5f).toInt()

      val options = AppWidgetManager.getInstance(context).getAppWidgetOptions(appWidgetId)
      // The launcher gives the size upright as the narrowest and the tallest, and lying down the other way round.
      val upright = context.resources.configuration.orientation != Configuration.ORIENTATION_LANDSCAPE
      val height = options.getInt(
        if (upright) AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT else AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0,
      ).toFloat()
      val showsStop = height <= 0f || height >= LOW_WIDGET_DP
      val top = max(dp(SWAP_DP).toInt(), sp(HEADING_SP) + if (showsStop) sp(STOP_SP) else 0)
      val list = (dp(height) - 2 * dp(PADDING_DP) - dp(LIST_GAP_DP)).toInt() - top

      val featuredContent = sp(FEATURED_SP) + sp(COUNTDOWN_SP)
      val featuredPadding = dp(8f).toInt()
      val rowPadding = dp(5f).toInt()
      val left = list - featuredContent - 2 * featuredPadding
      val rows = left / (sp(ROW_SP) + 2 * rowPadding)
      if (rows < 1) {
        // Only the next departure: it takes all there is.
        val stretched = if (height > 0f) (list - featuredContent) / 2 else featuredPadding
        return WidgetRows(max(stretched, dp(4f).toInt()), rowPadding, showsStop)
      }
      return WidgetRows(featuredPadding, (left / rows - sp(ROW_SP)) / 2, showsStop)
    }
  }
}
