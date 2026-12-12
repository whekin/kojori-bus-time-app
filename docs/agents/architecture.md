# Architecture details

Linked from AGENTS.md. Read when changing app shell, theming, or the Android widget.

Expo Router (file-based) app targeting Android primarily. Entry point is `expo-router/entry`. All source lives in `src/`, assets in `assets/`.

**Routing** (`src/app/`): File-based. `_layout.tsx` wraps everything in `ThemeProvider` + animated splash, then renders `AppTabs`.

**Theming** (`src/constants/theme.ts`): Single source of truth. `Colors` (light/dark), `Fonts` (platform-specific), `Spacing` (numeric scale 2–64), `BottomTabInset`, `MaxContentWidth`. Access via `useTheme()` / `useAppColors()`; `useTheme()` resolves the theme mode from settings and the system scheme.

**Components** (`src/components/`): Shared UI pulls colors, spacing, and typography from the theme constants/hooks. Platform-specific variants use `.web.tsx` suffix (e.g. `app-tabs.web.tsx`, `animated-icon.web.tsx`).

**Map header** (`src/components/trip-header.tsx`): the same on Departures and Map. The trip's name is the button that opens the list of trips and gets all the width; the only button beside it turns the trip around. Trip names can be 40 characters, or two headsigns joined by "/", so nothing else belongs in that row except `TtcStatusButton`, which shows only when something is wrong with TTC's data. Map tools go to the bottom right. Buttons over a map are `RoundButton`.

**Line height**: text that can be Georgian (names of stops and trips, every translated heading) needs a line of at least 1.3 × the font size. Android cuts off whatever sticks out of the line, and Georgian letters have long tails.

## Android Widget

Native Expo module at `modules/kojori-widget/`. Three size variants (2x2, 2x3, 3x3) sharing the same provider logic via subclassing (`KojoriBusWidgetProvider` → `KojoriBusWidget2x2`, `KojoriBusWidget3x3`). All registered in `AndroidManifest.xml` with separate widget info XMLs. `refreshAll()` iterates all provider classes. Widget data synced from JS via `KojoriWidget.syncWidgetState()`. Users can pin widgets from Settings.
