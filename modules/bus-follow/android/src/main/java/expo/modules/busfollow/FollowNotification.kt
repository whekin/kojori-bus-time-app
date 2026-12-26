package expo.modules.busfollow

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.text.SpannableString
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.text.style.StyleSpan
import android.widget.RemoteViews
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.graphics.drawable.IconCompat

/**
 * The followed bus on the lock screen and in the shade. Android 16 and newer draw it as a Live Update; there the system
 * lays everything out, so the bus, the road and the sign go in as the parts of its progress bar. Older ones get the same
 * picture drawn by FollowRoad.
 */
internal object FollowNotification {
  const val ID = 380
  /** Silent, yet not of low importance: phones may keep those off the lock screen. */
  private const val CHANNEL = "follow"
  /** Rings once, when it is time to go. */
  private const val SOON_CHANNEL = "follow_soon"

  fun prepareChannels(context: Context, plan: FollowPlan) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = context.getSystemService(NotificationManager::class.java)
    fun channel(id: String, name: String) = NotificationChannel(id, name, NotificationManager.IMPORTANCE_DEFAULT).apply {
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      setShowBadge(false)
    }
    manager.createNotificationChannel(channel(CHANNEL, plan.word("channel")).apply {
      setSound(null, null)
      enableVibration(false)
    })
    manager.createNotificationChannel(channel(SOON_CHANNEL, plan.word("soonChannel")).apply {
      setSound(
        RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
        AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT).build(),
      )
      enableVibration(true)
      vibrationPattern = longArrayOf(0, 160, 140, 160)
    })
  }

  /** Whether the rider sees notifications of the bus at all. */
  fun allowed(context: Context): Boolean {
    val manager = NotificationManagerCompat.from(context)
    return manager.areNotificationsEnabled() && open(context, CHANNEL)
  }

  private fun open(context: Context, channel: String) =
    NotificationManagerCompat.from(context).getNotificationChannelCompat(channel)?.importance != NotificationManagerCompat.IMPORTANCE_NONE

  /** `rang` once the phone has rung: moving to the other channel is what lets it, and going back would drop the notification for a moment. */
  fun build(context: Context, plan: FollowPlan, view: View, rang: Boolean, ring: Boolean): Notification {
    val color = Color.parseColor(if (context.isNight()) plan.colorDark else plan.colorLight)
    val builder = NotificationCompat.Builder(context, if ((rang || ring) && open(context, SOON_CHANNEL)) SOON_CHANNEL else CHANNEL)
      .setSmallIcon(R.drawable.follow_icon)
      .setColor(color)
      .setContentTitle(title(view))
      .setContentText(text(context, view))
      .setSubText(plan.stopName)
      .setContentIntent(open(context, plan))
      .setDeleteIntent(stop(context))
      .addAction(0, plan.word("stop"), stop(context))
      .setOngoing(true)
      .setOnlyAlertOnce(!ring)
      .setCategory(NotificationCompat.CATEGORY_PROGRESS)
      // Nothing in it is private, and the lock screen is where it is read.
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
    // The system counts by itself, so the time left is right even while the phone sleeps and nobody can redraw this.
    if (view.countTo != null) builder.setShowWhen(true).setWhen(view.countTo).setUsesChronometer(true).setChronometerCountDown(true)
    else builder.setShowWhen(false)
    if (Build.VERSION.SDK_INT >= 36) liveUpdate(context, builder, plan, view, color) else picture(context, builder, plan, view, color)
    return builder.build()
  }

  /** For a service that has nothing to show and may not leave without showing something. */
  fun empty(context: Context): Notification =
    NotificationCompat.Builder(context, CHANNEL).setSmallIcon(R.drawable.follow_icon).build()

  private const val DASHES = 8

  /** What has to be read at a glance: the route with the minutes, and whether somebody sees the bus. */
  private fun title(view: View) = SpannableString(view.title).apply {
    setSpan(StyleSpan(Typeface.BOLD), 0, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
  }

  private fun text(context: Context, view: View): CharSequence {
    if (view.look != Look.DRIVING && view.look != Look.PARKED) return view.text
    val source = view.text.substringBefore(" · ").length
    return SpannableString(view.text).apply {
      setSpan(StyleSpan(Typeface.BOLD), 0, source, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
      // `live` in src/constants/theme.ts.
      setSpan(ForegroundColorSpan(if (context.isNight()) 0xFF7FE0C0.toInt() else 0xFF0D7A66.toInt()), 0, source, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
    }
  }

  private fun liveUpdate(context: Context, builder: NotificationCompat.Builder, plan: FollowPlan, view: View, color: Int) {
    fun icon(id: Int) = IconCompat.createWithResource(context, id)
    val parked = view.look == Look.PARKED
    val here = plan.start?.here == true
    val style = NotificationCompat.ProgressStyle()
      .setStyledByProgress(false)
      .setProgress(view.position)
      .setProgressTrackerIcon(icon(plan.busPicture(view.look)))
    if (parked) style.setProgressStartIcon(icon(if (here) R.drawable.follow_sign_plate else R.drawable.follow_sign_first_plate))
    if (!(parked && here)) style.setProgressEndIcon(icon(R.drawable.follow_sign_plate))
    when (view.look) {
      // As close to a dashed line as the system draws: it makes one bar of more pieces than fit with 16 dp each.
      Look.EXPECTED, Look.GONE -> repeat(DASHES) {
        style.addProgressSegment(NotificationCompat.ProgressStyle.Segment(1000 / DASHES).setColor(if (context.isNight()) 0xFF7F878C.toInt() else 0xFF8B9298.toInt()))
      }
      else -> {
        // All in one colour: a driven part of its own is soon too short, and then the system paints the whole road in a colour of its choice.
        style.addProgressSegment(NotificationCompat.ProgressStyle.Segment(1000).setColor(color))
        if (view.stopsShown) for (stop in FollowState.STOPS downTo 1) {
          val at = 1000 - stop * FollowState.STOP_GAP
          if (at > view.position) style.addProgressPoint(NotificationCompat.ProgressStyle.Point(at).setColor(color))
        }
      }
    }
    builder.setStyle(style).setRequestPromotedOngoing(true).setShortCriticalText(view.chip)
  }

  private fun picture(context: Context, builder: NotificationCompat.Builder, plan: FollowPlan, view: View, color: Int) {
    val screen = context.resources.configuration.screenWidthDp.coerceIn(320, 480)
    fun words(layout: Int) = RemoteViews(context.packageName, layout).apply {
      setTextViewText(R.id.follow_title, view.title)
      setTextViewText(R.id.follow_text, text(context, view))
    }
    builder
      .setStyle(NotificationCompat.DecoratedCustomViewStyle())
      .setCustomContentView(words(R.layout.follow_small).apply {
        setImageViewBitmap(R.id.follow_road, FollowRoad.draw(context, plan, view, 92, 38, color, short = true))
      })
      .setCustomBigContentView(words(R.layout.follow_large).apply {
        val width = screen - if (Build.VERSION.SDK_INT >= 31) 100 else 48
        setImageViewBitmap(R.id.follow_road, FollowRoad.draw(context, plan, view, width, 52, color, short = false))
      })
  }

  /** Opens the trip at the stop, like the widget does. */
  private fun open(context: Context, plan: FollowPlan): PendingIntent {
    val uri = Uri.Builder().scheme("kojoribs").authority("")
      .appendQueryParameter("widgetFavoriteId", plan.tripId).appendQueryParameter("widgetStopId", plan.stopId).build()
    val intent = Intent(Intent.ACTION_VIEW, uri).setPackage(context.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    return PendingIntent.getActivity(context, ID, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  private fun stop(context: Context): PendingIntent = PendingIntent.getService(
    context, ID, Intent(context, FollowService::class.java).setAction(FollowService.STOP), PendingIntent.FLAG_IMMUTABLE,
  )
}
