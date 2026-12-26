# iPhone build

**Not released for now** (since 2026-12-26): there is no App Store access, so releases carry
only the Android APK, and iPhone users get the web app through Safari. The native code, the
widget and the GitHub workflow stay in the repository and are started by hand. The last builds
passed; the last interface checks failed (once the simulator froze, the next failure was
not looked into). To bring it back into `bun release`, see the commit that added this file.

## Build and check

The iOS workflow builds unsigned arm64 Release apps for device and simulator,
checks lint, TypeScript, Bun tests and the native offline schedule, then runs the
Maestro interface flow. Only after both jobs succeed does it upload
`gzaap-vYYYY.M.D-sidestore.ipa` and `.ipa.sha256` to that existing release.
The IPA includes its JavaScript bundle and WidgetKit extension. A guard rejects
publication if a re-release moved the tag while the build was running. No Apple
signing certificates, Apple Account credentials, Expo login, or added repository
secrets are needed by iOS CI; release uploads use the job's GitHub token.

For a failed iOS run, use **Re-run failed jobs** in GitHub Actions. To rebuild and
attach an IPA independently of Android, dispatch on the matching existing tag:

```bash
gh workflow run ios-sidestore.yml --ref v2026.10.27 -f release_tag=v2026.10.27
gh run list --workflow ios-sidestore.yml --event workflow_dispatch
```

A nonempty `release_tag` must match both the selected Git tag and stamped app
version. The release must already exist. Leaving the input empty creates preview
artifacts without uploading anything to Releases. Those temporary artifacts expire
after seven days; release assets remain attached to the release.

CI uploads `sidestore-ipa`, `ios-simulator` (an arm64 `.app` ZIP for Apple Silicon),
`ios-ui-checks` (screenshots and results), and build logs. Extract the simulator ZIP
and install with `xcrun simctl install booted <path-to-app>`. The workflow uses
Xcode 27.1 and generates the ignored native project from Expo config. A real-device
installation check is still useful before announcing a release.

## Install the native app on iPhone

Requires **iOS 16.4+**. The IPA is unsigned; opening it directly in Files does not
install it. SideStore signs and installs it with your Apple Account. A paid Apple
Developer membership is not required.

1. Set up SideStore using its [official guide](https://docs.sidestore.io/docs/installation/install), starting with the linked prerequisites. Complete the first SideStore refresh before importing apps.
2. On your iPhone, open [Gzaap releases](https://github.com/whekin/kojori-bus-time-app/releases/latest). Under **Assets**, download `gzaap-vYYYY.M.D-sidestore.ipa` to Files. If only the APK is listed, the [iOS build](https://github.com/whekin/kojori-bus-time-app/actions/workflows/ios-sidestore.yml) may still be running; failed checks prevent IPA publication.
3. Connect the VPN required by your SideStore setup. In SideStore, open **My Apps**, tap **+**, and choose the downloaded IPA. **Keep app extensions** when asked, so the Home Screen widget is installed.
4. If iOS requests developer trust, follow the prompt under **Settings → General → VPN & Device Management**. If launch requires Developer Mode, enable it under **Settings → Privacy & Security → Developer Mode**, restart, and confirm on the phone.
5. Open Gzaap once. On iOS 17+, add it from the Home Screen widget gallery; long-press the widget and choose **Edit Widget** to select its stop and routes.

With a free Apple Account, refresh Gzaap and SideStore before their
seven-day signing period expires. Check the expiry counters in SideStore rather
than relying solely on background refresh. See the [SideStore FAQ](https://docs.sidestore.io/docs/faq)
for signing limits and troubleshooting. A widget extension uses an additional App ID.

To update, download the newer IPA and import it into SideStore over the existing
app using the same Apple Account. Keep the installed app to preserve its settings.
These IPAs use embedded JavaScript with Expo OTA updates disabled, so app changes
and new offline timetable data require a newer IPA. Refreshing a signature only
renews installation validity; it does not download a new app version.

The widget uses its bundled offline timetable, Tbilisi time, and the device
language (English, Georgian, or Russian). Its stop/route settings are independent
of the app's Android widget preferences. Available sizes are small, medium,
large, and full-page portrait on iOS 27+. iOS does not offer a tall half-width
Home Screen widget size. Liquid Glass navigation uses the system appearance on
iOS 26+; older supported versions use the standard tab bar.

Each release includes an adjacent `.ipa.sha256` file. On a Mac, download both
files into the same folder and verify the IPA with:

```bash
shasum -a 256 -c gzaap-vYYYY.M.D-sidestore.ipa.sha256
```
