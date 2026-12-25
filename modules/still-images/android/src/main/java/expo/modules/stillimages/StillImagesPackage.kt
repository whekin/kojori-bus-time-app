package expo.modules.stillimages

import android.app.Application
import android.content.Context
import com.bumptech.glide.Glide
import com.bumptech.glide.GlideBuilder
import com.bumptech.glide.load.engine.executor.GlideExecutor
import com.bumptech.glide.request.RequestOptions
import com.github.penfeizhou.animation.glide.AnimationDecoderOption
import expo.modules.core.interfaces.ApplicationLifecycleListener
import expo.modules.core.interfaces.Package

private const val DECODERS = 4

/**
 * expo-image hands every AVIF to its animated-image decoder, still or not: each
 * map tile then keeps a player with buffers of its own and ignores
 * `decodeFormat`. Gzaap has no animated AVIF, so they all decode as bitmaps.
 *
 * The option has to be there before the first image. Only expo-image may hold
 * the AppGlideModule, and it turns Glide's manifest modules off, so Glide is
 * started here by hand; expo-image's own settings still apply on top.
 */
class StillImagesPackage : Package {
  override fun createApplicationLifecycleListeners(context: Context): List<ApplicationLifecycleListener> =
    listOf(object : ApplicationLifecycleListener {
      override fun onCreate(application: Application) {
        val still = RequestOptions().set(AnimationDecoderOption.DISABLE_ANIMATION_AVIF_DECODER, true)
        // Pictures from inside the app are decoded on this executor. By default it has one thread, and
        // the last of ten new map tiles waited up to 0.2 s for its turn.
        val decoders = GlideExecutor.newDiskCacheBuilder().setThreadCount(DECODERS).build()
        Glide.init(application, GlideBuilder().setDefaultRequestOptions(still).setDiskCacheExecutor(decoders))
        keepAvifInGraphicsMemory(application)
      }
    })
}
