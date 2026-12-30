# Buses nearby

- **Old timetable after deleting a trip.** In `src/transit/data.ts`, `planQuery` can reuse a cached timetable without checking its age. Save a city trip, expire its timetable, delete the trip and open the same line in Nearby. Check that an old departure cannot appear as a current TTC time without a warning.
- **Failed location refresh.** In `src/components/first-launch/finder.tsx`, a failed refresh can leave the old list visible without explaining which location it uses. Get a precise fix, make the next request time out and tap Locate again. Keep the old list usable, but tell the rider the location did not update.
- **Immediate repeat on Android.** In `src/components/first-launch/finder.tsx`, two Enter events before the list updates can open a ride twice. Send both events together on 315 and check that a single Back returns to the list.
- **Keyboard on the trip chooser.** In `src/app/_layout.tsx`, Tab on Android can reach Buses behind the chooser before Nearby opens. Check that Tab stays on visible buttons.
- **Keyboard after filtering.** In `src/components/first-launch/finder.tsx`, opening a ride using a physical keyboard after typing a filter can leave the onscreen keyboard open. Check that the first Back returns to the filtered list.
