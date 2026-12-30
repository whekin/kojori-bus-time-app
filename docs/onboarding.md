# First launch

How somebody new gets to their first bus, and what the app tells later. The design and its reasons: the owner's note `design-explorations/onboarding/NOTE.md` (outside this repository).

## Who is new

An old rider taken for a new one would lose sight of their trips, so in doubt everybody is old.

- `src/services/used-before.ts` reads the names of everything stored **before anything writes** (`wasUsedBefore`, asked while the module loads). One key of ours is enough: `@kojori_`, `@ttc_`, `@gzaap_`. Storage that cannot be read counts as used. The website shares the browser's storage, so its own `gzaap-landing-lang` does not count.
- `readStoredFavorites` in `src/transit/legacy.ts` turns that into `saved`, `new` (no trips, first screen), `migrate` (used, but from before trips: Kojoring Time's stops become the two Kojori trips) or `unreadable` (nothing is overwritten).
- The ready Kojori trips keep the ids `legacy:toKojori` and `legacy:toTbilisi`: widgets and links use them. `readyKojoriTrips()` makes them.

## Where things are

| What | Where |
| --- | --- |
| Which screen shows | `src/app/_layout.tsx`: no trips → `FinderHost start="first"`; "Add a trip" → the same finder from its search; "Buses nearby" → the same finder from what leaves around the rider; editing a trip → `trip-editor.tsx` |
| The finder | `src/components/first-launch/`: `finder.tsx` (steps and going back), `pages.tsx` (first screen, search, line), `lists.tsx` (near you, a stop, a place), `map-stage.tsx` (map with a sheet), `ride.tsx` (one line looked at without a trip) |
| Every stop and line | `assets/ttc-network.json`, read by `src/transit/network.ts`, loaded apart from the app's start by `use-network.ts` |
| What leaves near you | `src/transit/near-board.ts` (which rows, in what order), `use-near-times.ts` (when) |
| Search | `src/transit/network-search.ts`; names people use for places in `src/scene/destinations.ts` |
| Saving a trip | `use-take-trip.ts`; the way back and "goes there too" in `src/transit/companions.ts` |
| Hints and messages | `use-hints.ts`, `src/services/hint-memory.ts`, `map-slot.tsx` |
| Texts | `src/i18n/onboarding-texts.ts`, three languages side by side; a test fails on unused ones |

## Rules

- The place is asked for only after a tap that needs it, and never again unprompted. It stays on the phone; TTC is asked about the stops around it, which the privacy policy says.
- A bus nobody can walk to in time is not "next". 380 and 316 are one row, and only the way that leads out of where you are.
- A row and the card behind it say one time: `plannedAndSeen` puts TTC's live list together with the line's timetable as Buses does (`mergeTransitArrivals`, then `oneRowPerBus`), and 380 and 316 go through `useFavoriteDepartures`. Timetables are asked for the first twelve rows and for what is looked for by number, three at a time, and are not kept. Until one is there the row shows what TTC sees.
- City lines say "late" or "early" within 15 minutes of TTC's timetable (`FAR_OFF_MINUTES`), beyond that only the live time.
- Without internet or with TTC silent the lists come from the network file and say what is missing; 380 and 316 have their times anyway.
- Five hints at most, each once, one at a time, a minute apart: way back, any stop can be tapped, the usual time, the widget (third day), following a bus (Android, when the next bus can be followed; the bell tells `use-followable.ts`). What the rider does by themselves is not told (`markTold`), and what stood for less than 2.5 seconds counts as not told. A hint never moves what is being read: the one on the next bus's card opens through `Unfold`, only while no bus is open and the sheet is not raised; the others stand over the map, and wait where large text leaves them no room under the trip's name.
- The sheet "Kojoring Time is now Gzaap" shows once to whoever opens the app with the Kojori trips.

## Buses nearby

For a ride somebody takes once: `StartScreen` → `requestNearby()` → `FinderHost start={{ nearby }}`.

- The tap itself asks for the place, once: `requestNearby` gives a second tap the same answer, and a browser gets one question. Nothing asks again until the rider taps the button or the crosshairs. With no permission or no answer (30 s) comes the search with its map; with only an area, the map. An answer that comes after the rider has turned to something else is dropped.
- A tap on a row opens the step `ride` instead of saving. The list stays built under it, unseen, out of reach and asking nothing (`LeftList` in `map-stage.tsx`), so Back finds it where it was left. For Android's keyboard only what is disabled is out of reach: whatever can be tapped there is a `Tappable`, which asks `useOnScreen`. Buses and the start screen under it are `display: none` on Android (`away` in `_layout.tsx`); there it keeps their size and scroll, unlike on the web. The keyboard lands on a stop that does nothing (`landing` in `finder.tsx`), so a second Enter opens no link and saves no trip. Only "Save trip" there writes a trip, the same way as on the first launch. The bell, the way back and the hints belong to trips and are not there.
- What is known of the place stays when the phone, asked again, cannot tell or knows only an area (`betterPlace`).
- The look (`glance` in `useFavoriteDepartures`) takes the timetable the list has asked for (`planQuery`), so opening it asks TTC for nothing twice. It is one per line with all its stops: from the boarding stop alone a bus on its way looks like one that has not left. It stays in memory for a quarter of an hour and is not kept on the phone. 380 and 316 use their own as always.
- "Not left yet" is said only when the timetable can place every bus of the line (`busesPlaced`). The list does not know it, as it does not ask where the buses are.
- What TTC has refused is not asked again within a minute for going in and out (`RESTS_AFTER_REFUSAL`, only here). Intervals and "Try again" go on. While it is asked again, "Time unknown" and the note above stay, or the end of a long list would move. It holds for queries that mount: hence `useQueries`, as `useQuery` with a new key asks regardless.
- Each time says where it comes from (`rideSource`): TTC live, an earlier TTC estimate, our forecast, the usual time, the timetable. A live bus shows also when the timetable did not come. TTC silent is "we could not find out", never "no buses".
- "All at this stop" on Buses opens the same `ride` alone (`openRide` → `FinderHost start={{ ride }}`): Back closes it, and Buses under it rests.
- `scripts/check-nearby.ts` goes through all of it in Chrome after `bun run web:build`, with TTC and the place made up. It needs `scripts/miniature/node_modules`.

## A trip that travels

On an iPhone Safari and the Home Screen icon do not share storage. While the steps for "Add to Home Screen" are open the page's address carries the trips after `#trip=` (`src/transit/trip-address.ts`), and the manifest link is taken away so that Safari keeps that address. What stands after `#` is never sent to a server. Where the rider gets off goes along (`.to*<stop>`), and where they board if none of the trip's own lines calls there (`.from*<stop>`). A trip that is there already takes both over and keeps the rest (`takenAgain` in `src/transit/companions.ts`); an address without an exit takes none away. The icon takes the trips once, if it has none. The code on a desktop (`take-along.web.tsx`, drawn by `src/utils/qr.ts`) holds the same address.

## The network file

`bun scripts/bake-ttc-catalog.ts` writes `assets/ttc-routes.json` and then `assets/ttc-network.json`: 282 lines, 426 ways, 2,759 stops, 343 KB (74 KB packed). It asks TTC about a thousand questions, three at a time, in two minutes. `bun bake:ttc` renews it when it is older than a week and keeps the old one when TTC does not answer.
