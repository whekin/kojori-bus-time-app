package expo.modules.busfollow

import org.json.JSONArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.net.InetAddress
import java.net.ServerSocket
import kotlin.concurrent.thread

class TtcJournalTest {
  private var disk: String? = null
  private var writes = 0
  private fun journal() = TtcJournal({ disk }, { disk = it; writes++ })
  private fun ok(at: Long) = Asked(at, at + 100, "positions", 200, null)

  @Test fun writesNowAndThenAndNotAtEveryRequest() {
    val journal = journal()
    // A look every half a minute for twenty minutes, as in the last minutes before a bus.
    for (i in 0L until 40) journal.add(ok(1_000_000_000 + i * 30_000))
    assertEquals(4, writes)
    journal.keep(1_000_000_000 + 40 * 30_000)
    assertEquals(40, JSONArray(disk).length())
  }

  @Test fun isHandedOverOnceAlsoAfterTheProcessWasGone() {
    journal().apply { add(Asked(1_000_000_000, 1_000_000_200, "arrivals", 429, "Wed, 21 Oct 2026 07:28:00 GMT")); keep(1_000_000_300) }
    val later = journal()
    later.add(Asked(1_000_060_000, 1_000_070_000, "positions", "timeout", null))
    assertEquals(
      """[[1000000000,1000000200,"arrivals",429,"Wed, 21 Oct 2026 07:28:00 GMT"],[1000060000,1000070000,"positions","timeout",null]]""",
      later.take(),
    )
    assertNull(disk)
    assertEquals("[]", later.take())
    assertEquals("[]", journal().take())
  }

  @Test fun staysSmallAndSurvivesNonsense() {
    val journal = journal()
    for (i in 0L until 2_000) journal.add(ok(1_000_000_000 + i * 60_000))
    val rows = JSONArray(journal.take())
    assertEquals(TtcJournal.MOST, rows.length())
    assertEquals(1_000_000_000 + 1_999 * 60_000L, rows.getJSONArray(rows.length() - 1).getLong(0))
    assertTrue(rows.toString().length < 25_000)
    disk = "not json"
    assertEquals("[]", journal().take())
  }

  @Test fun tellsRefusalsFromAPhoneWithoutAConnection() {
    val asked = mutableListOf<Asked>()
    ServerSocket(0, 1, InetAddress.getLoopbackAddress()).use { server ->
      thread {
        for (answer in listOf("200 OK\r\nContent-Length: 2\r\n\r\n{}", "429 Too Many Requests\r\nRetry-After: 120\r\nContent-Length: 0\r\n\r\n")) {
          server.accept().use { client ->
            client.getInputStream().bufferedReader().run { while (!readLine().isNullOrEmpty()) Unit }
            client.getOutputStream().run { write("HTTP/1.1 $answer".toByteArray()); flush() }
          }
        }
      }
      val ttc = TtcClient("http://127.0.0.1:${server.localPort}", "key", asked::add)
      ttc.vehicles("1:R1", "0:01")
      assertTrue(runCatching { ttc.arrivals("1:1") }.isFailure)
    }
    val closed = ServerSocket(0).use { it.localPort }
    assertTrue(runCatching { TtcClient("http://127.0.0.1:$closed", "key", asked::add).arrivals("1:1") }.isFailure)
    assertEquals(listOf("positions" to 200, "arrivals" to 429, "arrivals" to "offline"), asked.map { it.question to it.result })
    assertEquals(listOf(null, "120", null), asked.map { it.retryAfter })
  }
}
