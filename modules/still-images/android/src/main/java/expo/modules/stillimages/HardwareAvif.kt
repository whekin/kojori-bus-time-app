package expo.modules.stillimages

import android.content.Context
import android.graphics.Bitmap
import android.graphics.drawable.BitmapDrawable
import android.os.Build
import com.bumptech.glide.Glide
import com.bumptech.glide.Registry
import com.bumptech.glide.integration.avif.AvifByteBufferBitmapDecoder
import com.bumptech.glide.integration.avif.AvifStreamBitmapDecoder
import com.bumptech.glide.load.Options
import com.bumptech.glide.load.ResourceDecoder
import com.bumptech.glide.load.engine.Resource
import com.bumptech.glide.load.engine.bitmap_recycle.BitmapPool
import com.bumptech.glide.load.resource.bitmap.BitmapDrawableDecoder
import com.bumptech.glide.load.resource.bitmap.BitmapResource
import java.io.InputStream
import java.nio.ByteBuffer

/**
 * Moves a decoded picture into graphics memory while still on the decoding thread. Otherwise the
 * thread that draws the frames does it, when the picture is first seen: a map in flight then stops
 * for a frame or two at every new tile. Such pictures also do not count towards the graphics memory
 * that Android allows an app for its cache.
 *
 * Nothing can be drawn on them any more: an AVIF with `blurRadius` or another transformation would
 * have to stay out of here. Glide's own word on that (ALLOW_HARDWARE_CONFIG) says no to all of ours.
 */
private class IntoGraphicsMemory<T : Any>(
  private val decoder: ResourceDecoder<T, Bitmap>,
  private val pool: BitmapPool,
) : ResourceDecoder<T, Bitmap> {
  override fun handles(source: T, options: Options) = decoder.handles(source, options)

  override fun decode(source: T, width: Int, height: Int, options: Options): Resource<Bitmap>? {
    val decoded = decoder.decode(source, width, height, options) ?: return null
    // Null when the phone has no more room for them; the plain picture works too.
    val moved = decoded.get().copy(Bitmap.Config.HARDWARE, false) ?: return decoded
    decoded.recycle()
    return BitmapResource.obtain(moved, pool)
  }
}

/** Glide itself keeps to hardware pictures only since Android 9; earlier ones have bugs with them. */
internal fun keepAvifInGraphicsMemory(context: Context) {
  if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return
  val glide = Glide.get(context)
  val registry = glide.registry
  val pool = glide.bitmapPool
  val buffers = AvifByteBufferBitmapDecoder(pool)
  val fromBuffer = IntoGraphicsMemory(buffers, pool)
  val fromStream = IntoGraphicsMemory(AvifStreamBitmapDecoder(registry.imageHeaderParsers, buffers, glide.arrayPool), pool)
  // Before the decoders that Glide's AVIF library has registered for the same four.
  registry
    .prepend(Registry.BUCKET_BITMAP, ByteBuffer::class.java, Bitmap::class.java, fromBuffer)
    .prepend(Registry.BUCKET_BITMAP_DRAWABLE, ByteBuffer::class.java, BitmapDrawable::class.java, BitmapDrawableDecoder(context.resources, fromBuffer))
    .prepend(Registry.BUCKET_BITMAP, InputStream::class.java, Bitmap::class.java, fromStream)
    .prepend(Registry.BUCKET_BITMAP_DRAWABLE, InputStream::class.java, BitmapDrawable::class.java, BitmapDrawableDecoder(context.resources, fromStream))
}
