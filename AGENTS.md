# AGENTS.md

## Project Overview

**Gzaap** (formerly Kojoring Time) — favorite-route TTC transit app; Kojori–Tbilisi (380/316) is ready on its first screen. Built with Expo Router + React Native, targeting Android primarily. Shows real-time departures, full timetables, live vehicle map, and native home screen widgets.

## Commands

```bash
bun start / bun android / bun ios / bun web   # dev server / run on a platform
bun test               # unit tests (bun:test; *.test.ts next to sources)
bun run typecheck      # tsc --noEmit
bun lint               # ESLint via expo lint
bun run i18n:check     # translation parity
bun bake:ttc           # re-fetch static TTC data into assets/ttc-baked.ts
bun bake:check         # fail if the baked timetable is about to run out of service days
bun release            # full release pipeline — see docs/agents/releasing.md
```

Verification: `bun test`, `bun run typecheck`, `bun lint`, `bun run i18n:check`; also verify changed native UI/widgets on a device or emulator. Add tests alongside pure logic; UI has no test harness.

## Key Conventions

- **Package manager**: Bun (never npm/yarn; `bun add <pkg>`)
- **Path aliases**: `@/*` → `src/*`, `@/assets/*` → `assets/*`
- **Theming**: All colors/fonts/spacing from `src/constants/theme.ts` via `useTheme()` hook
- **React Compiler** is enabled — avoid manual `useMemo`/`useCallback` unless profiling shows a specific need
- **Platform variants**: `.web.tsx` suffix for web-specific components

## Architecture at a Glance

```
src/
  app/           # Expo Router file-based routes (index = Buses: map + departures sheet, timetable, settings)
  components/    # Reusable UI (AppTabs, stop pickers, banners, settings controls)
  constants/     # Theme, route configs
  hooks/         # useTheme, useSettings, useAppColors, TTC data hooks
  i18n/          # translations
  services/      # TTC API client, legacy offline data, diagnostics
  transit/       # Route catalog, favorites/groups, generic queries, calendars, maps, widget snapshots
assets/          # Images, icons, fonts, legal docs, baked TTC data
modules/         # Native Expo modules
scripts/         # Release, icon gen, data baking
```

Shell, theme, widgets: [docs/agents/architecture.md](docs/agents/architecture.md).

Gzaap 2.0 redesign: [docs/gzaap-2-plan.md](docs/gzaap-2-plan.md). Illustrated map: [docs/agents/scene.md](docs/agents/scene.md). First launch, hints: [docs/onboarding.md](docs/onboarding.md).

## TTC API

- Base: `https://transit.ttc.com.ge/pis-gateway/api`; `x-api-key` header (value in `src/services/ttc-endpoint.ts`)
- Routes, stops, endpoints, response fields: [docs/TTC_API.md](docs/TTC_API.md)
- Static data baked into `assets/ttc-baked.ts` — regenerate with `bun scripts/bake-ttc.ts`
- Refusals (403, 429, 520): cause unproven, [ttc-limits](docs/ttc-limits.md)

## Android Widget

Native module at `modules/kojori-widget/`. Three sizes (2x2, 2x3, 3x3). Schedule-only (no API calls from widget). Data synced from JS via `KojoriWidget.syncWidgetState()`.

Following a bus: `modules/bus-follow/`, a service that asks TTC by itself ([details](docs/agents/architecture.md)).

## Releasing and CHANGELOG

Android and web only; the iPhone app is not released for now ([docs/ios-build.md](docs/ios-build.md)). `bun release` — date-based versioning `YYYY.M.D`. Details (bake freshness, runtime guard, versioning): [docs/agents/releasing.md](docs/agents/releasing.md).

Keep `CHANGELOG.md` current during normal development: before creating a commit, add user-facing notes under the literal top `## [UNRELEASED]` heading (the release script renames it to `## vX.Y.Z`), grouped under `### New`, `### Improved`, `### Fixed`, `### Infra`.

## Common Pitfalls

- TTC API omits the actual first Tbilisi stop (Elene Akhvlediani `1:2994`) — app adds it as fallback
- Starting stop schedule times are reliable; middle/end stops arrive ~5–10 min early
- Widget must stay offline-only (no network calls)
- Android 12+ requires `set()` not `setExact()` for widget alarms (no SCHEDULE_EXACT_ALARM permission)
