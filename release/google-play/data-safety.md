# Data Safety form notes

Use these answers in the Google Play Console Data Safety form.

## Data collected

**App activity → App interactions**, for **Analytics** only:

- At most once a day the app reports that it was used, with the platform and app version, so the developer can see total daily, weekly and monthly use. The first report after a new install also marks it as a new install, once, for a new-install total.
- Collected: yes. Shared with third parties: no. Linked to the user: no (no identifier is sent; the server keeps only totals and does not store the IP address).
- Optional: yes, users can turn it off in Settings → About → Privacy.
- Encrypted in transit: yes (HTTPS).

**App info and performance → Diagnostics**, for **Analytics** only:

- At most once a day the app reports, for finished days, how often it asked the TTC API and how often TTC refused: numbers in wide ranges, the date, part of the day, platform and app version. No identifier, location, stop, line or trip.
- Collected: yes. Shared with third parties: no. Linked to the user: no (the server adds to totals and does not keep the report or the IP address).
- Optional: yes, the same switch in Settings → About → Privacy.
- Encrypted in transit: yes (HTTPS).

Nothing else leaves the device for the developer. The app:
- does not require sign-in
- does not send crash reports or advertising IDs
- does not upload user location, contacts, photos, or files

## Device permissions used

- **Location**: optional, used only on-device for map display and direction detection
- **Notifications** (`POST_NOTIFICATIONS`): optional, asked for only when the user follows a bus for the first time. `POST_PROMOTED_NOTIFICATIONS` lets Android 16+ show it as a Live Update
- **Foreground service, special use** (`FOREGROUND_SERVICE_SPECIAL_USE`): keeps the notification of the followed bus true, see `foreground-service.md`
- **Run at startup** (`RECEIVE_BOOT_COMPLETED`): goes on following a bus after the phone was restarted, and does nothing otherwise
- **Wake lock**: in the last 15 minutes before the followed bus, so that the minutes on the screen are right

Following a bus sends nothing about the user: the phone asks the TTC API about one stop and one route. How many such requests it made is part of the Diagnostics counts above.

## Data sharing

- Shared with third parties for advertising: **No**
- Shared with third parties for analytics: **No**
- Shared with third parties for account creation: **No**

## Security

- Network requests use HTTPS
- TTC API requests do not include personal identifiers
- No personal data is stored on the developer’s servers; only anonymous totals of use and of requests to TTC

## Reviewer note

If Google asks about location usage, explain that location is optional and used only for on-device features. The core bus timetable functionality works without granting location access.
