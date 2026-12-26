package expo.modules.busfollow

import android.content.Context
import org.json.JSONArray

/** One request to TTC: which question, when, and its HTTP status, "timeout", or "offline" when it never got to TTC. */
internal data class Asked(val startedAt: Long, val finishedAt: Long, val question: String, val result: Any, val retryAfter: String?)

/**
 * What the service asked TTC while nobody was looking, for docs/ttc-limits.md. The app takes it when it opens and counts
 * it together with its own requests (src/services/ttc-stats.ts): only in one order can it tell how many came before a
 * refusal and how long the refusal lasted, when the app met one end of it and the service the other.
 *
 * It names no stop and no route. It is held in memory and written down now and then, not at every request.
 */
internal class TtcJournal(private val load: () -> String?, private val save: (String?) -> Unit) {
  private var asked: ArrayDeque<Asked>? = null
  private var savedAt = 0L

  @Synchronized fun add(entry: Asked) {
    val list = entries()
    list.addLast(entry)
    while (list.size > MOST) list.removeFirst()
    if (entry.finishedAt - savedAt !in 0 until SAVE_EVERY) write(entry.finishedAt)
  }

  /** The bus has gone, or the service is being stopped. */
  @Synchronized fun keep(now: Long) {
    if (!asked.isNullOrEmpty()) write(now)
  }

  @Synchronized fun take(): String {
    val json = toJson(entries())
    if (entries().isNotEmpty()) save(null)
    asked = ArrayDeque()
    savedAt = 0
    return json
  }

  private fun entries() = asked ?: ArrayDeque(read(load())).also { asked = it }

  private fun write(now: Long) {
    savedAt = now
    save(toJson(entries()))
  }

  companion object {
    /** More than one followed bus needs, and the app has to be opened to follow the next one. */
    const val MOST = 500
    const val SAVE_EVERY = 5 * 60_000L

    @Volatile private var shared: TtcJournal? = null

    fun of(context: Context): TtcJournal = shared ?: synchronized(this) {
      shared ?: run {
        // Not among the things of FollowStore, which are forgotten with the bus.
        val prefs = context.applicationContext.getSharedPreferences("gzaap_ttc_requests", Context.MODE_PRIVATE)
        TtcJournal({ prefs.getString("asked", null) }, { prefs.edit().putString("asked", it).apply() }).also { shared = it }
      }
    }

    fun toJson(entries: Collection<Asked>): String =
      JSONArray(entries.map { JSONArray(listOf(it.startedAt, it.finishedAt, it.question, it.result, it.retryAfter)) }).toString()

    fun read(json: String?): List<Asked> = runCatching {
      val rows = JSONArray(json ?: return emptyList())
      (0 until rows.length()).map { rows.getJSONArray(it) }.map {
        Asked(it.getLong(0), it.getLong(1), it.getString(2), it.get(3), if (it.isNull(4)) null else it.getString(4))
      }
    }.getOrDefault(emptyList())
  }
}
