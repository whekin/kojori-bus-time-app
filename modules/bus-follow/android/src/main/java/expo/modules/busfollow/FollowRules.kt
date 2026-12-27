package expo.modules.busfollow

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min

internal data class Arrival(
  val route: String, val pattern: String, val mode: String, val realtime: Boolean,
  val liveMinutes: Double, val scheduledMinutes: Double,
)
/** `nextStopId` is empty while TTC names none, as for a bus that stands at the start of its line. */
internal data class Vehicle(val id: String, val nextStopId: String, val lat: Double, val lon: Double)

/** What TTC's answers say about the followed bus. */
internal data class Sighting(
  /** When it comes, or null when TTC does not time it. */
  val liveAt: Long?,
  /** The vehicle TTC's time belongs to, when one on the road fits it. */
  val busId: String?,
  /** Stops left before the rider's: 4.3 is on the way to the fourth one before it, with a third of the way still to go. */
  val stopsAway: Double?,
  /** When it drove past the rider's stop, or null while nothing says so. */
  val passedAt: Long?,
  /** Live times of all the departures here, by the timetable's time. */
  val live: Map<Long, Long>,
  /** The bus standing where the line starts. */
  val waitingId: String?,
)

/**
 * How to find one bus in TTC's answers. The same rules as in the app, kept to what one departure
 * needs: mergeTransitArrivals and passedDepartures in src/transit, mergeArrivalsIntoSchedule in
 * src/services/ttc.ts, vehicleOf in src/transit/follow.ts. src/transit/follow-cases.test.ts runs
 * the app's rules over the cases that FollowRulesTest runs these over; change both together.
 */
internal object FollowRules {
  private const val MINUTE = 60_000L
  private const val AT_STOP_M = 150

  fun look(
    plan: FollowPlan,
    arrivals: List<Arrival>,
    /** Null when nobody asked where the buses are. */
    vehicles: List<Vehicle>?,
    /** The last live time of each departure here, by the timetable's time. */
    lastLive: Map<Long, Long>,
    askedAt: Long,
    now: Long,
  ): Sighting {
    val approaching = approaching(plan, vehicles.orEmpty())
    val live = liveTimes(plan, arrivals, vehicles.orEmpty(), approaching, askedAt, now)
    val mine = live[plan.scheduledAt]
    // Told early it is known better when it was here.
    val passed = passedEarly(plan, vehicles.orEmpty(), lastLive, now) ?: passed(plan, vehicles.orEmpty(), lastLive, now)[plan.scheduledAt]
    val bus = mine?.let { theBus(plan, live, approaching, now) }
    return Sighting(
      mine, bus?.vehicle?.id, bus?.let { it.stop.away + stillToGo(plan, it) }, if (mine == null) passed else null, live,
      waiting(plan, vehicles.orEmpty()),
    )
  }

  /** Whether any bus is on the road towards the rider, or late in leaving: without one no live time of 380 and 316 counts. */
  fun anyComing(plan: FollowPlan, vehicles: List<Vehicle>, now: Long) = approaching(plan, vehicles).isNotEmpty() || lateAtStart(plan, vehicles, now)

  // ── Live times ──────────────────────────────────────────────────────────

  private fun liveTimes(
    plan: FollowPlan, arrivals: List<Arrival>, vehicles: List<Vehicle>, approaching: List<Approaching>, askedAt: Long, now: Long,
  ): Map<Long, Long> {
    val elapsed = (now - askedAt).coerceAtLeast(0) / MINUTE.toDouble()
    val slots = plan.slots.filter { it.at >= now - 90 * MINUTE }.sortedBy { it.at }
    val mine = arrivals.filter {
      it.realtime && it.route == plan.route && it.pattern == plan.pattern && (it.mode.isEmpty() || it.mode == plan.mode)
    }.map { it.copy(liveMinutes = withoutSkipped(plan, it.liveMinutes, vehicles, elapsed) - elapsed, scheduledMinutes = it.scheduledMinutes - elapsed) }
      .filter { it.liveMinutes.isFinite() && it.liveMinutes > 0 }
    return if (plan.needsVehicle) onlySeen(mine, approaching, lateAtStart(plan, vehicles, now), slots, now) else nearest(mine, slots, now)
  }

  /** As withoutSkipped in src/transit/detours.ts: TTC times buses through a part of the line that they leave out. */
  private fun withoutSkipped(plan: FollowPlan, minutes: Double, vehicles: List<Vehicle>, elapsed: Double): Double {
    val skips = plan.skips ?: return minutes
    val heading = vehicles.filter { it.id.isNotEmpty() }.map { it.nextStopId }.filter { id -> id.isEmpty() || plan.before.any { it.id == id } }
    val shorter = max(minutes - skips.minutes, elapsed + 1)
    if (minutes <= skips.past) return minutes
    val start = skips.before.values.max()
    if (heading.any { id -> minutes >= if (id.isEmpty()) start else skips.before[id] ?: return@any false }) return shorter
    if (heading.any { id -> skips.inside[id]?.contains(minutes) == true }) return minutes
    if (minutes >= skips.ahead) return shorter
    return if (heading.isNotEmpty() && heading.none { it.isEmpty() || it in skips.before }) minutes else shorter
  }

  /** As lateAtStart in src/transit/model.ts, which counts it only where buses leave a part of the line out. */
  private fun lateAtStart(plan: FollowPlan, vehicles: List<Vehicle>, now: Long): Boolean {
    val skips = plan.skips ?: return false
    if (vehicles.none { it.id.isNotEmpty() && it.nextStopId.isEmpty() }) return false
    val due = skips.starts.lastOrNull { it >= now - 20 * MINUTE && it <= now - MINUTE } ?: return false
    return vehicles.none { it.id.isNotEmpty() && (skips.driven[it.nextStopId] ?: return@none false) <= (now - due) / MINUTE.toDouble() + 5 }
  }

  private fun nearest(arrivals: List<Arrival>, slots: List<Slot>, now: Long): Map<Long, Long> {
    val taken = mutableMapOf<Long, Long>()
    for (arrival in arrivals) {
      val at = now + (arrival.liveMinutes * MINUTE).toLong()
      val scheduled = now + arrival.scheduledMinutes * MINUTE
      val anchor = if (scheduled.isFinite() && abs(scheduled - at) <= 45 * MINUTE) scheduled else at.toDouble()
      val slot = slots.map { it.at }.filter { it !in taken && abs(it - anchor) <= 8 * MINUTE }.minByOrNull { abs(it - anchor) }
      if (slot != null) taken[slot] = at
    }
    return taken
  }

  /** 380 and 316: TTC times buses that are not there, so no more of them count than are on the road. */
  private fun onlySeen(arrivals: List<Arrival>, approaching: List<Approaching>, late: Boolean, slots: List<Slot>, now: Long): Map<Long, Long> {
    val upstream = approaching.size + if (late) 1 else 0
    if (upstream == 0) return emptyMap()
    fun minutes(at: Long) = (at - now) / MINUTE.toDouble()
    // Nothing between when its bus usually comes and the timetable.
    fun off(slot: Slot, live: Double) = maxOf(minutes(min(slot.at, slot.expected)) - live, live - minutes(max(slot.at, slot.expected)), 0.0)
    fun doubtful(live: Double): Boolean {
      if (slots.any { minutes(it.at) < 1 && live > minutes(it.at) && live - minutes(it.at) <= 20 }) return false
      val near = slots.minByOrNull { off(it, live) } ?: return false
      return minutes(near.at) >= 1 && live < minutes(near.earliest)
    }
    val believed = arrivals.filter { it.scheduledMinutes.isFinite() && !doubtful(it.liveMinutes) }
      .sortedBy { it.liveMinutes }.take(upstream).sortedBy { it.scheduledMinutes }
    val taken = mutableMapOf<Long, Arrival>()
    // Live times that TTC calls by a departure they come too soon for.
    val misnamed = mutableSetOf<Arrival>()
    for (arrival in believed) {
      val slot = slots.filter { it.at !in taken }.minByOrNull { abs(minutes(it.at) - arrival.scheduledMinutes) } ?: continue
      if (abs(minutes(slot.at) - arrival.scheduledMinutes) > 8 || abs(arrival.liveMinutes - minutes(slot.at)) > 60) continue
      if (arrival.liveMinutes >= minutes(slot.earliest)) taken[slot.at] = arrival else misnamed += arrival
    }
    for (arrival in believed.filter { it !in taken.values }) {
      // Such a one is an earlier departure running late, unless that one is still ahead and has its own bus on the road.
      val anothers = arrival in misnamed && approaching.any { (stop) -> stop.drive == null || stop.drive.to + 3 < arrival.liveMinutes }
      val slot = slots.filter { it.at !in taken && arrival.liveMinutes >= minutes(it.earliest) && off(it, arrival.liveMinutes) <= 20 }
        .filterNot { anothers && minutes(it.at) >= 1 && arrival.liveMinutes > minutes(it.at) }
        .minByOrNull { off(it, arrival.liveMinutes) } ?: continue
      taken[slot.at] = arrival
    }
    return taken.mapValues { (_, arrival) -> now + (arrival.liveMinutes * MINUTE).toLong() }
  }

  // ── Where the bus is ────────────────────────────────────────────────────

  private data class Approaching(val stop: StopBefore, val vehicle: Vehicle)

  /** Buses on their way to the rider's stop, the closest first. */
  private fun approaching(plan: FollowPlan, vehicles: List<Vehicle>): List<Approaching> {
    val stops = plan.before.associateBy { it.id }
    return vehicles.mapNotNull { vehicle -> stops[plan.samePlace(vehicle.nextStopId)]?.let { Approaching(it, vehicle) } }
      .groupBy { it.vehicle.id }
      .map { (_, seen) -> seen.minBy { it.stop.away } }
      .sortedBy { it.stop.away }
  }

  private fun theBus(plan: FollowPlan, live: Map<Long, Long>, approaching: List<Approaching>, now: Long): Approaching? {
    // At the first stop nobody can tell a bus on the way from one waiting to leave.
    if (plan.atStart) return null
    val left = approaching.toMutableList()
    for ((slot, at) in live.entries.sortedBy { it.value }) {
      val minutes = Math.floorDiv(at - now, MINUTE).coerceAtLeast(0)
      val bus = left.firstOrNull { (stop) -> stop.drive == null || (minutes <= stop.drive.to * 2 + 4 && minutes >= stop.drive.from / 2.0 - 3) }
      if (bus != null) left.remove(bus)
      if (slot == plan.scheduledAt) return bus
    }
    return null
  }

  /** How many stops a bus on the road still has to the rider's, or null when it is not on its way there. */
  fun stopsTo(plan: FollowPlan, vehicle: Vehicle): Double? =
    plan.before.firstOrNull { it.id == plan.samePlace(vehicle.nextStopId) }?.let { it.away + stillToGo(plan, Approaching(it, vehicle)) }
      ?: 0.0.takeIf { !plan.atStart && plan.after.any { it.nth == 1 && it.id == plan.samePlace(vehicle.nextStopId) } && isHere(plan, vehicle) }

  /** How much of the way from the stop before to its next one a bus still has, as the crow flies. */
  private fun stillToGo(plan: FollowPlan, bus: Approaching): Double {
    val behind = plan.before.firstOrNull { it.away == bus.stop.away + 1 } ?: return 0.5
    val driven = metres(behind.lat ?: return 0.5, behind.lon ?: return 0.5, bus.vehicle.lat, bus.vehicle.lon)
    val left = metres(bus.stop.lat ?: return 0.5, bus.stop.lon ?: return 0.5, bus.vehicle.lat, bus.vehicle.lon)
    return if (driven + left < 1) 0.5 else (left / (driven + left)).coerceIn(0.0, 0.99)
  }

  /** As vehicleWaitingAtStart and useTripVehicles tell it: at the first stop, and not yet sent any further than the second. */
  private fun waiting(plan: FollowPlan, vehicles: List<Vehicle>): String? = plan.start?.let { start ->
    vehicles.firstOrNull { (it.nextStopId.isEmpty() || it.nextStopId in start.early) && isAt(start, it) }?.id
  }

  fun isAt(start: LineStart, vehicle: Vehicle) = metres(start.lat, start.lon, vehicle.lat, vehicle.lon) <= AT_STOP_M

  /** TTC names the next stop while the bus may still stand at the rider's with its doors open. */
  private fun isHere(plan: FollowPlan, vehicle: Vehicle) =
    plan.lat != null && plan.lon != null && metres(plan.lat, plan.lon, vehicle.lat, vehicle.lon) <= AT_STOP_M

  /** When a bus that heads for a later stop was at the rider's, or null when it is not past it or may still stand there. */
  fun passedAt(plan: FollowPlan, vehicle: Vehicle, now: Long): Long? {
    val next = plan.after.lastOrNull { it.id == plan.samePlace(vehicle.nextStopId) } ?: return null
    // At the first stop a bus heading for the second may still be waiting to leave.
    if (plan.atStart && next.nth < 2) return null
    if (next.nth == 1 && isHere(plan, vehicle)) return null
    return now - (next.least + next.most) * MINUTE / 2
  }

  /**
   * When buses that have not left the rider's stop yet are there, null for one nobody can tell. A bus that waits to start
   * has its own departure ahead of it, so at the first stop none counts.
   */
  private fun coming(plan: FollowPlan, vehicles: List<Vehicle>, now: Long): List<Double?> {
    val stops = plan.before.drop(1).associateBy { it.id }
    val here = plan.after.filter { it.nth == 1 }.map { it.id }
    if (stops.isEmpty()) return emptyList()
    return vehicles.mapNotNull { vehicle ->
      val next = plan.samePlace(vehicle.nextStopId)
      val stop = stops[next]
      when {
        vehicle.id.isEmpty() -> null
        stop != null -> listOf(stop.drive?.let { now + (it.from + it.to) / 2.0 * MINUTE })
        next in here && isHere(plan, vehicle) -> listOf(now.toDouble())
        else -> null
      }
    }.flatten()
  }

  /** Whether one still coming is nearer to a departure than to the following one, and so may be its bus. */
  private fun hasRival(coming: List<Double?>, expected: Long, following: Double) =
    coming.any { it == null || it - expected < following - it }

  /** Whether another bus than the one that has gone may still be the followed departure's. */
  fun mayStillCome(plan: FollowPlan, vehicles: List<Vehicle>, now: Long): Boolean {
    val slots = plan.slots.sortedBy { it.expected }
    val index = slots.indexOfFirst { it.at == plan.scheduledAt }
    val mine = slots.getOrNull(index) ?: return false
    return hasRival(coming(plan, vehicles, now), mine.expected, slots.getOrNull(index + 1)?.expected?.toDouble() ?: Double.POSITIVE_INFINITY)
  }

  /** As passedEarly in src/transit/passed-early.ts tells riders of a bus that went before its time, for the followed departure alone. */
  private fun passedEarly(plan: FollowPlan, vehicles: List<Vehicle>, lastLive: Map<Long, Long>, now: Long): Long? {
    val early = plan.early ?: return null
    var best: Double? = null
    for (vehicle in vehicles) {
      if (vehicle.id.isEmpty()) continue
      val since = early.since[plan.samePlace(vehicle.nextStopId)] ?: continue
      if (since.nth == 1 && isHere(plan, vehicle)) continue
      val from = now - since.most
      val to = now - since.least
      val middle = (from + to) / 2.0
      val off = abs(middle - early.expected)
      // It came closer to another departure.
      if (since.others.any { (expected, driven) -> abs(now - driven - expected) < off }) continue
      if (from < early.earliestFrom || to > early.latestTo || middle < early.earliestMiddle || middle > early.latestMiddle) continue
      if ((lastLive[plan.scheduledAt] ?: 0) - to > 4 * MINUTE) continue
      val coming = vehicles.filter { it.id.isNotEmpty() }.flatMap { bus ->
        val next = plan.samePlace(bus.nextStopId)
        when {
          early.until.containsKey(next) -> listOf(early.until[next]?.let { (now + it).toDouble() })
          plan.after.any { it.nth == 1 && it.id == next } && isHere(plan, bus) -> listOf(now.toDouble())
          else -> emptyList()
        }
      }
      if (hasRival(coming, early.expected, if (early.following == Long.MAX_VALUE) Double.POSITIVE_INFINITY else early.following.toDouble())) continue
      if (best == null || off < abs(best - early.expected)) best = middle
    }
    return best?.toLong()
  }

  /** The departures whose bus has driven past the rider's stop, and when it was there. */
  private fun passed(plan: FollowPlan, vehicles: List<Vehicle>, lastLive: Map<Long, Long>, now: Long): Map<Long, Long> {
    val slots = plan.slots.filter { abs(it.at - now) <= 180 * MINUTE }.sortedBy { it.expected }
    val coming = coming(plan, vehicles, now)
    val passed = mutableMapOf<Long, Long>()
    for (vehicle in vehicles) {
      if (vehicle.id.isEmpty()) continue
      val at = passedAt(plan, vehicle, now) ?: continue
      val seen = slots.filter { slot -> lastLive[slot.at]?.let { abs(it - at) <= 4 * MINUTE } == true }
        .minByOrNull { abs(lastLive.getValue(it.at) - at) }
      if (seen != null) { passed[seen.at] = at; continue }
      // Hiding a bus that is still to come is worse than keeping one that has gone.
      val index = slots.indices.minByOrNull { abs(slots[it].expected - at) } ?: continue
      val slot = slots[index]
      val before = slots.getOrNull(index - 1)?.let { slot.expected - it.expected } ?: Long.MAX_VALUE
      val after = slots.getOrNull(index + 1)?.let { it.expected - slot.expected } ?: Long.MAX_VALUE
      val off = at - slot.expected
      val clear = if (off < 0) before >= 20 * MINUTE && -off <= min(15 * MINUTE, before / 3)
        else after >= 15 * MINUTE && off <= 20 * MINUTE
      val following = slots.getOrNull(index + 1)?.expected?.toDouble() ?: Double.POSITIVE_INFINITY
      if (clear && !hasRival(coming, slot.expected, following)) passed[slot.at] = at
    }
    return passed
  }

  private fun metres(lat1: Double, lon1: Double, lat2: Double, lon2: Double): Double {
    val rad = PI / 180
    return hypot((lon2 - lon1) * rad * cos((lat1 + lat2) / 2 * rad), (lat2 - lat1) * rad) * 6_371_000
  }
}
