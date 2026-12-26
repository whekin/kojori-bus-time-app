package expo.modules.busfollow

import org.json.JSONObject
import kotlin.math.max
import kotlin.math.min

/** What is known about the followed bus so far. Kept on disk, as the phone may restart the service at any time. */
internal data class Memory(
  val followedAt: Long,
  /** When TTC was asked last, when it last answered, and how often it has failed since. */
  val askedAt: Long = 0,
  val answeredAt: Long = 0,
  val failures: Int = 0,
  /** When the bus comes, as TTC said at `seenAt`. */
  val liveAt: Long? = null,
  val seenAt: Long = 0,
  val stopsAway: Double? = null,
  val lastLive: Map<Long, Long> = emptyMap(),
  /** The bus that stood where the line starts at `waitedAt`, and when it was seen to have left. */
  val waitingId: String? = null,
  val waitedAt: Long = 0,
  val setOffAt: Long = 0,
  /** The bus itself, since it was seen to leave or TTC's time fitted it, on its way at `onRoadAt`: so many stops from the rider's. */
  val busId: String? = null,
  val onRoadAt: Long = 0,
  val onRoad: Double? = null,
  /** When it was at the rider's stop, and when that became known. */
  val passedAt: Long? = null,
  val passedKnownAt: Long = 0,
  /** The one time the phone rang for it. */
  val rangAt: Long = 0,
) {
  fun toJson(): String = JSONObject()
    .put("followedAt", followedAt).put("askedAt", askedAt).put("answeredAt", answeredAt).put("failures", failures)
    .put("liveAt", liveAt).put("seenAt", seenAt).put("stopsAway", stopsAway)
    .put("lastLive", JSONObject().apply { lastLive.forEach { (slot, at) -> put(slot.toString(), at) } })
    .put("waitingId", waitingId).put("waitedAt", waitedAt).put("setOffAt", setOffAt)
    .put("busId", busId).put("onRoadAt", onRoadAt).put("onRoad", onRoad)
    .put("passedAt", passedAt).put("passedKnownAt", passedKnownAt).put("rangAt", rangAt)
    .toString()

  companion object {
    /** The app has just seen what it knows, so nobody has to wait for an answer of TTC to read it here as well. */
    fun atFirst(plan: FollowPlan, now: Long) = Memory(now).let {
      if (plan.liveAt == null) it else it.copy(liveAt = plan.liveAt, seenAt = now, lastLive = mapOf(plan.scheduledAt to plan.liveAt))
    }

    fun read(text: String?): Memory? = runCatching {
      val json = JSONObject(text ?: return null)
      fun time(name: String) = if (json.has(name)) json.getLong(name) else null
      Memory(
        json.getLong("followedAt"), json.optLong("askedAt"), json.optLong("answeredAt"), json.optInt("failures"),
        time("liveAt"), json.optLong("seenAt"), json.numberOrNull("stopsAway"),
        json.optJSONObject("lastLive")?.let { live -> live.keys().asSequence().associate { it.toLong() to live.getLong(it) } }.orEmpty(),
        json.optString("waitingId").ifEmpty { null }, json.optLong("waitedAt"), json.optLong("setOffAt"),
        json.optString("busId").ifEmpty { null }, json.optLong("onRoadAt"), json.numberOrNull("onRoad"),
        time("passedAt"), json.optLong("passedKnownAt"), json.optLong("rangAt"),
      )
    }.getOrNull()
  }
}

/** How the bus is drawn: seen on the road, only expected, standing where its line starts, or gone. */
internal enum class Look { DRIVING, EXPECTED, PARKED, GONE }

/** What the notification shows at one moment. */
internal data class View(
  val title: String,
  val text: String,
  /** For the chip in the status bar: seven letters at most. */
  val chip: String,
  val look: Look,
  /** How far along the road the bus is, from 0 to 1000 at the rider's stop. */
  val position: Int,
  /** The last stops before the rider's are known, so they stand along the road. */
  val stopsShown: Boolean,
  /** The moment being counted down to, while there is one. */
  val countTo: Long?,
  /** Nothing is left to tell. */
  val over: Boolean = false,
)

internal object FollowState {
  private const val MINUTE = 60_000L
  /** The app takes live data older than this for old, and so does this. */
  private const val FRESH = 90_000L
  /** A live time nobody could check again is still the best guess for this long, and says how old it is. */
  private const val HOLD_LIVE = 15 * MINUTE
  /** Drawn as a bus somebody sees for this long after it was seen. */
  private const val DRAW_LIVE = 3 * MINUTE
  /** A last live time widens when the bus may come until this long after it, see withLastLive. */
  private const val LAST_LIVE = 15 * MINUTE
  private const val SAY_PASSED = 2 * MINUTE
  /** How long a bus nobody has seen is still waited for after its time. */
  private const val SAY_OVERDUE = 5 * MINUTE
  private const val SAY_SET_OFF = 2 * MINUTE
  /** A bus that is on the road is waited for much longer than one nobody sees. */
  private const val LATE_ON_ROAD = 60 * MINUTE
  /** With more stops than this to go it is not here any minute, whatever the usual time says. */
  private const val CLOSE_STOPS = 3
  /** The phone rings when this much is left, and not for someone who has only just looked. */
  private const val RING_AT = 5 * MINUTE
  private const val RING_AFTER_SETTING_OFF = 15 * MINUTE
  private const val NEAR = 15 * MINUTE

  // ── What is learned ─────────────────────────────────────────────────────

  fun answered(plan: FollowPlan, memory: Memory, sighting: Sighting, vehicles: List<Vehicle>?, now: Long): Memory {
    val live = sighting.liveAt
    var next = memory.copy(
      askedAt = now, answeredAt = now, failures = 0,
      lastLive = memory.lastLive.filterValues { it > now - LAST_LIVE } + sighting.live,
    )
    if (live != null) next = next.copy(liveAt = live, seenAt = now, stopsAway = sighting.stopsAway, busId = sighting.busId ?: memory.busId)
    val start = plan.start
    if (start != null && vehicles != null && memory.setOffAt == 0L) {
      val before = memory.waitingId?.let { id -> vehicles.firstOrNull { it.id == id } }
      val left = before != null && !FollowRules.isAt(start, before)
      next = when {
        // The one that stood there is somewhere else now. If it went ahead of time and another stands there, that one is still to leave.
        left && now >= start.leavesAt - (if (sighting.waitingId == null) 3 * MINUTE else 0) ->
          next.copy(waitingId = null, setOffAt = now, busId = before!!.id)
        before != null && !left && now >= start.waitsFrom && now < start.waitsUntil -> next.copy(waitedAt = now)
        sighting.waitingId != null && now >= start.waitsFrom && now < start.waitsUntil ->
          next.copy(waitingId = sighting.waitingId, waitedAt = now)
        // TTC loses a bus for a moment now and then.
        before == null && now - memory.waitedAt <= DRAW_LIVE -> next
        else -> next.copy(waitingId = null)
      }
    }
    val bus = next.busId?.let { id -> vehicles?.firstOrNull { it.id == id } }
    if (bus != null) next = next.copy(onRoadAt = now, onRoad = FollowRules.stopsTo(plan, bus))
    val beyond = bus?.takeIf { live == null && next.setOffAt != 0L }?.let { FollowRules.passedAt(plan, it, now) }
    // Another bus may still be the one: this one was an earlier departure's, running late.
    val mistaken = beyond != null && FollowRules.mayStillCome(plan, vehicles.orEmpty(), now)
    if (mistaken) next = next.copy(busId = null, onRoad = null)
    // From the rider's own stop it is gone as soon as it sets off. One seen setting off is known wherever it is now.
    val passed = sighting.passedAt ?: now.takeIf { start?.here == true && next.setOffAt == now }
      ?: beyond.takeIf { !mistaken }
    if (passed != null && memory.passedAt == null) next = next.copy(passedAt = passed, passedKnownAt = now)
    return next
  }

  fun failed(memory: Memory, now: Long) = memory.copy(askedAt = now, failures = memory.failures + 1)

  // ── What is shown ───────────────────────────────────────────────────────

  /** From when to be at the stop until when the bus is worth waiting for. */
  private class Window(val from: Long, val to: Long, val live: Boolean)

  /** How late the bus was seen to leave its first stop. It cannot be here sooner than that later either. */
  private fun leftLate(plan: FollowPlan, memory: Memory): Long =
    if (memory.setOffAt == 0L || plan.start == null) 0 else max(0, memory.waitedAt - plan.start.leavesAt)

  private fun window(plan: FollowPlan, memory: Memory, now: Long): Window {
    val late = leftLate(plan, memory)
    val from = plan.from + late
    val to = plan.to + late
    val live = memory.liveAt ?: return Window(from, to, false)
    // TTC stops timing a bus in its last minute, when it can still be seen driving up.
    val drivesUp = memory.onRoad != null && memory.onRoadAt >= memory.answeredAt && now - memory.seenAt <= DRAW_LIVE
    // The last answer still had it. If nobody could ask since, that is as good as it gets for a while.
    if ((memory.seenAt >= memory.answeredAt || drivesUp) && now - memory.seenAt <= HOLD_LIVE && now < live + 2 * MINUTE) return Window(live, live, true)
    if (live <= now - LAST_LIVE) return Window(from, to, false)
    return Window(min(from, live), max(to, live), false)
  }

  /** This trip's bus stands where its line starts. */
  private fun parked(plan: FollowPlan, memory: Memory, now: Long): LineStart? = plan.start?.takeIf {
    memory.waitingId != null && memory.setOffAt == 0L && now < it.waitsUntil && now - memory.waitedAt <= HOLD_LIVE
  }

  fun view(plan: FollowPlan, memory: Memory, now: Long, online: Boolean): View {
    if (memory.passedAt != null) return gone(plan, memory.passedAt, now >= memory.passedKnownAt + SAY_PASSED)
    parked(plan, memory, now)?.let { return waiting(plan, memory, it, now) }
    val window = window(plan, memory, now)
    val left = window.from - now
    return if (window.live) live(plan, memory, window, left, now, online) else expected(plan, memory, window, left, now, online)
  }

  private fun gone(plan: FollowPlan, at: Long, over: Boolean): View {
    val early = Math.floorDiv(plan.from - at, MINUTE)
    val text = when {
      early < 2 -> plan.word("passedAt", "time" to clock(at))
      plan.usual -> plan.word("passedBeforeUsual", "time" to clock(at), "minutes" to early)
      else -> plan.word("passedBeforeTimetable", "time" to clock(at), "minutes" to early)
    }
    return View(plan.word("passed", "route" to plan.route), text, plan.route, Look.GONE, 1000, false, null, over)
  }

  private fun waiting(plan: FollowPlan, memory: Memory, start: LineStart, now: Long): View {
    val leaves = start.leavesAt
    // Seen there after its time, not only not yet seen to have left.
    val late = now >= leaves + MINUTE && memory.waitedAt >= leaves + MINUTE / 2
    val route = "route" to plan.route
    if (start.here) {
      val minutes = Math.floorDiv(leaves - now, MINUTE)
      val title = when {
        late -> plan.word("lateLeaving", route)
        minutes < 1 -> plan.word("leaving", route)
        minutes < 60 -> plan.word("leavesIn", route, "minutes" to minutes)
        else -> plan.word("leavesAt", route, "time" to clock(leaves))
      }
      return View(
        title, plan.word(if (late) "stillAtStop" else "atStop", "time" to clock(leaves)),
        if (late) plan.route else chip(plan, minutes), Look.PARKED, 0, false, leaves.takeIf { minutes >= 1 },
      )
    }
    // Not a minute sooner than the drive from there takes.
    val soonest = now + (plan.from - leaves).coerceAtLeast(0)
    val window = window(plan, memory, now)
    val from = if (!late) window.from else if (window.live) max(soonest, window.from) else soonest
    val minutes = Math.floorDiv(from - now, MINUTE)
    val here = plan.word(if (late) "hereAfter" else "hereAbout", "time" to clock(from))
    val text = plan.word(if (late) "stillWaiting" else "waiting", "time" to clock(leaves))
    return View(
      if (late) plan.word("lateLeaving", route) else countdown(plan, minutes, from),
      if (from - leaves < 2 * MINUTE) text else "$text · $here",
      if (late) plan.route else chip(plan, minutes), Look.PARKED, 0, false, from.takeIf { !late && minutes >= 1 },
    )
  }

  private fun live(plan: FollowPlan, memory: Memory, window: Window, left: Long, now: Long, online: Boolean): View {
    val minutes = Math.floorDiv(left, MINUTE)
    // In the last minute seeing the bus counts, not how old its time is.
    val age = now - if (minutes < 1 && memory.onRoad != null) max(memory.seenAt, memory.onRoadAt) else memory.seenAt
    val stopsAway = if (memory.onRoadAt > memory.seenAt) memory.onRoad else memory.stopsAway
    val time = "time" to clock(window.from)
    val source = when {
      age > FRESH -> plan.word("liveAgo", "minutes" to max(2, age / MINUTE), time)
      memory.setOffAt != 0L && now - memory.setOffAt < SAY_SET_OFF -> "${plan.word("onItsWay")} · ${clock(window.from)}"
      else -> plan.word("live", time)
    }
    val away = stopsAway?.let { plan.stopsAway(it.toInt()) }
    val title = when {
      minutes >= 1 -> countdown(plan, minutes, window.from)
      plan.atStart -> plan.word("leaving", "route" to plan.route)
      else -> plan.word("arriving", "route" to plan.route)
    }
    return View(
      title,
      listOfNotNull(source, away, plan.word("noConnection").takeIf { !online }).joinToString(" · "),
      chip(plan, minutes),
      if (age <= DRAW_LIVE) Look.DRIVING else Look.EXPECTED,
      stopsAway?.let { road(plan, it) } ?: byTime(memory, left, now),
      stopsAway != null && age <= DRAW_LIVE,
      window.from.takeIf { minutes >= 1 },
    )
  }

  private fun expected(plan: FollowPlan, memory: Memory, window: Window, left: Long, now: Long, online: Boolean): View {
    val minutes = Math.floorDiv(left, MINUTE)
    val leftLate = leftLate(plan, memory) >= MINUTE
    val source = { time: Long ->
      plan.word(if (leftLate) "hereAbout" else if (plan.atStart) "firstStop" else if (plan.usual) "usual" else "timetable", "time" to clock(time))
    }
    // Before its trip starts there is nothing on the road to report, so silence means nothing.
    val silent = when {
      !online -> plan.word("noConnection")
      now >= (plan.start?.leavesAt ?: plan.watchFrom) && memory.askedAt > 0 -> plan.word("noLiveData")
      else -> null
    }
    val route = "route" to plan.route
    // TTC does not time it, or not believably, yet this is the bus.
    val onRoad = memory.onRoad?.takeIf { now - memory.onRoadAt <= DRAW_LIVE }
    // It may take TTC a moment to say where to a bus that has just left is heading.
    val drives = onRoad != null || (memory.setOffAt != 0L && now - memory.setOffAt <= DRAW_LIVE)
    val seen = if (!drives) null else listOfNotNull(plan.word("onItsWay"), source(window.from), onRoad?.let { plan.stopsAway(it.toInt()) }).joinToString(" · ")
    val look = if (drives) Look.DRIVING else Look.EXPECTED
    return when {
      minutes >= 1 -> View(
        countdown(plan, minutes, window.from), seen ?: listOfNotNull(source(window.from), silent).joinToString(" · "),
        chip(plan, minutes), look, onRoad?.let { road(plan, it) } ?: byTime(memory, left, now), onRoad != null, window.from,
      )
      onRoad != null && now < window.to + LATE_ON_ROAD -> View(
        plan.word(if (onRoad < 1) "arriving" else if (onRoad < CLOSE_STOPS) "anyMinute" else "coming", route),
        "${plan.stopsAway(onRoad.toInt())} · ${source(window.from)}", plan.route, look, road(plan, onRoad), true, null,
      )
      now < max(window.to, window.from + MINUTE) -> View(
        plan.word(if (plan.atStart) "leaving" else "anyMinute", route),
        listOfNotNull(source(window.from), plan.word("until", "time" to clock(window.to)).takeIf { window.to - window.from >= MINUTE }, silent).joinToString(" · "),
        plan.route, look, 930, false, null,
      )
      else -> View(
        plan.word("overdue", route), plan.word("overdueNote"),
        plan.route, Look.EXPECTED, 930, false, null, now >= window.to + SAY_OVERDUE,
      )
    }
  }

  private fun countdown(plan: FollowPlan, minutes: Long, at: Long): String = when {
    minutes >= 60 -> plan.word(if (plan.atStart) "leavesAt" else "at", "route" to plan.route, "time" to clock(at))
    else -> plan.word(if (plan.atStart) "leavesIn" else "inMinutes", "route" to plan.route, "minutes" to max(1, minutes))
  }

  private fun chip(plan: FollowPlan, minutes: Long) = when {
    minutes < 1 -> plan.word("chipNow")
    minutes < 60 -> plan.word("chipMinutes", "minutes" to minutes)
    else -> plan.route
  }

  /** TTC's times are Tbilisi's, wherever the phone is. Georgia keeps UTC+4 all year. */
  fun clock(at: Long): String {
    val minutes = Math.floorMod(Math.floorDiv(at, MINUTE) + 240, 1440L)
    return "%02d:%02d".format(java.util.Locale.ROOT, minutes / 60, minutes % 60)
  }

  // ── Where on the road ───────────────────────────────────────────────────

  /** The last stops before the rider's stand on the road this far apart, and the way before them shares the rest. */
  const val STOP_GAP = 150
  const val STOPS = 4

  private fun road(plan: FollowPlan, stopsAway: Double): Int {
    if (stopsAway <= STOPS) return (1000 - stopsAway * STOP_GAP).toInt()
    val longest = max((plan.before.firstOrNull()?.away ?: 0).toDouble(), stopsAway) - STOPS
    return ((1000 - STOPS * STOP_GAP) * (1 - (stopsAway - STOPS) / max(longest, 1.0))).toInt()
  }

  private fun byTime(memory: Memory, left: Long, now: Long): Int {
    val whole = if (memory.setOffAt != 0L) max(left + now - memory.setOffAt, MINUTE) else max(left + now - memory.followedAt, 10 * MINUTE)
    return (930 * (1 - left / whole.toDouble())).toInt().coerceIn(30, 930)
  }

  // ── When to do something ────────────────────────────────────────────────

  /** From when on the phone stays awake for the bus. */
  fun nearFrom(plan: FollowPlan, memory: Memory, now: Long) = window(plan, memory, now).from - NEAR

  /** When to ask TTC next, or null when there is nothing left to learn. */
  fun nextAsk(plan: FollowPlan, memory: Memory, now: Long, screenOn: Boolean): Long? {
    if (memory.passedAt != null) return null
    if (memory.askedAt == 0L) return max(now, plan.watchFrom)
    val window = window(plan, memory, now)
    val left = window.from - now
    // Late and seen some stops away: it will not be here within a minute.
    val far = !window.live && (memory.onRoad ?: 0.0) >= CLOSE_STOPS
    val leaving = plan.start?.let { memory.waitingId != null && now >= it.leavesAt - 2 * MINUTE } == true
    val pause = when {
      left <= 5 * MINUTE && !far && !(plan.start?.here == true && left > MINUTE) -> MINUTE / 2
      left <= NEAR || leaving -> MINUTE
      left <= 30 * MINUTE -> if (screenOn) 2 * MINUTE else 5 * MINUTE
      else -> if (screenOn) 3 * MINUTE else 10 * MINUTE
    }
    val patience = if (memory.failures == 0) pause else max(pause, min(MINUTE shl min(memory.failures, 4) shr 1, 5 * MINUTE))
    return max(memory.askedAt + patience, plan.watchFrom)
  }

  /** When what is shown changes by itself: a minute has gone, or the bus is due, late or forgotten. */
  fun nextChange(plan: FollowPlan, memory: Memory, now: Long): Long {
    val window = window(plan, memory, now)
    val target = parked(plan, memory, now)?.takeIf { it.here }?.leavesAt ?: window.from
    val minute = now + Math.floorMod(target - now, MINUTE).let { if (it == 0L) MINUTE else it } + 1
    return listOfNotNull(
      minute, window.to, window.to + SAY_OVERDUE, plan.start?.leavesAt?.plus(MINUTE), plan.start?.waitsUntil,
      (memory.passedKnownAt + SAY_PASSED).takeIf { memory.passedAt != null },
      memory.seenAt + FRESH + 1,
    ).filter { it > now }.min()
  }

  /**
   * The one time the phone rings: with five minutes left, or already when a bus that waited where its line starts sets
   * off, if it is to be here soon. As long as it stands there with five minutes to drive or more, setting off is the news
   * to wait for. Nobody needs telling who began to follow it with less to go.
   */
  fun shouldRing(plan: FollowPlan, memory: Memory, now: Long): Boolean {
    if (memory.rangAt != 0L || memory.passedAt != null) return false
    val stands = parked(plan, memory, now)
    if (stands != null && !stands.here && plan.from - stands.leavesAt >= RING_AT) return false
    val from = stands?.let { if (it.here) it.leavesAt else max(window(plan, memory, now).from, now + plan.from - it.leavesAt) }
      ?: window(plan, memory, now).from
    if (from - now < MINUTE || from - memory.followedAt <= RING_AT + MINUTE) return false
    val setOff = memory.setOffAt != 0L && now - memory.setOffAt < SAY_SET_OFF && max(memory.seenAt, memory.onRoadAt) >= memory.setOffAt
    return from - now < (if (setOff) RING_AFTER_SETTING_OFF else RING_AT) + MINUTE
  }
}
