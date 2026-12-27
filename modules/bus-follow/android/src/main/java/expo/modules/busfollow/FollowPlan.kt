package expo.modules.busfollow

import org.json.JSONArray
import org.json.JSONObject

/** `earliest` is the soonest live time that can be this departure's. */
internal data class Slot(val at: Long, val expected: Long, val earliest: Long)
internal data class Drive(val from: Int, val to: Int)
/** A stop up to the rider's: how many are left from there. */
internal data class StopBefore(val id: String, val away: Int, val drive: Drive?, val lat: Double?, val lon: Double?)
/** A stop after the rider's: how long ago a bus heading there was at the rider's, in minutes. */
internal data class StopAfter(val id: String, val nth: Int, val least: Int, val most: Int)

/** What buses leave out of the line before the rider's stop, see `skips` in src/transit/follow.ts. */
internal class Skips(json: JSONObject) {
  /** How much to take off TTC's live time of a bus that is not past the place. */
  val minutes: Double = json.getDouble("minutes")
  val past: Double = json.getDouble("past")
  val ahead: Double = json.getDouble("ahead")
  /** The least TTC's live time can be for a bus with the place still ahead of it, by the stop it drives to. */
  val before: Map<String, Double> = json.getJSONObject("before").let { by -> by.keys().asSequence().associateWith(by::getDouble) }
  /** From and to how long it is for a bus that does drive there. */
  val inside: Map<String, ClosedFloatingPointRange<Double>> = json.getJSONObject("inside").let { by ->
    by.keys().asSequence().associateWith { id -> by.getJSONArray(id).let { it.getDouble(0)..it.getDouble(1) } }
  }
  val starts: List<Long> = json.getJSONArray("starts").let { starts -> (0 until starts.length()).map(starts::getLong) }
  val driven: Map<String, Int> = json.getJSONArray("driven").objects().associate { it.getString("id") to it.getInt("minutes") }
}

/** For telling that the bus went before its time, see `earlyPlan` in src/transit/passed-early.ts. All in milliseconds. */
internal class EarlyPlan(json: JSONObject) {
  /** When the bus must have been at the stop. */
  val earliestFrom: Long = json.getLong("earliestFrom")
  val earliestMiddle: Double = json.getDouble("earliestMiddle")
  val latestMiddle: Double = json.getDouble("latestMiddle")
  val latestTo: Long = json.getLong("latestTo")
  val expected: Long = json.getLong("expected")
  val following: Long = if (json.isNull("following")) Long.MAX_VALUE else json.getLong("following")
  /** How long ago a bus that drives to a stop after the rider's was there. */
  val since: Map<String, Since> = json.getJSONArray("since").objects().associate { stop ->
    stop.getString("id") to Since(
      stop.getInt("nth"), stop.getLong("least"), stop.getLong("most"),
      stop.getJSONArray("others").objects().map { it.getLong("expected") to it.getLong("driven") },
    )
  }
  /** How long a bus that drives to a stop up to the rider's still takes, or null when nobody knows. */
  val until: Map<String, Long?> = json.getJSONArray("until").objects().associate { it.getString("id") to if (it.isNull("drive")) null else it.getLong("drive") }

  internal class Since(val nth: Int, val least: Long, val most: Long, val others: List<Pair<Long, Long>>)
}

/** Where the line starts and its bus waits; see `start` in src/transit/follow.ts. */
internal data class LineStart(
  val lat: Double, val lon: Double, val here: Boolean,
  val leavesAt: Long, val waitsFrom: Long, val waitsUntil: Long, val early: List<String>,
)

/** One bus to follow, as src/transit/follow.ts puts it together. */
internal class FollowPlan(val json: JSONObject) {
  val key: String = json.getString("key")
  val tripId: String = json.getString("tripId")
  val stopId: String = json.getJSONObject("stop").getString("id")
  val lat: Double? = json.getJSONObject("stop").numberOrNull("lat")
  val lon: Double? = json.getJSONObject("stop").numberOrNull("lon")
  val stopName: String = json.getString("stopName")
  val routeId: String = json.getJSONObject("route").getString("id")
  val route: String = json.getJSONObject("route").getString("shortName")
  val mode: String = json.getJSONObject("route").getString("mode")
  val pattern: String = json.getJSONObject("route").getString("pattern")
  val minibus: Boolean = json.getJSONObject("route").getBoolean("minibus")
  val colorLight: String = json.getJSONObject("colors").getString("light")
  val colorDark: String = json.getJSONObject("colors").getString("dark")
  val scheduledAt: Long = json.getLong("scheduledAt")
  val from: Long = json.getLong("from")
  val to: Long = json.getLong("to")
  /** When it comes, as the app knew from TTC the moment it was asked to follow it. */
  val liveAt: Long? = if (json.isNull("liveAt")) null else json.getLong("liveAt")
  val usual: Boolean = json.getString("basis") == "typical"
  val atStart: Boolean = json.getBoolean("atStart")
  val start: LineStart? = json.optJSONObject("start")?.let { start ->
    LineStart(
      start.getDouble("lat"), start.getDouble("lon"), start.getBoolean("here"),
      start.getLong("leavesAt"), start.getLong("waitsFrom"), start.getLong("waitsUntil"),
      start.getJSONArray("early").let { ids -> (0 until ids.length()).map(ids::getString) },
    )
  }
  val watchFrom: Long = json.getLong("watchFrom")
  val lookupStopId: String = json.getString("lookupStopId")
  val needsVehicle: Boolean = json.getBoolean("needsVehicle")
  val slots: List<Slot> = json.getJSONArray("slots").objects().map { Slot(it.getLong("at"), it.getLong("expected"), it.getLong("earliest")) }
  val skips: Skips? = json.optJSONObject("skips")?.let(::Skips)
  val before: List<StopBefore> = json.getJSONArray("before").objects().map { stop ->
    StopBefore(stop.getString("id"), stop.getInt("away"),
      stop.optJSONObject("drive")?.let { Drive(it.getInt("from"), it.getInt("to")) },
      stop.numberOrNull("lat"), stop.numberOrNull("lon"))
  }
  val after: List<StopAfter> = json.getJSONArray("after").objects().map {
    StopAfter(it.getString("id"), it.getInt("nth"), it.getInt("least"), it.getInt("most"))
  }
  val early: EarlyPlan? = json.optJSONObject("early")?.let(::EarlyPlan)
  val ttcBase: String = json.getJSONObject("ttc").getString("base")
  val ttcKey: String = json.getJSONObject("ttc").getString("key")
  private val words: JSONObject = json.getJSONObject("words")

  fun word(name: String, vararg values: Pair<String, Any>): String =
    values.fold(words.getString(name)) { text, (key, value) -> text.replace("{$key}", value.toString()) }

  fun stopsAway(stops: Int): String? = words.getJSONArray("stopsAway").optString(stops).ifEmpty { null }

  /** TTC leaves out the first Kojori stop and answers for the next one; both are the same place to it. */
  fun samePlace(stopId: String) = if (needsVehicle && stopId == "1:2994") "1:3932" else stopId

  companion object {
    fun read(text: String?): FollowPlan? =
      runCatching { FollowPlan(JSONObject(text ?: return null)).takeIf { it.json.optInt("version") == 1 } }.getOrNull()
  }
}

internal fun JSONArray.objects(): List<JSONObject> = (0 until length()).mapNotNull(::optJSONObject)

internal fun JSONObject.numberOrNull(name: String): Double? = optDouble(name).takeIf { it.isFinite() }
