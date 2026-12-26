package expo.modules.busfollow

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Holds these rules to the app's: src/transit/follow-cases.test.ts asks the app the same and writes down its answers. */
class FollowRulesTest {
  @Test fun agreesWithTheApp() {
    val file = Cases.file
    val cases = file.getJSONArray("cases").objects()
    assertTrue(cases.size > 20)
    for (case in cases) {
      val name = case.getString("name")
      val plan = FollowPlan(case.getJSONObject("plan").put("words", file.getJSONObject("words")))
      val now = case.getLong("now")
      val arrivals = case.getJSONArray("arrivals").objects().map {
        Arrival(it.getString("shortName"), it.getString("patternSuffix"), it.getString("vehicleMode"), it.getBoolean("realtime"),
          it.getDouble("realtimeArrivalMinutes"), it.getDouble("scheduledArrivalMinutes"))
      }
      val vehicles = case.getJSONArray("vehicles").objects().mapNotNull(TtcClient::vehicle)
      val lastLive = case.getJSONObject("lastLive").let { live -> live.keys().asSequence().associate { it.toLong() to live.getLong(it) } }
      val sighting = FollowRules.look(plan, arrivals, vehicles, lastLive, case.getLong("askedAt"), now)

      val expected = case.getJSONObject("expected")
      if (expected.isNull("liveAt")) assertEquals(name, null, sighting.liveAt)
      else assertEquals(name, expected.getLong("liveAt").toDouble(), sighting.liveAt!!.toDouble(), 1000.0)
      assertEquals(name, if (expected.isNull("stopsAway")) null else expected.getInt("stopsAway"), sighting.stopsAway?.toInt())
      assertEquals(name, if (expected.isNull("busId")) null else expected.getString("busId"), sighting.busId)
      assertEquals(name, expected.getBoolean("passed"), sighting.passedAt != null)
      if (!expected.isNull("passedAt")) assertEquals(name, expected.getLong("passedAt").toDouble(), sighting.passedAt!!.toDouble(), 1000.0)
      assertEquals(name, if (expected.isNull("waiting")) null else expected.getString("waiting"), sighting.waitingId)
    }
  }
}

internal object Cases {
  val file: JSONObject by lazy { JSONObject(javaClass.classLoader!!.getResource("follow-cases.json")!!.readText()) }

  /** The plan of a case, to try the rest of the logic on. */
  fun plan(name: String, change: JSONObject.() -> Unit = {}): FollowPlan {
    val plan = file.getJSONArray("cases").objects().first { it.getString("name") == name }.getJSONObject("plan")
    return FollowPlan(JSONObject(plan.toString()).put("words", file.getJSONObject("words")).apply(change))
  }
}
