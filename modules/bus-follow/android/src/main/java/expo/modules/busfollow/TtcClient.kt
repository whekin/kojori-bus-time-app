package expo.modules.busfollow

import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/** The two questions about buses that src/transit/data.ts asks too. */
internal class TtcClient(private val base: String, private val key: String) {
  fun arrivals(stopId: String): List<Arrival> =
    JSONArray(get("/v2/stops/${encoded(stopId)}/arrival-times?locale=en&ignoreScheduledArrivalTimes=false")).objects().map {
      Arrival(
        it.optString("shortName"), it.optString("patternSuffix"), it.optString("vehicleMode"), it.optBoolean("realtime"),
        it.optDouble("realtimeArrivalMinutes"), it.optDouble("scheduledArrivalMinutes"),
      )
    }

  fun vehicles(routeId: String, pattern: String): List<Vehicle> =
    JSONObject(get("/v3/routes/${encoded(routeId)}/positions?patternSuffixes=${encoded(pattern)}"))
      .optJSONArray(pattern)?.objects().orEmpty().mapNotNull(::vehicle)

  private fun get(path: String): String {
    val connection = URL(base + path).openConnection() as HttpURLConnection
    return try {
      connection.connectTimeout = 10_000
      connection.readTimeout = 10_000
      connection.setRequestProperty("x-api-key", key)
      if (connection.responseCode != 200) throw java.io.IOException("HTTP ${connection.responseCode}")
      connection.inputStream.bufferedReader().use { it.readText() }
    } finally {
      connection.disconnect()
    }
  }

  private fun encoded(value: String) = URLEncoder.encode(value, "UTF-8")

  companion object {
    fun vehicle(json: JSONObject): Vehicle? {
      val id = json.optString("vehicleId")
      val lat = json.numberOrNull("lat") ?: return null
      val lon = json.numberOrNull("lon") ?: return null
      if (id.isEmpty() || (lat == 0.0 && lon == 0.0)) return null
      return Vehicle(id, if (json.isNull("nextStopId")) "" else json.optString("nextStopId"), lat, lon)
    }
  }
}
