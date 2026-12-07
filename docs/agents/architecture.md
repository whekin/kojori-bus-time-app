# Architecture details

Linked from AGENTS.md. Read when changing app shell, theming, or the Android widget.

Expo Router (file-based) app targeting Android primarily. Entry point is `expo-router/entry`. All source lives in `src/`, assets in `assets/`.

**Routing** (`src/app/`): File-based. `_layout.tsx` wraps everything in `ThemeProvider` + animated splash, then renders `AppTabs`.

**Theming** (`src/constants/theme.ts`): Single source of truth. `Colors` (light/dark), `Fonts` (platform-specific), `Spacing` (numeric scale 2–64), `BottomTabInset`, `MaxContentWidth`. Access via `useTheme()` / `useAppColors()`; `useTheme()` resolves the theme mode from settings and the system scheme.

**Components** (`src/components/`): Shared UI pulls colors, spacing, and typography from the theme constants/hooks. Platform-specific variants use `.web.tsx` suffix (e.g. `app-tabs.web.tsx`, `animated-icon.web.tsx`).

## Android Widget

Native Expo module at `modules/kojori-widget/`. Three size variants (2x2, 2x3, 3x3) sharing the same provider logic via subclassing (`KojoriBusWidgetProvider` → `KojoriBusWidget2x2`, `KojoriBusWidget3x3`). All registered in `AndroidManifest.xml` with separate widget info XMLs. `refreshAll()` iterates all provider classes. Widget data synced from JS via `KojoriWidget.syncWidgetState()`. Users can pin widgets from Settings.
