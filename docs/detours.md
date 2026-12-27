# Buses that leave out a part of their line

`src/transit/detours.ts` is the only place that knows of them: the line, the stops left out, since when, how many minutes TTC counts too many, and when buses come to the stops after it since then. The next one is an entry in `DETOURS`; the end of one is taking its entry out, over the air. Once TTC's own timetable no longer lists the stops, an entry does nothing.

## 380 in Kojori, since 18 December 2026

Until 17 December every 380 drove the loop through Baratashvili and Mazniashvili streets, on the 18th only the morning ones, since then none, in both directions. TTC's timetable and its live times still contain it. Nobody has announced it, so the app says "at present".

- **What is left out** is `1:4576` to `1:4183`. TTC goes on naming `1:4576` as the next stop, but buses turn off 180 m before it, at `1:3539`, where the loop comes back to the road: of 117 buses to Tbilisi none was seen within 150 m of `1:4576`, before that 7 or 8 looks a day were.
- **What TTC's live time is**: its planned drive from the next stop of the bus, with the wait at the first stop. So it holds the whole loop until TTC names a stop behind it, and then falls from 13 to 4 minutes at Kojori Center.
- **8 minutes** (`ttcAdds`): the loop is 6 to 7 by the plan, and TTC holds the bus at the turn for another one or two. On 27 December, looked at every 20 seconds, it gave 15:02 from the first stop on, and the bus came at 15:02. Over 385 looks from 18 to 23 December, with TTC's number put together from its plan, buses had gone more than a minute before the told time in 6% (93% without it); the time told is 1.7 minutes early in the middle.
- **Usual times** after it are from 18 to 23 December only: 80 to 85 trips per stop to Tbilisi, one window for all departures. That did better on days it had not seen than moving each departure's own window: 85% of the buses inside, 2% more than a minute before it. To Kojori, three stops before the end, the hour matters more, and each departure's window is moved by 4 minutes (71 to 81 trips).
- **A bus late at its first stop** (`lateAtStart`) counts as seen there, as only TTC's live time tells of it.
- One bus did drive 150 m into the loop and back, on 19 December at 22:49, the last one of the day.

What it does not mend: farther down the line TTC's live times are too late with or without the loop, as buses drive faster than planned (at Tabakhmela by some 6 minutes).

The rules of the notification get the same as `skips` in the follow plan, see [agents/architecture.md](agents/architecture.md).
