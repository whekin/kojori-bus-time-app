package expo.modules.scenelines

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.util.LruCache
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.views.ExpoView
import java.util.concurrent.Executors
import kotlin.math.ceil

data class Line(
  @Field val points: List<Float> = emptyList(),
  @Field val color: String = "#000000",
  @Field val width: Float = 1f,
  @Field val dash: List<Float>? = null,
) : Record

data class Drawing(
  @Field val left: Float = 0f,
  @Field val top: Float = 0f,
  @Field val width: Float = 0f,
  @Field val height: Float = 0f,
  @Field val lines: List<Line> = emptyList(),
  @Field val dots: List<Float> = emptyList(),
  @Field val dotColor: String = "#FFFFFF",
) : Record

class SceneLinesModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SceneLines")

    View(SceneLinesView::class) {
      Prop("drawing") { view: SceneLinesView, drawing: Drawing? -> view.show(drawing) }
    }
  }
}

/**
 * A piece of the trip's lines. react-native-svg draws on the main thread, 5 to 20 ms for each piece
 * that comes into view, and a map in flight stopped every time. This one draws on threads of its own.
 */
class SceneLinesView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val paint = Paint(Paint.FILTER_BITMAP_FLAG)
  private val frame = RectF()
  private var wanted: Drawing? = null
  private var picture: Bitmap? = null

  init {
    setWillNotDraw(false)
  }

  fun show(drawing: Drawing?) {
    if (drawing == wanted) return
    wanted = drawing
    val ready = drawing?.let { drawn.get(it) }
    // Until a new drawing is there the old one stays.
    if (ready != null || drawing == null) return put(ready)
    val density = resources.displayMetrics.density
    threads.execute {
      val made = drawn.get(drawing) ?: draw(drawing, density)?.also { drawn.put(drawing, it) }
      main.post { if (wanted === drawing && made != null) put(made) }
    }
  }

  private fun put(bitmap: Bitmap?) {
    picture = bitmap
    invalidate()
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val bitmap = picture ?: return
    frame.set(0f, 0f, width.toFloat(), height.toFloat())
    canvas.drawBitmap(bitmap, null, frame, paint)
  }

  private companion object {
    /** Flung back and forth, a map shows the same pieces again and again. */
    const val REMEMBERED_BYTES = 12 * 1024 * 1024
    val drawn = object : LruCache<Drawing, Bitmap>(REMEMBERED_BYTES) {
      override fun sizeOf(key: Drawing, value: Bitmap) = value.width * value.height * 4
    }
    val main = Handler(Looper.getMainLooper())
    val threads = Executors.newFixedThreadPool(2) { work ->
      Thread({
        Process.setThreadPriority(Process.THREAD_PRIORITY_BACKGROUND + Process.THREAD_PRIORITY_MORE_FAVORABLE)
        work.run()
      }, "scene-lines")
    }

    fun draw(drawing: Drawing, density: Float): Bitmap? {
      val width = ceil(drawing.width * density).toInt()
      val height = ceil(drawing.height * density).toInt()
      if (width <= 0 || height <= 0) return null
      val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(bitmap)
      canvas.scale(density, density)
      canvas.translate(-drawing.left, -drawing.top)
      val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
      }
      for (line in drawing.lines) {
        val path = Path()
        for (i in 0 until line.points.size - 1 step 2) {
          if (i == 0) path.moveTo(line.points[0], line.points[1]) else path.lineTo(line.points[i], line.points[i + 1])
        }
        stroke.color = Color.parseColor(line.color)
        stroke.strokeWidth = line.width
        stroke.pathEffect = line.dash?.takeIf { it.size == 2 }?.let { DashPathEffect(it.toFloatArray(), 0f) }
        canvas.drawPath(path, stroke)
      }
      val dot = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor(drawing.dotColor) }
      for (i in 0 until drawing.dots.size - 2 step 3) canvas.drawCircle(drawing.dots[i], drawing.dots[i + 1], drawing.dots[i + 2], dot)
      // In graphics memory at once, as the pictures under it are: see modules/still-images.
      val moved = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) bitmap.copy(Bitmap.Config.HARDWARE, false) else null
      if (moved != null) bitmap.recycle()
      return moved ?: bitmap
    }
  }
}
