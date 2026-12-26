# Privacy Policy

Last updated: December 26, 2026

Gzaap (“the App”) shows departures, timetables and maps for TTC buses, metro and cable cars in Tbilisi. It is available as an Android and iPhone app and as a web app at gzaap.whekin.dev. This policy covers all of them.

## 1. Information we collect

The App has no accounts and does not collect personal information. Your saved trips, stops and settings are stored on your device. The only thing the App sends about its own use is the anonymous count described in section 6, which you can turn off.

## 2. Location data

If you allow location access, the App uses your location on your device only, to:

- show your position on the map
- suggest the nearest stop or saved trip

Your location is not sent to our servers, to TTC or to anyone else. To say when the buses around you come, the App asks TTC about the stops nearest to you (in the web app through our server, see section 4), so these requests can hint at the area you are in. Section 4 explains what the map pictures you look at can tell.

## 3. Local storage

The App stores timetables, route and stop data, and your preferences on your device (in the web app, in your browser’s storage) so it can work offline. This data does not identify you. Clearing the App’s data or your browser’s site data removes it.

## 4. Connections to our server

The TTC public API does not accept requests made directly from web browsers, so the web app requests timetables, stops and live arrivals through our server at gzaap.whekin.dev, which forwards them to TTC. These requests contain the routes and stops being looked up, not your trips or location. We do not use them to identify you. Like most websites, the server may briefly keep standard technical logs (such as IP address and requested address) for security and troubleshooting. The phone apps contact the TTC API directly. If TTC does not answer, they may ask our server at gzaap.whekin.dev for the latest timetable of routes 380 and 316. That request is the same for everyone and says nothing about you or your trips; the same standard technical logs may apply.

Gzaap’s illustrated map is drawn by us. The whole city is inside the App; close-up pictures are downloaded from our server at gzaap.whekin.dev when you look at that part of the map, and then kept on your device for a while. These requests name the squares of the map being shown and nothing else: no position, trip or identifier. The map usually opens around your stop, and around you after you tap the location button, so they can hint at the area you are looking at. The same standard technical logs may apply; we do not use them to identify or follow you.

On Android you can follow one bus in a notification. Until it has gone or you stop following it, the App asks the TTC API about that bus, also while the App is closed and the screen is off. These requests name the stop and the route, nothing about you, and go straight to TTC and not to our server. The bus you follow is remembered only on your device, and forgotten when it is over.

## 5. Third-party services

- **TTC public API**: bus schedules, stop data and live vehicle positions.
- **OpenFreeMap**: street map tiles (OpenStreetMap data), which the App draws itself with MapLibre. These requests also name the squares of the map being shown, and can hint at the area in the same way.
- **GitHub**: hosts the Android app downloads and the issue tracker linked from this site.

These services may process network and device data under their own policies.

## 6. Anonymous usage count

To know roughly how many people use Gzaap, the App tells our server at gzaap-api.whekin.dev, at most once a day, that it was used, together with the platform (Android, iPhone or web) and the App version. The first report after a new install also says, once, that it is a new install. Nothing else is sent: no identifier, location, trips or settings. The server adds one to a daily, weekly and monthly total, and to a one-time new-install total, and keeps only those totals. It does not store your IP address or anything else about the request; the address is used only in memory, to stop one device from inflating the totals. The App remembers on your device when it last reported. You can turn this off in Settings → About → Privacy.

## 7. Analytics and advertising

Apart from the anonymous count in section 6, the App and this website do not use analytics, advertising, tracking or crash-reporting tools, and do not set cookies.

## 8. Children’s privacy

The App is not intended to collect personal data from children.

## 9. Changes

We may update this policy from time to time. The latest version is always on this page.

## 10. Contact

Questions: https://github.com/whekin/kojori-bus-time-app/issues
