# Gzaap Google Play production package

This folder collects the files needed to prepare, build, and submit the Android production release for Google Play.

## Included files

- `store-listing.md` — title, short description, long description, and store copy
- `data-safety.md` — Play Console Data Safety answers
- `foreground-service.md` — the declaration of the foreground service that follows a bus
- `content-rating.md` — questionnaire notes for the age rating form
- `app-access.md` — reviewer access notes
- `privacy-policy.md` — publishable privacy policy text
- `terms-of-service.md` — publishable terms text
- `release-checklist.md` — production submission checklist
- `setup.md` — end-to-end Play Console setup steps

## Build flow

1. Run `bun run release:android:doctor`.
2. Build the production AAB with `bun run release:android:build`.
3. Submit with `bun run release:android:submit`.

## Notes

- The app is intended for the `production` EAS build profile.
- Location is optional and only used for on-device map/direction features.
- No ads, tracking or user accounts. The only analytics are optional anonymous counts: of use (daily/weekly/monthly and new-install totals) and of requests to TTC and its refusals; see `data-safety.md`.
- Store builds must ship with every `EXPO_PUBLIC_GZAAP_*` experiment flag off; the production `release:android:build*` scripts check this and re-bake the timetable first.
