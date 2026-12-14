# Architecture details

Linked from AGENTS.md. Read when changing app shell, theming, or the Android widget.

Expo Router (file-based) app targeting Android primarily. Entry point is `expo-router/entry`. All source lives in `src/`, assets in `assets/`.

**Routing** (`src/app/`): File-based. `_layout.tsx` wraps everything in `ThemeProvider` + animated splash, then renders `AppTabs`.

**Theming** (`src/constants/theme.ts`): Single source of truth. `Colors` (light/dark), `Fonts` (platform-specific), `Spacing` (numeric scale 2–64), `BottomTabInset`, `MaxContentWidth`. Access via `useTheme()` / `useAppColors()`; `useTheme()` resolves the theme mode from settings and the system scheme. The app's colours are `HILLSIDE`; with `colorSource: 'device'` (Android 12+), `deviceChrome()` in `src/constants/device-chrome.ts` swaps in backgrounds, cards, borders, text and `primary` from the wallpaper, read by `modules/device-colors`. Route, live, warning and error colours never change.

**Components** (`src/components/`): Shared UI pulls colors, spacing, and typography from the theme constants/hooks. Platform-specific variants use `.web.tsx` suffix (e.g. `app-tabs.web.tsx`, `splash-overlay.web.tsx`).

**Buses** (`src/app/index.tsx`): one screen for the map and the departures. On a phone `trip-over-map.tsx` lays a sheet (`@gorhom/bottom-sheet`) over `trip-map-pane.tsx`; on a wide screen `map-beside.tsx` puts the same map beside the tabs and the panel shows only the buses. What moves with the sheet reads its edge (`MapCover.edge`, a shared value) and never React state. The top of the sheet goes to it as `handleComponent` through a context, so it can be pulled even with the list scrolled and is not rebuilt on every render. The stop being looked at lives in `use-stop-in-hand.ts`; its buses come from `use-stop-board.ts`. Sideways swipes on the sheet change the tab, on the map they move the map. `/explore` only redirects here. The sheet's usual height comes from measured parts (header, card up to the time) so the next time always stands above the tabs; under 700 dp, or with another stop in hand, notices go below the card (`timeFirst`). Back: `use-back-step.ts` (stop looked at, then raised sheet, then start screen); on the web `use-history-step.web.ts` puts the start screen and the trip editor into the browser's history.

**Where the rider is** (`src/services/rider-place.ts`): the only place that asks the phone; `use-location.ts` keeps it for a screen. The start screen only hints (`src/transit/start-hints.ts`): it turns a card and puts the near one first within 2.5 s of opening and until the first touch, never asks for the permission, and a turn by hand wins for an hour, also after a restart. How old and how vague the place is counts against a hint.

**Web shell** (`app-tabs.web.tsx`): the tabs stand inside expo-router's `<Navigator>`. Without it every tab switch builds the whole app anew.

**Map header** (`src/components/trip-header.tsx`): stands over the map. The trip's name is the button that opens the list of trips and gets all the width; the only button beside it turns the trip around. Trip names can be 40 characters, or two headsigns joined by "/", so nothing else belongs in that row except `TtcStatusButton`, which shows only when something is wrong with TTC's data. Map tools go to the bottom right. Buttons over a map are `RoundButton`.

**Departures** (`departure-board.tsx`, data in `use-departure-board.ts`): `rider-departure.ts` turns an estimate into what the rider reads (clock, minutes left, drift, status) and is tested; `use-countdown.ts` words it; `next-bus-card.tsx`, `approach-road.tsx`, `departure-rows.tsx` and `time-sources.tsx` draw it. "No more buses" and "last bus" need every route's timetable (`complete`); with some missing the board says which state it is in (`missing`, `unknown`) and offers `RetryButton`. Never turn missing data into an empty day. Large type is the answer: minutes when the bus is seen, the clock when it is only planned. The road needs a vehicle TTC places before the boarding stop, so it never appears for a planned time or at a first stop. `EXPO_PUBLIC_GZAAP_DEPARTURES_DEMO=true bun start` opens a gallery with every state of the card (development only); check it in Russian and Georgian at 360 dp after changing text or sizes.

**Line height**: text that can be Georgian (names of stops and trips, every translated heading) needs a line of at least 1.3 × the font size. Android cuts off whatever sticks out of the line, and Georgian letters have long tails.

**Logo** (`scripts/icons/art.ts`): the bus coming down from Azeula, as plain shapes in day, night and tinted colours. `bun run icons` makes everything from it: `assets/brand/` (SVG, Android vectors, `Gzaap.icon` for iPhone), the few PNGs that stores, Android 7, the iPhone splash and old browsers need, the website's icon and `brand-mark-art.ts` for `<BrandMark>`. Change the drawing only there and commit the results. Android themed icons (Material You) use the one-colour layer: `ink` is a shape's strength, a shape without `ink` is a hole. `plugins/with-android-vector-icon.js` puts the vector layers in, as Expo takes only PNG. The tower, the rock and the cross follow the real Azeula.

## Android Widget

Native Expo module at `modules/kojori-widget/`. Three size variants (2x2, 2x3, 3x3) sharing the same provider logic via subclassing (`KojoriBusWidgetProvider` → `KojoriBusWidget2x2`, `KojoriBusWidget3x3`). All registered in `AndroidManifest.xml` with separate widget info XMLs. `refreshAll()` iterates all provider classes. Widget data synced from JS via `KojoriWidget.syncWidgetState()`. Users can pin widgets from Settings.
