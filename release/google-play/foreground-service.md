# Foreground service declaration

Play Console → App content → Foreground service permissions. The app has one foreground service, of the type **special use** (`FOREGROUND_SERVICE_SPECIAL_USE`), in `modules/bus-follow`.

## What to enter

**Description of the use**

> The user taps one bus departure and follows it. An ongoing notification then counts down to that bus and says whether it is seen live or expected by the timetable, so the user can read it on the lock screen without opening the app. The service asks the public transport operator's API about this one bus while the user waits, keeps the minutes right, and stops by itself about two minutes after the bus has gone, five minutes after an unseen bus was due, or as soon as the user taps "Stop following" or dismisses the notification. Only one bus can be followed at a time.

**What happens if the task is put off or interrupted**

> The notification would show wrong minutes, and the user would miss the bus.

**Why no other type fits**

> - `dataSync`: this is no transfer of data. It is a countdown the user watches, with a small request now and then. That type also may not go on after a restart of the phone and ends after six hours a day, while a bus of the same evening can be followed from the morning.
> - `shortService`: ends after three minutes. A bus is usually followed for 10 to 60.
> - `location`: the user's location is not used.

The same is said in the manifest, in `android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE`.

## Video

Google asks for a link to a video for every declared type. Show: Buses → the bell on the next bus → allow notifications → lock the screen → the notification counting down → "Stop following" → the notification is gone.

Check the wording against the form as it is on the day: Google changes its questions.
