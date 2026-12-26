package expo.modules.busfollow

import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URL
import java.net.URLEncoder

/** The two questions about buses that src/transit/data.ts asks too. */
internal class TtcClient(private val base: String, private val key: String, private val onAsked: (Asked) -> Unit = {}) {
  fun arrivals(stopId: String): List<Arrival> =
    JSONArray(get("arrivals", "/v2/stops/${encoded(stopId)}/arrival-times?locale=en&ignoreScheduledArrivalTimes=false")).objects().map {
      Arrival(
        it.optString("shortName"), it.optString("patternSuffix"), it.optString("vehicleMode"), it.optBoolean("realtime"),
        it.optDouble("realtimeArrivalMinutes"), it.optDouble("scheduledArrivalMinutes"),
      )
    }

  fun vehicles(routeId: String, pattern: String): List<Vehicle> =
    JSONObject(get("positions", "/v3/routes/${encoded(routeId)}/positions?patternSuffixes=${encoded(pattern)}"))
      .optJSONArray(pattern)?.objects().orEmpty().mapNotNull(::vehicle)

  private fun get(question: String, path: String): String {
    val startedAt = System.currentTimeMillis()
    var result: Any = "offline"
    var retryAfter: String? = null
    val connection = URL(base + path).openConnection() as HttpURLConnection
    return try {
      connection.connectTimeout = 10_000
      connection.readTimeout = 10_000
      connection.setRequestProperty("x-api-key", key)
      val status = connection.responseCode
      result = status
      retryAfter = connection.getHeaderField("Retry-After")
      if (status != 200) throw java.io.IOException("HTTP $status")
      connection.inputStream.bufferedReader().use { it.readText() }
    } catch (error: SocketTimeoutException) {
      result = "timeout"
      throw error
    } finally {
      connection.disconnect()
      onAsked(Asked(startedAt, System.currentTimeMillis(), question, result, retryAfter))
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
