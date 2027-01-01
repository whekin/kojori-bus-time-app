# Buses that leave out a part of their line

`src/transit/detours.ts` is the only place that knows of them: the line, the stops left out and the nearest served one to each, since when, how many minutes TTC counts too many, and when buses come to the stops after it since then. The next one is an entry in `DETOURS`; the end of one is taking its entry out, over the air. Once TTC's own timetable no longer lists the stops, an entry does nothing.

What goes by it:

- **Live times** (`arrivalsByRoad`): the left-out part is taken out of TTC's minutes for as long as the bus may not be past it, told by how long the time is and where the buses are. In doubt the earlier time is told.
- **Usual times** (`usualSince`) after it, also in the widget. They say what they rest on (`measured`): one window for all departures (`line`) or each one's own, moved (`moved`). The opened bus words it so, and never as "8 of 10".
- **Stops away and drives** (`skippedBetween`, `stopBehind`): the card, the road, the bus's label on the map, buses near the rider, and when a bus was at an earlier stop (`passed-early.ts`, `passed-stop.ts`). The drives themselves come from the whole month, less what the detour saves (`saves`).
- **The stops left out** (`servedInstead`): no times on Buses, the start screen and in the widget, but one line saying so (`NotServedNotice`, `useNotServed`). The Timetable shows TTC's timetable as it is, with that line above it. The near-you board, the way back and ways to a place never offer such a stop; lists of a line's stops and the search say it beside its name.
- **The comparison of times** says under "TTC live" that a part of the route is taken out, for the times where it is (`shortened`).
- **The notification**: `skips`, `before`, `after` and `early` in the follow plan, see [agents/architecture.md](agents/architecture.md).

## It ends by itself

`detour-watch.ts` sees every answer of TTC about where the buses of the line are (`noteBuses` in `src/services/detour-memory.ts`, kept on the phone). A bus that TTC sends to the far end of the left-out part, the middle third of its stops, and that is seen in there twice, ends the detour for both ways: from then on TTC is taken at its word and the stops have their buses back.

- The stops near the turn prove nothing: TTC names the first of them for buses that go past, the last ones lie across the street from it, and on 19 December at 22:49 a bus drove in as far as the second one and came back.
- Once ended it stays so for the service day whatever single buses do, and on later days until two buses are seen going past, so nobody has to see it anew every morning.
- The month as one phone would have seen it: ended on 24 November with the first bus, never begun again until two buses had gone past on the morning of 19 December, and not ended by the bus of that evening. Each of the 25 days with the loop is recognised on its own, all but one by 07:48.
- Each phone has to see it for itself. Five minutes with the app open at a random moment catch it in about one case of six; looking while a bus is at the far end does it. Until then a bus before the loop is told up to 8 minutes too early, and one inside the loop is told right.
- The version of 26 December (`kojori-native-10`) cannot do this: there the entry has to be taken out over the air.

## 380 in Kojori, since 18 December 2026

Until 17 December every 380 drove the loop through Baratashvili and Mazniashvili streets, on the 18th only the morning ones, since then none, in both directions. TTC's timetable and its live times still contain it. Nobody has announced it, so the app says "at present".

- **What is left out** is `1:4576` to `1:4183`. TTC goes on naming `1:4576` as the next stop, but buses turn off 180 m before it, at `1:3539`, where the loop comes back to the road: of 117 buses to Tbilisi none was seen within 150 m of `1:4576`, before that 7 or 8 looks a day were.
- **What TTC's live time is**: its planned drive from the next stop of the bus, with the wait at the first stop. So it holds the whole loop until TTC names a stop behind it, and then falls from 13 to 4 minutes at Kojori Center.
- **8 minutes** (`ttcAdds`): the loop is 6 to 7 by the plan, and TTC holds the bus at the turn for another one or two. On 27 December, looked at every 20 seconds, it gave 15:02 from the first stop on, and the bus came at 15:02. Over 385 looks from 18 to 23 December, with TTC's number put together from its plan, buses had gone more than a minute before the told time in 6% (93% without it); the time told is 1.7 minutes early in the middle.
- **Usual times** after it are from 18 to 23 December only: 80 to 85 trips per stop to Tbilisi, one window for all departures. That did better on days it had not seen than moving each departure's own window: 85% of the buses inside, 2% more than a minute before it. To Kojori, three stops before the end, the hour matters more, and each departure's window is moved by 4 minutes (71 to 81 trips).
- **A bus late at its first stop** (`lateAtStart`) counts as seen there, as only TTC's live time tells of it. On screen nothing is counted down until it has left (`notLeftYet`).
- One bus did drive 150 m into the loop and back, on 19 December at 22:49, the last one of the day.

What it does not mend: farther down the line TTC's live times are too late with or without the loop, as buses drive faster than planned (at Tabakhmela by some 6 minutes).

The website's departure board (`site/landing.js`, `site/board.ts`) goes by the same entry: `scripts/site-board.ts` works its times out with the app's rules when the site is built. It asks TTC only about the stop, so it cannot notice that the loop is driven again: that takes the entry out and a new build.
