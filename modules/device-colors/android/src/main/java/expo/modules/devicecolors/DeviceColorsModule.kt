package expo.modules.devicecolors

import android.annotation.SuppressLint
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Reads the Material You palettes Android 12+ derives from the wallpaper:
 * five tonal palettes, each from tone 0 (white) to 1000 (black), as "#RRGGBB".
 */
class DeviceColorsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("DeviceColors")

    Function("getPalettes") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return@Function null
      val context = appContext.currentActivity ?: appContext.reactContext ?: return@Function null
      val ids = PALETTES.associateWith { palette -> TONES.associateWith { tone -> colorId(context, palette, tone) } }
      // A phone that renamed or dropped one of them gets Gzaap's colours rather than a half-read palette.
      if (ids.values.any { tones -> tones.values.any { it == 0 } }) return@Function null
      ids.mapValues { (_, tones) -> tones.entries.associate { (tone, id) -> tone.toString() to hex(context.getColor(id)) } }
    }
  }

  // The system_* colours are public framework resources since API 31; looking
  // them up by name keeps the table to two lists instead of 65 constants.
  @SuppressLint("DiscouragedApi")
  private fun colorId(context: android.content.Context, palette: String, tone: Int) =
    context.resources.getIdentifier("system_${palette}_$tone", "color", "android")

  private fun hex(color: Int) = String.format("#%06X", color and 0xFFFFFF)

  companion object {
    private val PALETTES = listOf("accent1", "accent2", "accent3", "neutral1", "neutral2")
    private val TONES = listOf(0, 10, 50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000)
  }
}
