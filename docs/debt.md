# Buses nearby

- **Old timetable after deleting a trip.** In `src/transit/data.ts`, `planQuery` can reuse a cached timetable without checking its age. Save a city trip, expire its timetable, delete the trip and open the same line in Nearby. Check that an old departure cannot appear as a current TTC time without a warning.
- **Failed location refresh.** In `src/components/first-launch/finder.tsx`, a failed refresh can leave the old list visible without explaining which location it uses. Get a precise fix, make the next request time out and tap Locate again. Keep the old list usable, but tell the rider the location did not update.
- **Immediate repeat on Android.** In `src/components/first-launch/finder.tsx`, two Enter events before the list updates can open a ride twice. Send both events together on 315 and check that a single Back returns to the list.
- **Keyboard on the trip chooser.** In `src/app/_layout.tsx`, Tab on Android can reach Buses behind the chooser before Nearby opens. Check that Tab stays on visible buttons.
- **Keyboard after filtering.** In `src/components/first-launch/finder.tsx`, opening a ride using a physical keyboard after typing a filter can leave the onscreen keyboard open. Check that the first Back returns to the filtered list.

# All buses at a stop

- **Saving the current trip.** In `src/app/index.tsx`, saving the same trip at the same stop can leave the full list open. Open 380/316 from All at a saved stop and save again. Check that My trip opens.
- **Timetables on busy platforms.** In `src/hooks/use-near-times.ts`, only the first 12 city rows initially get timetables. With more lines and no live estimate for a later row, compare its time in All and after opening the line. Check that scrolling can reveal scheduled times without fetching every timetable at once.
- **Pull to refresh on wide Android screens.** In `src/app/index.tsx`, the gesture refreshes the trip's queries, which can omit other lines' timetables. In All, check that pulling refreshes the visible lines as well as shared stop arrivals.

# Trip transfer

- **A stop the ready trip does not have.** In `takenAgain` (`src/transit/companions.ts`), a code or the search without an exit, boarded at a stop that is not saved with the ready Kojori trip, opens that trip at its old stop: the ready stops they share count as knowing it. Have 380/316 without 1:3639 and open `#trip=tbilisi.3639`. Check that it is boarded there.

# Trip destinations

- **Detour text in the widget.** In `src/transit/widget.ts`, a temporarily skipped exit gets the same message as a stop without a direct bus. Choose Udzo while the 380 loop is skipped and compare the widget with Buses.
- **Many direct lines.** In `src/transit/hooks.ts`, a pair of stops with 20 or more connecting lines can trigger simultaneous timetable requests. Check peak concurrency with an empty cache and a local TTC stub, including retries after a refusal.
- **Offline restart.** In `src/components/departure-board.tsx`, the warning about missing timetables can disappear after restarting offline. From Shindisi to Freedom Square with only 380 and 316 cached, check that Buses still explains why three lines have no times.
- **Back from a raised sheet.** In `src/hooks/use-stop-board.ts`, open All at another stop, raise the sheet, open a line and press Back twice. Check that My trip for that stop is reachable before returning to the boarding stop.
- **Spoken card label.** In `src/components/start-screen.tsx`, listen to a trip card with an exit. Check for repeated punctuation after the departure time.
- **Location after a transfer.** In `src/app/_layout.tsx`, test a trip link with one saved pair, location already allowed and launch set to Ask. Check that a delayed location hint cannot switch the imported trip to its reverse.
- **Keyboard focus on the exit map.** In `src/components/exit-map.tsx`, tab through the Android map with no stop selected. Some steps have no visible focus indicator. Verify that focus stays visible and that Enter cannot select a hidden list row.
- **Incomplete offline summaries.** In `src/components/start-screen.tsx` and `src/transit/widget.ts`, check Shindisi Center towards Tbilisi after an offline restart with only 380 and 316 cached. The main board warns that three timetables are missing, but the start card and widget do not.
- **Map colours at shared stops.** In `src/transit/model.ts`, compare 374 and 382 while moving between stops 1:3645 and 1:4175. Both can appear purple at the first stop, and 374 changes to blue at the second.
