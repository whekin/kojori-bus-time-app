package expo.modules.busfollow

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

class FollowStateTest {
  private val minute = 60_000L
  private fun at(time: String) = Instant.parse("2026-12-28T$time:00+04:00").toEpochMilli()
  /** A bus due at 14:16 that usually comes from 14:12 to 14:18, five minutes after 14:00 from its first stop at the earliest. */
  private val plan = Cases.plan("380 seen five stops away") {
    put("scheduledAt", at("14:16")).put("from", at("14:12")).put("to", at("14:18")).put("basis", "typical")
  }
  private val fresh = Memory(followedAt = at("13:30"))
  private fun Memory.live(at: Long, seen: Long, away: Double? = 5.5) = copy(askedAt = seen, answeredAt = seen, liveAt = at, seenAt = seen, stopsAway = away, lastLive = mapOf(plan.scheduledAt to at))
  private fun Memory.silent(seen: Long) = copy(askedAt = seen, answeredAt = seen)
  private fun view(memory: Memory, now: Long, plan: FollowPlan = this.plan, online: Boolean = true) = FollowState.view(plan, memory, now, online)

  @Test fun countsToTheUsualTimeUntilSomebodySeesTheBus() {
    val far = view(fresh, at("13:40"))
    assertEquals("380 in 32 min", far.title)
    assertEquals("Usual time 14:12", far.text)
    assertEquals(Look.EXPECTED, far.look)
    assertEquals(at("14:12"), far.countTo)
    // The bus should be on the road by now, so silence is worth telling.
    assertEquals("Usual time 14:12 · no live data", view(fresh.silent(at("14:05")), at("14:05")).text)
    assertEquals("Usual time 14:12 · no connection", view(fresh, at("14:05"), online = false).text)
    val near = view(fresh.live(at("14:14"), at("14:07")), at("14:07"))
    assertEquals("380 in 7 min", near.title)
    assertEquals("Live · 14:14 · 5 stops away", near.text)
    assertEquals(Look.DRIVING, near.look)
    assertEquals("7 min", near.chip)
  }

  @Test fun moreThanAnHourAheadTellsTheClock() {
    assertEquals("380 at 14:12", view(fresh.copy(followedAt = at("11:00")), at("11:00")).title)
    assertEquals("380", view(fresh, at("11:00")).chip)
  }

  @Test fun saysHowOldALiveTimeIsWhenNobodyCouldAskAgain() {
    val memory = fresh.live(at("14:14"), at("14:04"))
    val later = view(memory, at("14:08"), online = false)
    assertEquals("380 in 6 min", later.title)
    assertEquals("Live 4 min ago · 14:14 · 5 stops away · no connection", later.text)
    // Nobody sees it any more, and it is not drawn as if somebody did.
    assertEquals(Look.EXPECTED, later.look)
    assertFalse(later.stopsShown)
  }

  @Test fun goesBackToTheUsualTimeWhenTtcLosesTheBus() {
    // Its last live time still counts for how long to wait.
    val lost = fresh.live(at("14:21"), at("14:10")).silent(at("14:11"))
    val now = view(lost, at("14:13"))
    assertEquals("380 any minute now", now.title)
    assertEquals("Usual time 14:12 · until 14:21 · no live data", now.text)
    assertNull(now.countTo)
  }

  @Test fun keepsTheBusItKnowsWhenTtcStopsTimingIt() {
    val nothing = Sighting(null, null, null, null, emptyMap(), null)
    val stops = plan.before.associateBy { it.away }
    fun bus(away: Int) = listOf(Vehicle("b", stops.getValue(away).id, stops.getValue(away).lat!!, stops.getValue(away).lon!!))
    val timed = FollowState.answered(plan, fresh, nothing.copy(liveAt = at("14:14"), busId = "b", stopsAway = 1.2), bus(1), at("14:12") + 50_000)
    // TTC gives no time for the last minute, when it matters most.
    val drivesUp = FollowState.answered(plan, timed, nothing, bus(0), at("14:13") + 20_000)
    val view = view(drivesUp, at("14:13") + 20_000)
    assertEquals("380 is arriving", view.title)
    assertEquals("Live · 14:14 · Your stop is next", view.text)
    assertEquals(Look.DRIVING, view.look)
    // With its doors open it already heads for the next stop.
    val here = FollowState.answered(plan, timed, nothing, listOf(Vehicle("b", plan.after.first { it.nth == 1 }.id, plan.lat!!, plan.lon!!)), at("14:14"))
    assertNull(here.passedAt)
    assertEquals("380 is arriving", view(here, at("14:14")).title)
    assertEquals(1000, view(here, at("14:14")).position)
    // Another bus on the road is not this one, whose last place holds for a moment.
    val other = listOf(bus(0).single().copy(id = "c"))
    assertEquals("1 stop away · Usual time 14:12", view(FollowState.answered(plan, timed, nothing, other, at("14:14")), at("14:14")).text)
    assertEquals("Usual time 14:12 · until 14:18 · no live data", view(FollowState.answered(plan, timed, nothing, other, at("14:17")), at("14:17")).text)
    // Late, but on the road: it is not given up, and not called near before it is.
    val late = FollowState.answered(plan, timed, nothing, bus(7), at("14:30"))
    assertEquals("380 is on its way", view(late, at("14:30")).title)
    assertEquals("7 stops away · Usual time 14:12", view(late, at("14:30")).text)
    assertEquals(at("14:31"), FollowState.nextAsk(plan, late, at("14:30"), true))
    assertEquals("380 any minute now", view(FollowState.answered(plan, late, nothing, bus(2), at("14:34")), at("14:34")).title)
    assertTrue(view(late, at("14:34")).over)
  }

  @Test fun startsWithWhatTheAppKnows() {
    // A bus far behind the timetable: by its planned time alone it would be over before it was begun.
    val late = Cases.plan("380 seen five stops away") {
      put("scheduledAt", at("13:30")).put("from", at("13:27")).put("to", at("13:33")).put("liveAt", at("14:14"))
    }
    val view = view(Memory.atFirst(late, at("14:07")), at("14:07"), late)
    assertEquals("380 in 7 min", view.title)
    assertEquals("Live · 14:14", view.text)
    assertFalse(view.over)
    assertEquals(fresh, Memory.atFirst(plan, at("13:30")))
  }

  @Test fun endsByItself() {
    assertEquals("380 is arriving", view(fresh.live(at("14:14"), at("14:13"), 0.3), at("14:13") + 30_000).title)
    val gone = fresh.copy(passedAt = at("14:07"), passedKnownAt = at("14:08"))
    assertEquals("380 has left your stop", view(gone, at("14:08")).title)
    assertEquals("At about 14:07, 5 min before its usual time", view(gone, at("14:08")).text)
    assertFalse(view(gone, at("14:09")).over)
    assertTrue(view(gone, at("14:10")).over)
    assertEquals("At about 14:13", view(gone.copy(passedAt = at("14:13")), at("14:08")).text)
    // Nobody ever saw it.
    val overdue = view(fresh.silent(at("14:18")), at("14:19"))
    assertEquals("380 should be here by now", overdue.title)
    assertFalse(overdue.over)
    assertTrue(view(fresh.silent(at("14:23")), at("14:23")).over)
  }

  // ── A bus that waits where its line starts ────────────────────────────────

  private val further = Cases.plan("waits at the first stop, the rider further on")
  private val mine = Cases.plan("waits at the rider's own first stop")
  private fun Memory.waits(seen: Long) = copy(askedAt = seen, answeredAt = seen, waitingId = "waiting", waitedAt = seen)

  @Test fun tellsWhenABusAtTheRidersOwnFirstStopLeaves() {
    val here = view(fresh.waits(at("11:53")), at("11:53"), mine)
    assertEquals("505 leaves in 7 min", here.title)
    assertEquals("Bus is at the stop · leaves at 12:00", here.text)
    assertEquals(Look.PARKED, here.look)
    assertEquals("505 is leaving", view(fresh.waits(at("12:00")), at("12:00"), mine).title)
    assertEquals("505 is leaving", view(fresh.waits(at("12:00")), at("12:01"), mine).title)
    val late = view(fresh.waits(at("12:04")), at("12:04"), mine)
    assertEquals("505 is late leaving", late.title)
    assertEquals("Still at the stop · was to leave at 12:00", late.text)
    assertNull(late.countTo)
    // Without a bus there, it goes by the timetable, which holds at a first stop.
    assertEquals("By the timetable, 12:00", view(fresh, at("11:53"), mine).text)
  }

  @Test fun tellsBothTimesWhenTheRidersStopIsFurtherOn() {
    val waits = view(fresh.waits(at("11:55")), at("11:55"), further)
    assertEquals("505 in 15 min", waits.title)
    assertEquals("At its first stop · leaves at 12:00 · here about 12:10", waits.text)
    assertEquals(0, waits.position)
    val late = view(fresh.waits(at("12:05")), at("12:05"), further)
    assertEquals("505 is late leaving", late.title)
    assertEquals("Still at its first stop · was to leave at 12:00 · here after 12:15", late.text)
  }

  @Test fun noticesTheBusSettingOff() {
    val memory = fresh.waits(at("11:59"))
    val start = further.start!!
    val nothing = Sighting(null, null, null, null, emptyMap(), null)
    val gone = listOf(Vehicle("waiting", "1:9002", start.lat + 0.01, start.lon))
    val left = FollowState.answered(further, memory, nothing.copy(liveAt = at("12:11"), stopsAway = 8.5), gone, at("12:01"))
    assertEquals(at("12:01"), left.setOffAt)
    val drives = view(left, at("12:01"), further)
    assertEquals("On its way · 12:11 · 8 stops away", drives.text)
    assertEquals(Look.DRIVING, drives.look)
    // TTC places it but does not time it: it is still the bus that was seen leaving.
    val untimed = view(FollowState.answered(further, memory, nothing, listOf(Vehicle("waiting", "1:9003", start.lat + 0.01, start.lon)), at("12:01")), at("12:01"), further)
    assertEquals("On its way · TTC timetable 12:10 · 7 stops away", untimed.text)
    assertEquals(Look.DRIVING, untimed.look)
    // Having left late it comes late, also before TTC says where to it is heading.
    val lateLeft = FollowState.answered(further, fresh.waits(at("12:05")), nothing, listOf(gone.single().copy(nextStopId = "")), at("12:06"))
    val behindTime = view(lateLeft, at("12:06"), further)
    assertEquals("505 in 9 min", behindTime.title)
    assertEquals("On its way · here about 12:15", behindTime.text)
    assertEquals(Look.DRIVING, behindTime.look)
    // At the rider's own stop that means it is gone.
    val away = FollowState.answered(mine, memory, nothing, gone, at("12:01"))
    assertEquals("505 has left your stop", view(away, at("12:01"), mine).title)
    // However late it is, it is known to have driven past.
    val behind = further.after.first { it.nth == 3 }
    val later = FollowState.answered(further, left, nothing, listOf(Vehicle("waiting", behind.id, start.lat + 0.1, start.lon)), at("12:50"))
    assertNotNull(later.passedAt)
    // One bus has gone by and the departure's own may be right behind it: nothing is said, and the next one is waited for.
    val behindIt = Vehicle("own", further.before.first { it.away == 2 }.id, start.lat + 0.03, start.lon)
    val doubt = FollowState.answered(further, left, nothing, listOf(Vehicle("waiting", behind.id, start.lat + 0.1, start.lon), behindIt), at("12:14"))
    assertNull(doubt.passedAt)
    assertNull(doubt.busId)
    // TTC losing sight of it says nothing yet.
    val lost = FollowState.answered(further, memory, nothing, emptyList(), at("12:01"))
    assertEquals(0L, lost.setOffAt)
    assertEquals(Look.PARKED, view(lost, at("12:01"), further).look)
    assertEquals(Look.EXPECTED, view(FollowState.answered(further, lost, nothing, emptyList(), at("12:03")), at("12:03"), further).look)
  }

  @Test fun tellsTwoBusesAtTheFirstStopApart() {
    val start = mine.start!!
    val two = listOf(Vehicle("first", "", start.lat, start.lon), Vehicle("second", "", start.lat, start.lon))
    val gone = listOf(two[0].copy(nextStopId = "1:9001", lat = start.lat + 0.01), two[1])
    val sees = { id: String -> Sighting(null, null, null, null, emptyMap(), id) }
    val both = FollowState.answered(mine, fresh.waits(at("11:55")).copy(waitingId = "first"), sees("second"), two, at("11:56"))
    assertEquals("first", both.waitingId)
    // Ahead of time that was an earlier departure's, as long as another one still stands there.
    val early = FollowState.answered(mine, both, sees("second"), gone, at("11:58"))
    assertNull(early.passedAt)
    assertEquals("second", early.waitingId)
    assertEquals("505 leaves in 2 min", view(early, at("11:58"), mine).title)
    // On time it is this one's, and the other waits for the next.
    assertNotNull(FollowState.answered(mine, both, sees("second"), gone, at("12:00")).passedAt)
  }

  @Test fun aBusStandingThereTooEarlyIsAnEarlierOnes() {
    val nothing = Sighting(null, null, null, null, emptyMap(), "waiting")
    assertNull(FollowState.answered(further, fresh, nothing, emptyList(), at("11:30")).waitingId)
    assertNotNull(FollowState.answered(further, fresh, nothing, emptyList(), at("11:45")).waitingId)
  }

  // ── When to ask and when to ring ──────────────────────────────────────────

  @Test fun asksRarelyFarAwayAndMoreOftenNearTheEnd() {
    fun pause(memory: Memory, now: Long, screenOn: Boolean = false) = (FollowState.nextAsk(plan, memory, now, screenOn)!! - now) / 1000
    // Nothing is on the road before the bus can be at its first stop.
    assertEquals(plan.watchFrom, FollowState.nextAsk(plan, fresh, at("13:35"), true))
    assertEquals(600, pause(fresh.live(at("14:40"), at("14:00")), at("14:00")))
    assertEquals(180, pause(fresh.live(at("14:40"), at("14:00")), at("14:00"), screenOn = true))
    assertEquals(300, pause(fresh.live(at("14:20"), at("14:00")), at("14:00")))
    assertEquals(60, pause(fresh.live(at("14:10"), at("14:00")), at("14:00")))
    assertEquals(30, pause(fresh.live(at("14:04"), at("14:00")), at("14:00")))
    // When TTC does not answer, it is left in peace for longer and longer.
    val failed = generateSequence(fresh.live(at("14:04"), at("14:00"))) { FollowState.failed(it, at("14:00")) }.take(6).toList()
    assertEquals(listOf(30L, 60L, 120L, 240L, 300L, 300L), failed.map { pause(it, at("14:00")) })
    assertNull(FollowState.nextAsk(plan, fresh.copy(passedAt = 1), at("14:00"), true))
  }

  @Test fun ringsOnceWithFiveMinutesLeft() {
    fun rings(memory: Memory, now: Long, plan: FollowPlan = this.plan) = FollowState.shouldRing(plan, memory, now)
    val seen = fresh.live(at("14:14"), at("14:07"))
    assertFalse(rings(seen, at("14:08")))
    assertTrue(rings(seen, at("14:08") + 1))
    assertFalse(rings(seen.copy(rangAt = 1), at("14:09")))
    // Who asks with so little left is looking already.
    assertFalse(rings(seen.copy(followedAt = at("14:08")), at("14:09")))
    // As long as it stands at its first stop, five minutes away, there is no hurry; setting off is what to tell.
    val five = Cases.plan("waits at the first stop, the rider further on") { put("from", at("12:05")).put("to", at("12:08")) }
    val stands = fresh.waits(at("12:02")).copy(followedAt = at("11:30"))
    assertFalse(rings(stands, at("12:02"), five))
    assertTrue(rings(stands.copy(setOffAt = at("12:03"), onRoadAt = at("12:03"), onRoad = 5.0), at("12:03"), five))
    // Setting off is news when the bus is to be here soon, and too early to go when it is not.
    val left = fresh.copy(followedAt = at("11:30"), setOffAt = at("12:01")).live(at("12:11"), at("12:01"))
    assertTrue(rings(left, at("12:01"), further))
    assertFalse(rings(left.copy(liveAt = at("12:25")), at("12:01"), further))
  }

  @Test fun remembersEverythingOverARestart() {
    val memory = fresh.live(at("14:14"), at("14:07")).copy(waitingId = "a", waitedAt = 3, setOffAt = 4, busId = "b", onRoadAt = 8, onRoad = 1.5, passedAt = 5, passedKnownAt = 6, rangAt = 7, failures = 2)
    assertEquals(memory, Memory.read(memory.toJson()))
    assertEquals(fresh, Memory.read(fresh.toJson()))
    assertNull(Memory.read("{}"))
  }

  @Test fun movesAlongTheRoad() {
    fun position(away: Double) = view(fresh.live(at("14:14"), at("14:07"), away), at("14:07")).position
    val places = listOf(16.0, 12.5, 8.0, 4.0, 2.5, 1.0, 0.2).map(::position)
    assertEquals(places.sorted(), places)
    assertEquals(0, places.first())
    assertEquals(400, position(4.0))
    assertEquals(970, position(0.2))
    // By time alone it moves too.
    assertTrue(view(fresh, at("13:40")).position < view(fresh, at("14:05")).position)
  }
}
