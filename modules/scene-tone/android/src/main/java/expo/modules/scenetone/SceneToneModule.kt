package expo.modules.scenetone

import android.content.Context
import android.graphics.ColorMatrixColorFilter
import android.view.ViewGroup
import android.view.ViewTreeObserver
import android.widget.ImageView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.views.ExpoView

class SceneToneModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SceneTone")

    View(SceneToneView::class) {
      Prop("matrix") { view: SceneToneView, matrix: List<Float>? -> view.setMatrix(matrix) }
    }
  }
}

/**
 * Puts a colour filter on every picture inside it. Blending a tone over the whole map needs two
 * layers as big as the screen, and with those its tiles no longer fit into the graphics memory
 * Android gives an app: it then uploads them all again on every frame.
 */
class SceneToneView(context: Context, appContext: AppContext) : ExpoView(context, appContext), ViewTreeObserver.OnPreDrawListener {
  private var filter: ColorMatrixColorFilter? = null
  private var watched: ViewTreeObserver? = null

  init {
    // What it holds is placed by the camera and may lie anywhere outside of it.
    clipChildren = false
    clipToPadding = false
  }

  fun setMatrix(matrix: List<Float>?) {
    filter = matrix?.takeIf { it.size == 20 }?.let { ColorMatrixColorFilter(it.toFloatArray()) }
    invalidate()
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    watched = viewTreeObserver.also { it.addOnPreDrawListener(this) }
  }

  override fun onDetachedFromWindow() {
    // The observer may have been merged into the window's own since.
    watched?.takeIf { it.isAlive }?.removeOnPreDrawListener(this)
    viewTreeObserver.removeOnPreDrawListener(this)
    watched = null
    super.onDetachedFromWindow()
  }

  // A picture forgets its filter whenever it loads something new, so this looks before every frame.
  override fun onPreDraw(): Boolean {
    colour(this)
    return true
  }

  private fun colour(group: ViewGroup) {
    for (i in 0 until group.childCount) {
      when (val child = group.getChildAt(i)) {
        is ImageView -> if (child.colorFilter !== filter) child.colorFilter = filter
        is ViewGroup -> colour(child)
      }
    }
  }
}
