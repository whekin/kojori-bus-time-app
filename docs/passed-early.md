# "Bus 316 due 16:08 already passed"

`src/transit/passed-early.ts`, shown by `src/components/passed-early-card.tsx` (Buses) and `CardSchedule` in `src/components/start-screen.tsx`. The phone reads it from TTC's vehicle positions, which it asks for anyway. No server, no flag, no extra request.

## When it is said

`passedEarly()` looks at one answer of TTC, so somebody who opens the app after the bus has gone is told as well.

1. **When was the bus at the stop?** Read back from the stop it is driving to now, as a range. On 380 and 316 the learned usual times (`bakedTypical`) of both stops give the drive, give or take up to 3 minutes. Elsewhere it is TTC's planned drive, from 0.55 of it to 1.5. Ranges over 10 minutes are not told.
2. **Which departure was it?** The one it came closest to, by the usual time where it is known. The whole range must be 20 minutes after the departure before, and the bus no more than 15 minutes, or a third of the gap, ahead.
3. **Was it early?** The whole range must be at least a minute before the timetable time and its middle two. A bus leaves the first stop by the timetable and can only gain on the way (3 minutes and half of the planned drive); an "early" bus near the start of a line is a late one of the departure before.
4. **Could the bus still come?** Nothing is said while another bus on its way, or standing at the stop with its doors open, comes nearer to this departure than to the following one, while TTC still times this departure, or when it had just timed it more than 4 minutes later than we read.
5. Nothing at a line's first stop, on a line that calls twice, or by a timetable that does not list the day.

`unexpected` tells the two kinds apart:

| The bus passed | Told | Until |
|---|---|---|
| before the time the app was showing | "10 min early", in amber | 5 minutes after the timetable time |
| in its usual window, before the timetable | "6 min before the timetable", quiet, only on Buses | the timetable time |
| later | not told, the departure is closed (`passed-stop.ts`) | |

The notification of a followed bus tells the same with the app closed: `earlyPlan()` works out the limits and drives beforehand, and `FollowRules.kt` puts the buses in (see "Following a bus" in [agents/architecture.md](agents/architecture.md)).

The narrowest range seen of a passage is kept (`rememberEarly`), so the note does not change while the bus drives on, and stays when TTC falls silent. A departure that is told is always closed too, so it can never stand as "not confirmed" beside it.

## The replay

380 and 316 from 24 November to 23 December 2026, TTC's positions about every two minutes, each answer taken as somebody opening the app. The truth is when buses crossed the stop and the trip their whole run was matched to on the server.

| Stop | Told a day | of these "early" | Wrong in the month | Early buses never told | Told when the app was opened in time |
|---|---|---|---|---|---|
| Kojori Center, 380 | 6.8 | 3.4 | 0 of 198 | 36 of 168 | 93% |
| Kojori Center, 316 | 17.7 | 3.0 | 0 of 513 | 8 of 437 | 100% |
| Liberty Square, both | 0 | 0 | 0 | none ran early | |
| Tabakhmela (Tamar Mepe), 380 | 21.6 | 3.2 | 0 of 626 | 12 of 565 | 100% |
| Tabakhmela (Tamar Mepe), 316 | 19.9 | 2.4 | 0 of 578 | 4 of 512 | 100% |
| Kojori Bakradze, 380 | 21.6 | 1.1 | 0 of 627 | 6 of 620 | 66% |
| Kojori Bakradze, 316 | 14.0 | 0.9 | 0 of 407 | 21 of 425 | 63% |

- "Early" here is 2 minutes or more before the timetable. Those never told were nearly all 2 to 4 minutes early, too close to on time; two of the 87 were 7 and 9 minutes early.
- After none of the messages did any bus of the line come within 10 minutes of the timetable time.
- The range held the real passage in 94 to 100% of the answers; the middle was off by 3 minutes at most in nine of ten.
- Near the end of a line TTC stops showing the bus, so those who open the app late are not told.
- Taken as lines without learned times: 2090 messages, none wrong, but fewer who come late are told (0 to 87%).
- The rule of `passed-stop.ts`, which closes departures silently, hid a bus still to come 6 times in the month; since it too looks for another bus on its way, once, and it closes as many departures as before. Its times are no good for telling: it would have called 33 buses of 380 at Kojori Center early that were not: buses drive a quarter faster than TTC plans, so the plan puts them at the stop too early.
- The guard on another bus still coming avoided 8 wrong messages, the one on early starts another. A bus standing at the stop was added later: at a third of all stops it changes 17 messages in the month, some of them plainly wrong, and none at the stops above.
- The usual times were learned from the same month, which flatters 380 and 316 a little. What TTC's live times add (point 4) could not be replayed.
