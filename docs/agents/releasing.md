# Releasing

Linked from AGENTS.md. Read before running or changing `bun release`, the bake scripts, or `runtimeVersion`.

Full pipeline: `bun release` (or `bun release 2026.5.1` for explicit version).

Steps: experiment-flag guard → preflight → changelog check → bake TTC data + freshness check → stamp version → prebuild → build APK (fresh JS bundle) → commit → tag → push → GitHub release with APK → EAS update. The iPhone app is not part of it for now: [../ios-build.md](../ios-build.md).

**Experiment flags**: `scripts/release-experiment-flags.ts` stops `bun release`, `update:production` and the production `release:android:build*` scripts when any `EXPO_PUBLIC_GZAAP_*` experiment switch (observations, arrivals, typical, ETA preview, demos) is on in the environment or an Expo `.env` file. The privacy policy and Play Data Safety answers assume they are off. `GZAAP_ALLOW_EXPERIMENTS=1` overrides for a deliberate experiment build; never ship that to the store. Gradle does not track `EXPO_PUBLIC_*` as bundle inputs, so the release deletes `android/app/build/generated/assets/react/release` before `assembleRelease` (the observations preview build leaves a flagged bundle there).

**Store builds (EAS AAB/APK)**: `release:android:build*` (production profiles) first run `release:android:store-checks`: flag guard, `bake:ttc`, then `bake:check --min-days=5`. A fresh bake covers today plus about 6 days, so a higher minimum always warns. The re-baked `assets/ttc-baked.ts` is left uncommitted; commit it with the build.

**Baked data freshness**: TTC lists `serviceDates` for only ~a week, and past them the app repeats the timetable by weekday (`periodForDate` in `src/transit/model.ts`). `bun bake:check` passes when `assets/ttc-baked.ts` covers today plus at least 3 more days. With fewer it warns and still passes while the bake covers every weekday and is at most 30 days old, and fails after that. `bun release` and the store checks bake with `--keep-if-unavailable`: when TTC does not answer, the old file stays and the check decides. An answer that makes no sense always stops the bake. The warning asks to look at public holidays by hand, since repeating by weekday knows nothing of them.

**Lines and stops of the whole city**: the same bake renews `assets/ttc-network.json` and `assets/ttc-routes.json` when they are older than a week (about two more minutes). `bun release` commits them; after a store build commit them with `assets/ttc-baked.ts`. What they are for: [../onboarding.md](../onboarding.md).

**New timetable without a release**: `bun bake:ttc`, commit, push to `main`. The deploy updates the web app and publishes `https://gzaap.whekin.dev/app/timetable.json` (written by `scripts/build-pwa.ts`). Phone apps ask for that file only when TTC gives them no timetable (`src/services/site-timetable.ts`), and take it when it is newer than their own. It holds 380 and 316 only.

**Runtime guard**: `scripts/check-runtime-version.js` fails the release when native/runtime files (`app.json` native keys, `bun.lock`, `modules/`, `android/`, `ios/`, `plugins/`, icon and splash assets) changed since the last `v*` tag without `expo.runtimeVersion` moving. Bump `runtimeVersion` when the JS bundle actually needs a new binary — that also stops the EAS OTA reaching installs on the old runtime. When the native drift genuinely does not need a new runtime (no native module added or removed, JS still runs against the shipped binary), narrow the comparison with `bun release --runtime-base=<ref>` or drop the check with `bun release --skip-runtime-check`.

**Website pictures**: when a release changes how the app looks, retake them from a web export with `bun scripts/site-pictures.ts <export>` (all languages and themes, about a minute) and look at the page with `bun scripts/build-site.ts`. `bun scripts/site-og.ts` makes the share picture. The site deploys with `main`.

**Versioning**: Date-based `YYYY.M.D` (e.g. `2026.4.15`). Build number is `YYYYMMDD00` — last two digits for same-day re-releases. In dev, `app.config.ts` auto-computes version from today's date. Production builds use stamped values from `app.json`.

**CHANGELOG.md**: Write notes under the literal `## [UNRELEASED]` heading while developing — the release script matches that exact string and renames it to `## vX.Y.Z` when it stamps the version. A pre-existing `## vX.Y.Z` section matching the release version also works. The release script extracts whichever it finds for the GitHub release notes.
