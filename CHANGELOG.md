# Changelog

## [UNRELEASED]
### New
- Try Gzaap right on the website: the phone at the top of the page runs the app with sample buses. Pick a stop, turn the trip around, choose your exit, open the timetable or change the theme. It is marked as a demo and doesn’t touch your own trips and settings.

### Improved
- Buses shows what comes soon: the next bus and the ones within two hours, five at most. Each tells in large type how long you have left, and its clock comes second. Once six buses are left today, all of them are there and the last one says so.
- The next bus says when to be at the stop, next to TTC’s time. A green dot and a short line tell whether somebody sees the bus now or its time comes from past trips or the timetable. Once it can come at any moment, the card says until when to wait.
- At first sight you see the next bus and the ones after it. The line about a bus that may have passed is short and stands below.
- **Where to?** is a small button under the name of the stop.
- **Buses nearby** shows the buses of a line the same way as Buses.
- A button under the list opens the Timetable and tells how many more buses come today and when the last one leaves, or when the first one comes tomorrow.
- The Timetable shows when 380 and 316 really come. The large time is when to be at the stop, the same as on Buses. TTC’s time stands below it in small type, to compare with the sign at the stop. Where only TTC’s time is known, “TTC” stands there. The next bus lies on a soft colour. Here and on Buses the numbers of the buses after it are no longer on bright tags, so that the times stand out.
- Tap a minute in the Timetable to see when that bus usually comes, next to TTC’s time, and how many trips that is based on. It now works for every 380 and 316 still to come whose usual time is known, on other days too. A bus opened on Buses shows the same.

### Fixed
- The Timetable no longer runs under the phone’s clock when you scroll it.
- **Find it on the map** is always there when you add a trip. It used to be missing when the app knew where you are.
- Where buses run all night, the list goes on past 04:00. The bus before it is no longer called the last one.
- On lines that run often the day no longer ends too early on Buses: the 310 seemed to have its last bus at 15:12, not at 23:39.

## v2026.12.31
### New
- Route 316 runs later on New Year’s Eve. The last extra bus leaves Baratashvili for Kojori at 02:30 on 1 January. The last one towards Tbilisi passes Kojori Center at 03:28.
- Open **Buses nearby** above your trips to see what’s coming, which way it goes and how far you’ll walk. You can also search or use the map. Tap **Save trip** to keep a ride.
- Tap **Where to?** and choose your exit by name, stop number or on the map. **My trip** shows direct buses to that stop. **All at this stop** shows the other routes from the same platform.
- The Tbilisi–Kojori trip automatically finds buses to the last stop shared by 380 and 316. From Shindisi Center towards Tbilisi you’ll see 316, 324, 374, 380 and 382. Choose a specific exit to override this.
- In the web app, tap the bell for one reminder before your bus arrives. The default is 10 minutes. Change it in Settings. On iPhone, first add Gzaap to the Home Screen and open it there.

### Improved
- Search finds Tsavkisi in Russian with either “Тсавкиси” or “Цавкиси”.

### Fixed
- A timetable refresh after midnight keeps overnight departures. The special 31 December timetable won’t repeat on later Thursdays when the app is offline.

## v2026.12.29
### New
- When a bus has already left your stop before its time, the app says so: "Bus 316 due 16:08 already passed" stands above the next bus on Buses and on the start screen, with when it passed ("Around 15:57–15:59, 10 min early"). It is there for someone who opens the app just after the bus has gone, too. A bus that left when it usually does, only before TTC's timetable, is told more quietly, and only on Buses ("6 min before the timetable"). The note goes away at the timetable's time, or five minutes later when the bus came earlier than the app had said. The phone works it out from where TTC shows the buses, on every route whose buses run far enough apart to tell them from each other; when in doubt it says nothing.
- Follow a bus from the lock screen (Android). Tap the bell on the next bus, or tap a bus under "Later" or a minute in the Timetable and then its bell. A silent notification then counts down to it with the app closed: the minutes left, whether TTC sees the bus or the time is only the usual one, and our little bus driving along its road to your stop. While the bus still waits at its first stop, it stands there with its doors open. The phone rings gently once, when it is time to go, and the notification goes away by itself after the bus has gone. On Android 16 and newer it is a Live Update and also shows in the status bar.
- The first launch helps you find your bus. Instead of starting with trips to Kojori, the app asks where you are going: tap "Show buses near me" for the next buses around you with the walk to each stop, type a number, a stop or a place ("326", "Rustaveli", "airport"), or look around the map and tap any stop. Kojori ⇄ Tbilisi is ready on the first screen, one tap each way. It works without internet, too: every line and stop of TTC is now inside the app.
- "Add a trip" uses the same search, by number, stop or place.
- After a trip is saved the app says so with Undo, offers the way back (the dashed button with two arrows), and shows other lines that go there from your stop ("+ 316").
- A few hints, each shown once and never two at a time: the way back, that any stop on the map can be tapped, what the usual time of 380 and 316 is, following a bus from the lock screen, and the widget after a few days.
- If you have the Kojori trips, a page tells you once that Kojoring Time is now Gzaap and that your trips are where they were.
- On an iPhone your trips come along when you put the web app on the Home Screen. On a computer a code opens the web app on your phone with the trip you are looking at.
- The phone apps count how often they ask TTC and how often TTC refuses, to learn what makes it refuse. Once a day they send the counts of finished days, as wide ranges, with the platform and app version and without any id, location, stop or trip. It is part of the anonymous count in Settings → About → Privacy: switched off, nothing is counted or sent.

### Improved
- Where 380 and 316 share a road, the map alternates their colours. The stripes follow the width of the road from the city into the hills. Short stretches and streets shared by three or more routes show the route colours too.
- As you zoom out, houses and streets gradually fade so routes, stops and buses stand out. On the web, landmarks keep their colours even while you look for a stop before choosing a route.
- How long until the next bus is easier to see. In the line of the lowered sheet it comes first, before the clock. On the card a bus that TTC sees is counted down in larger figures with its clock quieter beside them; for a bus that is only planned the clock stays large and the minutes beside it are larger and bolder.
- City buses say "late" or "early" only when they are within 15 minutes of TTC's timetable. Many lines run far off it all day, so beyond that you see just the live time. 380 and 316 are as before.
- One city bus no longer takes two rows. TTC often counts a bus as another trip than the one it comes for, so "326 at 19:24" from the timetable, or "not confirmed", stood beside the live 326 at 19:28. Now only the live one is there. A bus you follow always stays, and the Timetable still has every minute.
- When the times of a new trip have not come yet, the card says why (no internet, or TTC does not answer) and that they will come by themselves.
- Metro stations are called what people call them: "Rustaveli Metro".
- A widget without any trip says what to do instead of staying empty, and a tap anywhere on it opens the app, which asks for your bus.
- The privacy policy says that the app asks TTC about the stops around you. Your location itself is sent nowhere.
- A bus under "Later" and a minute in the Timetable open to a small card like the next bus's: with the same bell, and with where its time comes from. One card is open at a time, it opens and closes smoothly, and what you tapped stays under your finger. Going to another minute of the same hour only changes what the card says. In the Timetable a bus also opens on the website when there is more to tell than its minute, such as its live or its usual time.
- The bell answers with a short swing when you switch it on. The comparison of times on the next bus's card and the strip with the followed bus open and close smoothly as well. With less motion set on the phone everything changes at once.
- The website shows the app as it is now: the three screens, day and evening, in each language, one screen in all six themes, and the hills with the Azeula fortress. Its departure board looks like the app's next-bus card.

### Fixed
- Georgian letters have more room below the line in the next bus card and the bar at the bottom of the map on Android.
- The 380 comes when the app says so again. Since 18 December it no longer drives the loop through Baratashvili and Mazniashvili streets in Kojori, but TTC still counts the loop in, so at Kojori Center and every stop after it the live time was some eight minutes too long until the bus had passed the turn, and then it jumped. Now the loop is taken out from the start, also in the notification of a bus you follow, and the usual times after it come from the days since the change.
- At the stops of that loop the app no longer promises a 380. Buses, the start screen, the Timetable and the widget say "The 380 does not come to this stop at present"; Buses and the Timetable also name the nearest stop where it does come. The first launch, "near you" and the lists of stops do not send anybody there either. TTC's timetable itself is shown as TTC has it.
- If the 380 drives the loop again, the app notices it from where the buses are and goes back to TTC's times and stops by itself.
- At the stops before the loop the app no longer says that a bus went early when it did not, and on the map a bus is as many stops away as it really has left.
- A bus that should have left its first stop and still stands there is told as late: "late leaving", with the time after which it can be at your stop. The app used to count down to it as if it were driving, while the notification of the same bus already said that it is late.
- When TTC loses a bus for a minute, the app keeps its last live time as long as the bus is still seen driving up, and says how old that time is, as the notification does. It used to jump to the usual time and back.
- "Compare with the timetable" says where TTC's live time is told without the part of the route the 380 does not drive at present.
- The website's departure board tells the same times as the app: when buses usually come, and without the loop in Kojori where TTC still counts it in.
- When TTC mixes up two buses, a departure still ahead no longer takes the time of the bus after it while its own is already on the road.
- 380 and 316 show TTC's live time much more often. The app used to throw a live time away when it was more than 10 minutes ahead of the timetable, and at Kojori Center more than 2, yet these buses often do run that far ahead of it. Now a live time is measured by when that bus usually comes.
- A departure no longer disappears from the list while its own bus is still coming right behind another one.
- The Timetable calls the stops of city lines what Buses calls them, in your language: Rustaveli Metro and not M/S "Rustaveli".
- Tapping a bus under "Later" raises the sheet, so what opens below it no longer hides behind the tab bar.
- The app no longer stays empty when it opens while the phone is locked, as after a tap on something on the lock screen.
- The next-bus card says "bus at the stop" when a bus stands at the first stop of its route. TTC usually names no next stop for a standing bus, and the card took that for no bus at all; the map already knew better. The first stop to Kojori is also on the line right after installing the app, not only once TTC has answered.
- In Chrome on Android the web app's tab bar stays at the bottom: the address bar no longer hides while a list scrolls, which left the tabs hanging above it.
- In the web app the sheet over the map stays where it was when you come back to Buses from another tab. Sometimes it had dropped to one line.
- The website's departure board no longer says "Couldn't reach TTC" all the time. When TTC does not answer our server, it shows the next buses by the timetable. Its times are Tbilisi's wherever you look from.
- In the raised sheet the list of buses fades as it scrolls in under the stop's name and buttons. The next bus's card used to be cut off right along the edge of "Board here".

### Infra
- The home page of gzaap.whekin.dev counts visits and presses of "Open app" and "Download APK" with Umami on our own server, without cookies. The app and the other pages do not. The privacy policy says so.
- What is known and measured about TTC's limits: `docs/ttc-limits.md`. Counting is `src/services/ttc-stats.ts`, sending `ttc-stats-store.ts`, to the new `/v1/ttc-counts` of our server, which has to be deployed first. Works without the new part of `modules/bus-follow`, so the runtime stays `kojori-native-11`.
- `assets/ttc-network.json` holds every TTC stop and line; the bake scripts and `bun release` renew it. How the first launch decides: `docs/onboarding.md`.
- Early buses are read on the phone (`src/transit/passed-early.ts`, how and why in `docs/passed-early.md`). The app no longer asks our server's `/v1/passed-early`, and the `EXPO_PUBLIC_GZAAP_PASSED_*` flags are gone.

## v2026.12.26
**Gzaap 2.0.** Kojoring Time is now Gzaap and follows any TTC bus, metro or cable-car route. The live map became an illustrated miniature of Tbilisi and Kojori with buses driving along the road, one screen shows the map and the next buses together, and there are six themes, a new timetable, new widgets and a web app at gzaap.whekin.dev/app. Your trips, stops and settings carry over.

### New
- Departures and the Map became one screen, "Buses": the live map fills it, and the stop's buses lie over it on a sheet. Pull the sheet up for the whole list, or down to one line to see the map; on any phone it opens high enough to show the next bus's time in full. Tap a stop or step along the route with the arrows, and the sheet shows that stop's next buses, the walk there and "Board here". There are three tabs now: Buses, Timetable and Settings. A round button over the sheet asks TTC for fresh data, instead of pulling the list down.
- The map is now a place you recognise: an illustrated miniature of the real city, with its streets, houses, forest and hills, and landmarks from Liberty Square and the Chronicle of Georgia to Udzo and Azeula where they truly stand. Drag and pinch to look around, and it glides on when you let go; "Board here" picks a stop and saves it to the trip if it is new. Once you ask where you are, a beam from your dot shows which way the phone points. Live buses are little green Isuzus (minibuses: blue Transits) that drive along the road, round every bend, and light it after dark; your stop has a big sign a bus pulls up under, and every other stop its own small one. Day and evening versions follow the app theme.
- The illustrated world is there for every route, from Mtskheta to Lilo and over the hills to Kiketi: live buses driving along the road, every stop, the names of places, and clouds where the map ends. The whole city comes with the app; close-up detail loads as you look around (380 and 316 have it built in). Tap a bus to see where it is heading and when it reaches your stop, or that it has passed it; the walk to a stop opens in Google Maps.
- Winter comes to the map from 15 December to the end of January: snow on roofs, trees and hills by day and night, garlands over Rustaveli and New Year trees at the Parliament and in Kojori. Snow often lies in Kojori and Tabakhmela but not in Tbilisi, so a slider in Settings → Appearance sets the height where it starts, drawn on the road from Tbilisi to Kojori. Winter can also be always on or off.
- Stops have names people use: "Flower Market", "Ascension Church" or "Goodwill" where TTC only has a street, with TTC's name right under it. Tap the name to give a stop your own ("Home", "Work"); it then shows on every screen and in widgets. All stops of 380 and 316 now have proper Russian names, and the stops, directions and ends of other lines are said in Russian too where TTC only gives English: "Проспект Шоты Руставели", "Метро «Дидубе»".
- Minibuses look like minibuses: routes 400–599 run blue Ford Transits on the map, wear blue when they are the first in a trip, carry a van icon everywhere, and have their own filter when you add a trip.
- Over the map stand the trip's name in large type on a strip of sky (tap it to pick another trip), the round button that turns the trip around, and the trip's routes as coloured tags; tap one to see all its buses, or its whole line when none is on the road.
- A new logo in the style of the map: the bus on its way down from the Azeula fortress. It is drawn in vectors everywhere, follows your wallpaper colours with Android's themed icons, and opens the app on a matching launch screen.
- Six themes, each with colours for day and night and a quiet pattern of its own: Mist (hills in the fog, the one the app starts with), Hillside (the lines of a slope on a map), Mtkvari (ripples), Pines, Saperavi (grapes) and Coal (stars; truly black at night). Pick one in Settings → Appearance → Colors. If you had chosen another palette than the first one before, you get the theme closest to it. The illustrated map leans towards the theme as well: the sky above it takes the theme's colour and the picture a light tone of it, more in snow and at night, hardly any on a summer day, and in Coal it is almost graphite. Routes, buses and stops keep their colours in all of them. Behind the trips on the start screen lie the sky and the hills around Kojori with the Azeula fortress, each theme with its own foreground: fog, slope lines, the river, a pine wood, a vineyard; at night there are stars and the fortress has its windows lit. Home-screen widgets wear the theme too, with times in plain type instead of typewriter digits.
- On Android 12 and newer, Settings → Appearance → Colors can also take the app's backgrounds, cards, buttons and text from your wallpaper (Material You). The map and the hills on the start screen follow it too; route colours stay Gzaap's, so routes look the same everywhere.
- Tablets, unfolded foldables and desktop browsers get their own layout: a side rail replaces the bottom tab bar, and on wide screens the live map stays beside the buses, the Timetable or Settings. Tablets and unfolded foldables now follow the device's rotation; phones stay in portrait.
- Follow any TTC bus, metro or cable-car route, not just 380 and 316.
- A trip is one or more routes heading the same way, boarded at any of your saved stops; Buses and Timetable show the trip you picked exactly as they showed Kojori before. Adding a trip takes three taps: route, direction, boarding stop (nearest stops first). The app then suggests other routes from that stop going the same way and offers to add the way back. A route you already have is offered to open instead, and the same trip is never saved twice.
- The app is now called **Gzaap** ("Gzaap — Tbilisi Bus Times" in the store and browser), since it follows any TTC route rather than only Kojori. Your trips, widgets and settings carry over unchanged.
- With four or more trips the start screen switches to a compact list. Each row shows a miniature of the destination, the trip name, where to board, and the next departure with its countdown. Tap the return arrow on the picture to switch directions or choose Edit to rename a trip. A trip and its way back count as one.
- With up to three trips the start screen shows one card per trip, with a trip and its way back sharing a card. Kojori and Tbilisi trips show Azeula fortress or the Bridge of Peace in the same season and light as the map. Other trips on the illustrated map show the boarding stop and route. Each card puts the destination and next departure in large type, with the boarding stop, countdown and following bus underneath. A single card gets a larger picture. A "↩ Kojori" button on the picture turns the trip around (the last direction is remembered). Once the app may know your location, the card turns by itself to the way you are likely to go – to Kojori while you are in Tbilisi, to Tbilisi while you are in Kojori – and with several trips the one that boards next to you comes first. A card whose stop is within a walk says "Near you". It only happens while the screen opens, never under your finger, and a card you turned yourself stays that way for an hour. This replaces the "Use location next time" switch; opening the nearest trip by itself is still a choice in Settings → Trips. The trip's name above the map opens the list, and the round arrows beside it flip to the way back.
- Android widgets support saved trips on any route, and each widget switches between trips on its own.
- Install the web app on the Home Screen without sideloading. The production web build caches all app screens for offline startup and includes installation guidance in English, Georgian and Russian. Live departures still require internet; native widgets remain exclusive to the native app.
- gzaap.whekin.dev has a landing page in English, Georgian and Russian, in the app's new look (paper and pine by day, dusk in dark mode) with the new logo and a share picture of the illustrated map: a live departure board for the Tbilisi ⇄ Kojori trip (flip it for the way back), the app's three views in your language, and how to get it on the web, Android and iPhone, with privacy and terms pages. The web app itself moved to gzaap.whekin.dev/app. Old links and Home Screen installs keep working and open the app.
- Settings → About links to the website and credits the map's data. The privacy policy and terms now cover the web app, its connection to TTC and the map pictures the app downloads from our server, and no longer mention Google Maps.
- Gzaap now counts how many people use it, anonymously: at most once a day the app reports that it was used (and once after a new install), with only the platform and app version, and the server keeps only daily, weekly, monthly and new-install totals. No id, location or trips are sent. Turn it off in Settings → About → Privacy; the privacy policy explains it.

### Improved
- 380 and 316 now show when buses really come. We watched them for a month: at Kojori Center they usually leave four to six minutes before the timetable, and near the end of the line up to a quarter of an hour. When a bus is not seen live, Buses and the start screen show the time to be at the stop in large type, with TTC's beside it; once that time comes, the card says until when to wait. Tap it for the whole usual range. Widgets show the same time and keep the bus until its usual time is over ("until 16:48"). It works without a connection.
- The timetable reads like the plate at a bus stop: hours stand on a band of their own, minutes are written ":08", and each has its route's number on a small coloured tag.
- The Android widget looks like the app: where the trip goes in large type, the stop under it, the next bus on a card with its time and countdown, and the rest below with the same coloured route numbers. It wears the app's colours, or your wallpaper's when you chose those in the app. Rows are sized so that none is cut in half, long names shrink before they are cut, and the button with two arrows turns the trip around. Settings → Widget shows the three sizes as pictures.
- With a single trip (and its way back) the app opens straight on Buses, the right way round, when your phone already knows where you are. If the place is unknown or unclear, or you have just turned the card by hand, the start screen opens as before.
- Switching between Buses and Timetable no longer makes the screen jump. A tab opens on the current times at once, instead of showing old ones or a spinner for a moment, and the mark in the tab bar glides one way.
- On Android the map no longer stutters when you fling it: its pictures and the route lines are prepared in the background, ahead of where the map is going. Flung back, it is still sharp where you have just been.
- Place names on the map fade as they come near an edge and when they make room for others, instead of vanishing at once.
- Android's back button leaves the app again. From Buses it goes to the list of trips, and from there out, instead of going round between the two. Someone with one trip, or whose app opens on the last one, leaves right from Buses.
- Timetable knows about live buses: the next departure under the stop's name is the one Buses shows, with the timetable's time beside it when the bus runs off it.
- A bus on the map says what matters: how many stops it is from yours, as the next-bus card does, or when it leaves while it still stands at the first stop of its line.
- One typeface for headings and one for large times on every screen, in Georgian too.
- The open tab is marked calmly, an arrow before the trip's name says that it is where you are going, and the line under a stop no longer repeats itself.
- Settings are shorter: theme choices no longer break words, each language is named once, and Data is a date and one Update button. The parts of the data, their sources and dates moved to the service tools.
- The Buses map waits until you open it before loading tiles. On phones it skips the area permanently behind the departures sheet. Place names stay clear of the edges and map controls, with clearer lettering and new labels for the TV tower, funicular, Flower Market and Fountain Square.
- The illustrated map looks more like the real place. Its landmarks are redrawn so that you know them at a glance: the TV tower as a lattice on its two legs with red lamps after dark, Mother of Georgia with her bowl and sword, Narikala's wall along its ridge with all its towers, St George on his column in Liberty Square, the Bridge of Peace with its glass roof rising and dipping between two pointed tips, Azeula, the funicular, and churches under grey-green roofs with Sameba's dome in gold. Lakes lie level with clean shores (the Tbilisi Sea, Lisi and Kumisi had pits and dark bands), woods in the hills mix pine and leaf in patches, ground in town with no houses on it is green, and a village road that a bus takes is drawn as a main road. In winter leafy trees stand bare, and the snow ends in patches with an edge instead of a haze.
- Bridges on the illustrated map are bridges: road and railway bridges, flyovers and the metro where it runs above ground stand on piers with parapets, the road below passes under them, and a route's line runs over the bridge it takes. Zoomed all the way out, the main roads stay in sight instead of fading into the ground. The evening map is less purple: bluer shade and warmer light.
- When TTC cannot be reached, a small round sign appears next to the trip's name, red when there is no data and amber when it may be old, instead of a banner. Tap it to see what is wrong and to try again. In the web app, which reaches TTC through our server, a missing connection to TTC is no alarm: the sign is calm and says that times come from the timetable and from when the bus usually arrives.
- At the first stop of a route the next-bus card goes by the timetable: it says "first stop" instead of "no live data", drops the "≈", and shows "bus at the stop" when TTC sees the bus standing there within 20 minutes of its departure.
- The next-bus card says "no live data" only when it means something: the bus should already have left the first stop of its route, yet TTC neither times it nor shows it on the way. Before that, nothing is on the road to report, so the card names the TTC timetable as its source instead.
- There is a new next-bus card that answers one question first. When somebody sees the bus, the minutes left are in large type, with the clock time, the timetable's time crossed out and how late or early the bus runs beside them, and the bus itself drives along a piece of its road towards your stop, showing how many stops are left and which one it is heading to. This now works on every route, not just 380 and 316. When there is only the timetable, the clock time is in large type and the minutes left read "≈ 12 mins".
- The list of buses no longer goes blank at night or late in the evening. Once the day's last buses are gone (or fewer than six are left), the list carries on with the next day's timetable under its own date heading, and the next-bus card shows the first bus with a countdown: "First bus today" after midnight, "First bus tomorrow" in the evening. This replaces the bare "No service from this stop today" card, which also called a 07:00 bus "tomorrow" when it was already past midnight, and the empty "Later" heading with nothing under it.
- The buses after the next one are a plain list under "Later": the time, the timetable time crossed out when the bus runs off it, and the minutes left, with a live dot for the ones that are seen. Route numbers appear only when the trip has several routes.
- Timetable is now laid out like the sign at a stop: one row per hour with the minutes beside it, and the route number in its colour when a trip has several. The next departure is filled in and named under the stop with how long is left, and today's hours that have already passed fold into an "Earlier today" row; after the last bus the screen turns to tomorrow. Days are offered only where they differ: 380 and 316 run alike all week and have nothing to choose, while many city routes have weekdays, Saturday and Sunday. Tap the stop's name for your other stops, or a route's tag to see only its times. The calendar and the "confirmed by TTC" line are gone.
- On Android the tab bar is a floating dock: the open tab grows into a pill with its name, the others show only their icon, and the pill follows your finger when you swipe between tabs.
- Maps are drawn with MapLibre on Android and the web, using OpenStreetMap tiles styled in the app's own paper tones (with a matching dark mode) and labelled in your app language. Stop and bus markers are real views now, so they no longer clip, flicker or blink when you zoom.
- Existing 380/316 choices become two trips, "To Kojori" and "To Tbilisi", keeping every saved boarding stop and the active one; the app looks and works as before.
- Offline transit data refreshes automatically when due on app launch and return, without opening Settings. Failed refreshes retry with a cooldown while saved schedules remain available.
- Network requests are shared by route/pattern and stop, limited to three concurrent calls, and live polling follows visible cards and the selected map. Location suggests only an unambiguous nearby trip.
- The Android widget picker describes the widget ("Next buses for your trip"), and the widget's placeholder and preview texts follow the phone language (English, Georgian or Russian) until the app has synced it.
- Settings use a centered, readable content width on larger screens. Nested settings stay comfortably narrow.
- Settings are one short list: Trips, Widget, Appearance, Language, Data and About, each showing what it is set to. Headings are in plain sentence case, route numbers sit on coloured chips, and the typewriter and serif type is gone.
- Adding or editing a trip and picking a stop match the new look too: route numbers on coloured chips, rounded headings, soft filled buttons and one card per list.
- The web app gets the same map as the phones: full-screen, with live buses, locate-me and route tags, instead of a small fixed map with zoom buttons.
- Web tabs switch instantly and keep their place: the app no longer starts over with a blank page and a fresh map on every switch, and the browser back button walks back through tabs. A link straight to the Timetable or Settings tab opens that tab instead of the trip chooser, and old links to the Map open Buses.
- The web install tip is a single slim row: tap it for the Add to Home Screen steps, use the Install button where the browser offers one, or dismiss it. The start screen keeps a phone-width column on wide screens.
- The web tab bar matches the Android app: a floating, frosted bar with a highlight that slides to the selected tab, the same press animation, the selected label in the accent color, content fading out under it, and room for the iPhone Home indicator in the installed web app.
- Bus pins on the web map no longer sit on a grey square: their shadow follows the pin's shape, as on the phones.
- The map credits on the web start folded into a small "i" instead of a banner across the map.
- Remaining English-only labels (Settings easter eggs, build line, author credit, map bus titles) are translated into Georgian and Russian, and "live" has proper wording; "from N past trips" uses correct plurals.
- Settings and the trip editor warn when trips cannot be saved to the device; technical sync error details only show with service tools unlocked.
- Larger tap targets for stop-map chips and the map's stop actions; screen readers announce the "not confirmed" notice.
- Less storage writing during normal use: the TTC request log is saved in batches.

### Fixed
- A bus waiting at the first stop in Tbilisi stands along the street on the map, not across it, and the line to Kojori begins at that stop and goes over the Baratashvili bridge, as the buses do.
- In the web app, the tip about installing Gzaap no longer sticks to the header of Settings.
- With Android's precise location switched off, the app no longer brings up the system window about it by opening. It may still appear when you tap the button that finds you on the map or choose "Open the nearest trip".
- A bus that has already driven past your stop no longer stays on the card as the next one: when the map sees it beyond the stop, its departure is closed and the following one is shown, on the start screen too and for every route.
- On Android, the opened list of buses scrolls to the last departure, a pull down from its top lowers the sheet, and the map behind it no longer moves along.
- On Android, the app no longer crashes when you swipe to another tab from the map.
- In the web app, the trip's name over the map is no longer cut ("Тбилис…") on narrow phones: it shrinks to fit, as in the Android app.
- Turning a trip around always takes you to its other end: from Kojori you see the buses leaving Tbilisi, even if the last stop you picked for that trip was in Kojori.
- The start screen and "Open the nearest trip" know which way you are going even if you once picked a stop at the other end of a trip: in Kojori they offer Tbilisi, and in Tbilisi the trip to Kojori leaves from your stop in Tbilisi.
- Android widgets keep to the same rule: the trip to Kojori shows the buses from your stop in Tbilisi and the way back those from Kojori. Tapping an Android widget opens the app at the stop the widget shows.
- When TTC does not answer, the phone apps look for a newer timetable of 380 and 316 on our site, so a changed timetable reaches them without a new version.
- Without a connection, the Timetable of a trip whose times were never loaded says so and offers to try again, instead of claiming there are no departures that day.
- "Open the nearest trip" no longer says it cannot find you when you are half-way between Kojori and Tbilisi or away from both, and indoors it goes by where the phone was a few minutes ago. Your last place is no longer kept in the app's storage.
- Android widgets change with the phone's day or night theme at once instead of a minute later.
- In Georgian, dates ("Updated …" in Settings, the day over tomorrow's buses) are written in Georgian on the web and on phones that lack Georgian date names, instead of falling back to English.
- At the first stop of a route, a bus that has already left is no longer shown as "due … · not confirmed": once TTC shows it driving away down the route, the departure counts as gone.
- A live bus that TTC ties to no timetable trip is called "not in the timetable" instead of looking exactly on time.
- The countdown on the next-bus card no longer gets cut off in Russian ("Через 3 ми…"), and long Georgian and Russian phrases fit beside it.
- On the web on a Mac, Russian names set in the rounded typeface no longer come out with wide gaps between letters.
- A trip never shows 380 or 316 in the same colour as another of its routes.
- Large Georgian names and headings no longer have the bottoms of their letters cut off on Android.
- Old web links such as /explore redirect to the app over HTTPS instead of bouncing through plain HTTP.
- Switching direction on the home screen no longer flashes the stop map white while it reloads.
- When a bus's time passes without anything confirming it has gone, it turns into a short "380 due 18:22 · not confirmed — it may have passed, or it may still come" note above the next bus for 15 minutes, instead of disappearing as if it had left. On routes where the next bus comes within those 15 minutes the note is skipped. The start screen keeps such a bus on its second line instead of quietly moving on to the next one.
- When TTC data goes stale or drops a bus, its last live time is kept: an early bus stays early and a late one stays expected, instead of snapping back to the timetable.
- A bus running far behind its timetable shows up as live on its own trip while TTC tracks it, instead of being dropped or pinned to the next trip.
- TTC live times no longer creep up to a minute later between refreshes, and a live bus TTC cannot match to the timetable keeps the same place in the list as it approaches.
- After the day's last bus leaves, the list moves on to the next service day straight away instead of waiting eight minutes.
- Upcoming departures use each day's timetable across midnight and weekday/weekend changes. The Timetable screen also updates its service day after midnight or returning to the app.
- Clearing the transit cache preserves favorite stops, appearance, language, and launch settings.
- A failed vehicle-position request for one route no longer blocks fresh positions for other routes.
- Android widgets sync after saved schedules load and after timetable updates, with ordered writes to prevent an older snapshot replacing newer data.
- Removing one size of Android widget no longer stops the minute-by-minute refresh of the other widgets still on the home screen.
- Widget labels follow the widget's selected localization, matching the system's localized countdown and configuration controls.
- Tapping an iPhone widget applies its direction and boarding stop when reopening the app, including repeated taps after changing direction manually.
- Swiping right from the left edge inside an iPhone Settings section returns to the Settings menu instead of switching tabs.
- Settings sections open at the top instead of inheriting the previous menu's scroll position.
- iOS dependencies with obsolete minimum deployment versions now build under Xcode 27.
- The PWA pauses all new TTC requests after HTTP 429, honors Retry-After, and keeps serving fresh cached data during the pause.
- Icons on the web no longer show as empty boxes for a moment while their font loads.
- The web app updates itself: a new version takes over as soon as it has downloaded and reloads open windows onto it, instead of waiting until every window is closed (which on an iPhone Home Screen app could mean days).
- If the schedule cannot load and nothing is saved, Departures says so and offers to try again, instead of "No more buses from this stop today" under a banner claiming saved data.
- When the times of some of a trip's routes could not be loaded, the app says so and offers to try again. It no longer calls a bus the day's last one, or says there are no more buses, unless it has the timetable of every route.
- Cancelling a trip you have started to add brings back the list of trips, a route and direction you already follow opens the trip that has it, and on the web the browser's back button steps back through the trip editor and the start screen instead of leaving the app.
- The status no longer stays on "TTC connection uneven" for the whole session after one failed request.
- Updating from the September release no longer loses the "To Kojori" trip when its saved stop has since left the route.
- If saved trips cannot be read, the starter trips are shown without overwriting them until you edit your trips, a copy is kept, and the app no longer gets stuck on the splash screen.
- Refresh and "Clear cache" no longer spin forever on a stalled connection; requests give up after 20 seconds.
- Refreshing timetables in Settings updates Departures, Timetable and the widget right away instead of after a restart.
- "Last TTC update" and timetable dates use Tbilisi time even when the phone is set to another time zone.
- After the last bus of the day, Timetable shows the next trip (including tonight's after-midnight ones) and still folds the past hours.
- Timetable says when some routes are still loading or could not be loaded, instead of calling the day confirmed.
- "Add the way back" no longer spins forever when the return route cannot be loaded, and Retry works.
- Android back closes an open Settings section or clears a focused map stop instead of leaving the tab.
- "Locate me" no longer snaps the map back when you are outside the trip area, and location messages go away by themselves; if location is blocked, tapping the message opens system settings.
- Text on accent-coloured buttons (the direction switch, map tray actions, live bus badges) is readable in dark mode, and Settings switches show the right "on" colour.
- Georgian countdowns and day headers no longer turn into capital (Mtavruli) letters, and Russian and Georgian notes in the time comparison wrap instead of being cut off.
- With large system fonts the countdown in the departure list is no longer cut off.
- On the web, the start screen trip card no longer nests the way-back button inside the card button, which is invalid HTML and raised errors in the browser.
- The start screen clock updates as soon as you return to the app, and says "any minute" for a bus inside its window rather than "now".

### Infra
- The APK carries only the code for ARM phones, which makes it 77 MB smaller; emulators on Intel and the few x86 Chromebooks need a build of their own or the web app.
- Baking the illustrated map takes a third less time (a day look in seven minutes, a winter in half an hour) and stops with an error when the graphics card loses its context, instead of writing empty tiles.
- `bun test` reads the map's pictures as files again (`bunfig.toml`): Bun 1.5 took `.avif` for code, and three test files failed.
- Native builds need a new binary (`runtimeVersion` `kojori-native-9`): favorite-based widget snapshots and iOS App Group storage, and `react-native-maps` is replaced by `@maplibre/maplibre-react-native`, so no Google Maps API key is needed anywhere any more.
- Upgraded to Expo SDK 58 / React Native 0.88 for official iOS 27 scene lifecycle support, replacing temporary Router and startup patches. The app now requires iOS 16.4+.
- Updated the palette carousel for Gesture Handler 3 and replaced the removed InteractionManager API with idle task scheduling.
- Shared map layer in `src/map/` (MapLibre Native on the phones, `maplibre-gl` on the web) with exact Web Mercator framing; `web` and `web:build` copy the maplibre tile worker into `public/maplibre/`.
- Rename: the iOS project and scheme are now `Gzaap` (CI and Maestro updated) and release assets are `gzaap-<tag>.apk` / `gzaap-<tag>-sidestore.ipa`. The bundle ID, package name, URL scheme, EAS project and storage keys are unchanged, so installs update in place.
- TTC does not allow browser CORS requests, so the web app reads TTC through a restricted read-only endpoint in its exported server (`/app/ttc`); web hosting needs that server as well as the client assets. The proxy shares answers between visitors: live arrivals for 15 s, bus positions for 4 s, schedules for an hour and routes and stops for six hours, with one TTC request for any number of identical concurrent reads. Requests that reach TTC are capped per visitor (120/min) and for the whole server (1200/min), and TTC rate-limit answers are held for 15 s instead of being retried by every client, so the number of visitors does not decide how hard we hit TTC.
- Add a production Docker image and Coolify hosting configuration for the PWA at `gzaap.whekin.dev`.
- The bundled TTC catalog can be refreshed with `bun scripts/bake-ttc-catalog.ts`; per-route timetables, stops, and geometry are downloaded and cached on demand.
- The iPhone app is not released for now; its build starts only by hand (`docs/ios-build.md`), and iPhone users have the web app.
- Added an experimental GitHub Actions build of an unsigned iPhone IPA for SideStore, with embedded JavaScript, OTA updates disabled for that build, and downloadable IPA and build logs.
- iOS CI also builds a simulator app and checks native widget schedule behavior across midnight and weekday boundaries; simulator smoke checks cover boarding-stop markers and the Settings back gesture, with screenshots available as CI artifacts.
- `bun release`, `update:production` and the production `release:android:build*` scripts refuse to bundle while an `EXPO_PUBLIC_GZAAP_*` experiment flag is on in the environment or an Expo `.env` file (`GZAAP_ALLOW_EXPERIMENTS=1` overrides). The release APK always rebuilds its JS bundle, so a bundle left by the observations preview build is never reused, and production EAS builds re-bake the timetable and require 5 days of coverage first.
- Add an explicit Android ETA pilot build for routes 316/380 (`scripts/build-observations-preview.ts --eta-preview`); ordinary builds keep experimental forecasts off.
- Backend beta builds record their source, checksum and feature flags; passed-early cards can be limited by route direction.

### Experiments (not in store builds yet)
These only appear in builds made with the matching `EXPO_PUBLIC_GZAAP_*` flags on; store and release builds ship with all of them off.
- Our own times: Departures shows our time for each bus, with TTC's official time beside it whenever the two differ ("scheduled at 07:00"). For a bus already on the route our model's forecast leads; otherwise TTC's live estimate; otherwise the time buses in that timetable slot usually come, learned by the Gzaap server from the last weeks of observed passages; otherwise the timetable itself. The timetable's time is crossed out when a bus on the road runs off it. Tap a time of ours to compare it with the other sources ("Our forecast", "TTC live", "Usual time"). Usual times only appear where the server has shown they beat the timetable on the last week of data, and refresh every 15 minutes and on pull-to-refresh.
- Compare list: tap a bus that has a time of ours to see every source under each other: our forecast window with how fresh the sighting is, TTC live, the usual time range with how many past trips it rests on, and the TTC timetable (or "not in the timetable" for a bus it does not have). This replaces the separate ETA preview card.
- Arrival windows: every departure with a forecast or usual time has a window, from the earliest the bus may come to the latest it is still expected, and the countdown runs from its start: "18:22–18:28 · in 3–9 mins" instead of "in 9 mins" from the middle. A bus that usually runs late still opens its window at the timetable time, so an on-time or early bus is covered, and stays on screen until its usual window ends (a 380 due 18:22 that usually comes at 18:28 no longer disappears at 18:22). Inside the window the card and the start screen say "any minute". The next-bus card, the Later list and the start screen all use the same window, and buses are ordered by when you need to be at the stop.
- When our model sees a bus that could be either of two timetable trips, the card says "scheduled at 18:22 or 18:29", and the bus drawn on the road is that same vehicle rather than whichever bus is nearest.
- Passed early: when the server sees that a bus ran early and already passed your stop, the next-bus card opens with that: "Bus 380 due 16:43 already passed, around 16:32–16:34, 10 min early", and its expected departure is removed. The bus stays gone for three hours, instead of coming back as catchable once its notice expired or a poll failed, and TTC can no longer tie the next bus to that gone slot and hide it with it.
- Gzaap backend as the source for departure cards, enabled per build; the default stays TTC, with local timetable fallback when the backend is unavailable.
- Test builds can share already-fetched 380/316 bus positions with Gzaap to improve route history, without sending rider location.

## v2026.9.23
### Fixed

- Expired TTC confirmation dates no longer show a persistent timetable warning. Saved weekly departure times remain available, and live connection errors are still reported where live data is used.

## v2026.8.27
### Improved

- Switching between the Timetable and Settings tabs no longer stutters: the map is now put to sleep and woken up once the switch has finished, instead of tearing down and rebuilding the native map in the middle of the page animation.
- Opening the Timetable and Settings tabs no longer stalls: both screens are now built quietly in the background shortly after launch, so the first tap swaps pages instead of constructing the whole screen on the spot.
- Switching tabs only re-renders the screens whose state actually changed, instead of re-rendering the map and settings screens every time.
- Stop lists, stop rows and the timetable rows share one prepared set of styles per theme rather than rebuilding them for every row, and hidden stop pickers no longer build their full list of stops in the background.

## v2026.8.26
### Improved

- Route lines on the map are drawn on a contrasting casing and thicken as you zoom in, so both routes stay readable over the pale and the dark basemap instead of thinning out against road fill.
- The stop tray and the location message rise into place instead of appearing in one frame, and the locate button now slides out of the tray's way rather than jumping.
- Panning and zooming the map no longer re-runs the live bus arrival estimates, and the underlying route maths dropped its per-segment trigonometry — matching a bus to the route is roughly 30x faster, which keeps the moving bus markers smooth while the map is being handled.
- Stop markers fade in together instead of popping, and they now re-tier while you are still pinching rather than waiting for you to lift your fingers.
- The focused stop gets a slowly breathing halo, and its tray slides back out when you dismiss it instead of vanishing.
- Where both routes share a road, the alternating stripes join cleanly instead of leaving a pale notch at every bend.
- The direction switch and the route chips no longer overlap each other: the chips drop to their own line when the row runs out of width, so the destination label stays whole.

### Fixed

- Tapping a stop no longer opens a bubble repeating the stop's name over the map — the card at the bottom already carries it, and the bubble covered the highlight around the stop.
- The iOS app icon is no longer blank. The shared icon is a white drawing on transparency, meant to sit on the dark Android adaptive-icon background; iOS flattens transparency onto white, so the home-screen icon came out white-on-white. iOS now gets its own icon on the dark brand background, plus a dark-appearance variant.
- The iOS launch screen shows the app logo instead of a bare dark rectangle — the splash image was only configured for Android.

### Infra

- iOS no longer asks for the "always" location permission strings it never uses: the Info.plist now carries only the when-in-use description, and background location is explicitly off on both platforms.
- iOS builds declare `ITSAppUsesNonExemptEncryption: false`, so TestFlight uploads stop stalling on the export-compliance question.
- `eas.json` gained iOS simulator profiles for `development` and `preview`, so the iOS side can be built without a local Xcode.

## v2026.8.21
### Improved

- Widget rows keep their relative countdown past the one-hour mark: departures further out now read "in 2h 15m" instead of dropping the countdown and showing only the clock time. Narrow widgets still hide it, and mid-width ones keep the compact form.

## v2026.8.17
### Fixed

- Departure times keep showing after the saved timetable passes the week of dates TTC confirmed. Both routes run the same times every day, so the app now serves the timetable for that weekday instead of emptying every card and list until it can reach TTC again.
- The status bar says when the timetable is no longer confirmed, with the last confirmed date and a refresh button, so old times are labelled rather than silent. The start screen shows the same badge.
- A route that genuinely does not run on a given weekday still shows its real next departure instead of pretending it runs.

### Infra

- Releases now verify the bundled timetable after baking it: `bun bake:check` fails the release (and the Android preflight) when the baked data does not cover today plus three more service days, so a build no longer ships a timetable that is already unconfirmed.
- Settings lists the last date the bundled timetable is confirmed to, next to the bake timestamp.

## v2026.8.15
### Improved

- Picking a boarding stop is now done on a small map instead of from a list of names: your saved stops appear as markers, the active one is highlighted, and tapping another one switches to it.
- The boarding stop control keeps its controls in a column down one side and the stop name in small type underneath, leaving the rest of the map to the stops themselves — enough room that the closely spaced Kojori stops no longer sit on top of each other.
- The map centres itself on your stops and includes your own position when you are near them, so it needs no panning or zooming to be useful.
- The start screen now leads with the departure itself: the next bus shows its time in large type with a full countdown, while the following bus sits underneath as a quiet second line.
- Destination cards are taller and the headline is more compact, so the choice and the times get the space instead of the intro copy.
- The location control moved into the page flow as a quiet row under the cards, with the toggle as the only tap target and the privacy note shown only once location is on.

### Fixed

- Riders far from either route now get the direction's main stop suggested instead of nothing at all, both on the boarding stop control and when the app picks a side from your location on launch.
- Destination cards now say when there are no more buses from the selected stop instead of showing an empty card with no explanation.
- Refreshed the bundled offline timetable, which had aged out of its service dates and left cards blank on a fresh install without network.
- The location control no longer overlaps the destination cards when its text wraps to two lines on wider phones.
- Tapping the location row while it was already enabled no longer re-runs the location check and jumps off the screen; a Refresh button now appears only when the location lookup fails.

## v2026.8.2
### Improved

- The map now preloads quietly after Departures becomes available, keeping app startup focused while making the first map visit much faster.
- Map now stays warm between Departures, Map, and Timetable, preserves its camera between visits, and pauses hidden live-marker work; Settings still suspends the native map so theme changes remain smooth.
- Map stops now use neutral signpost markers with route-colored outlines, making them distinct from solid moving-vehicle markers.
- Destination cards now show the next two scheduled buses from the selected stop, so the nearest departure is visible before opening the departures screen.
- The Android widget now lets you scroll through every departure in the next 24 hours instead of stopping after the first 24 buses.
- The widget direction control now mirrors the app's compact route pill, showing the active journey with a crisp vector arrow and a single swap action instead of two separate buttons.
- Widget departures are now grouped under Today and Tomorrow, with the next bus highlighted and the final bus of the day clearly marked.

### Fixed

- Stops now show buses running more than five minutes late when an active vehicle confirms the live prediction.

## v2026.7.18
### Improved

- Android 12+ widgets now inherit a softly tinted Material You palette from the device wallpaper for their background, chips, dividers, and text, while preserving route colors and the existing fallback on older Android versions.

## v2026.7.7
### Improved

- Map top controls now use a compact direction switch and tighter route chips on narrow phones, keeping the Tbilisi/Kojori switch readable in the one-row layout.
- Widget relative departure times now stay attached to the right edge of each row, switch to compact labels like "+43m" on medium-width widgets, and hide on very narrow widgets to avoid truncated localized text.

## v2026.7.6
### New

- Tapping a live bus on the map now shows an estimated arrival at your boarding stop ("≈ 12 min to your stop") instead of just the vehicle number.
- Wide widgets show a relative countdown ("in 12 min") next to each departure within the next hour; narrow widgets keep showing only times.

### Improved

- Light theme now has a custom warm map style matching the app's palettes, instead of stock Google colors.
- The map camera no longer jumps away from where you panned whenever a bus appears or drops off — the fleet is fitted once per map open or direction switch.
- Stop markers no longer blink while zooming across marker density tiers, and small stop dots have a larger touch area.
- Live buses got their direction arrow back: the badge carries a rotating arrow point (TTC style) that turns in 15° steps as the bus follows the road, replacing the accent bead that used to glide ahead of the marker.
- Fixed the one-frame "solid fill" flicker on moving bus markers: the badge's translucency is now baked into the fill colors instead of a view-level opacity layer (which Android renders fully opaque for a frame during marker icon captures), and the separate direction-bead marker — whose accent dot could slip under the translucent badge during animation desync — is gone.
- Widget ignores state payloads from older app versions and asks to open the app once, instead of repeating a stale day of departures.

- Switching theme no longer reloads the whole map: the map style now updates in place, keeping tiles, camera position, and markers.
- Widget state no longer re-syncs every minute while the app is open — departures carry absolute times for a week and the widget refreshes itself natively, so the periodic rebuild was pure overhead.
- Brake Dust palette: bus 316 now uses the theme's brass tone instead of a second rust shade, so 380 (rust) and 316 (brass) are distinguishable while the palette stays in one warm-metal family.
- Live bus markers on the map move smoothly: a route-progress follower advances each bus along the road on a fixed tick and only modulates speed — speeding up when behind the GPS fix, easing to a stop when too far ahead — so markers never jump backwards, never freeze between stops on stale GPS data, and follow curves instead of cutting corners.
- The map shows your location dot whenever location permission is already granted, instead of only after tapping the locate button.
- Next-departure card meta line no longer wraps: the drift readout is now a compact signed chip ("+4 min") next to the scheduled time, and the scheduled time — the trusted reference — is slightly larger and accented.
- The live pill on the next-departure card now shows the live arrival time (e.g. "16:27") next to the pulsing dot instead of the word "LIVE".
- Timetable section labels (Morning/Afternoon/Evening) are now centered between divider lines, matching the Departures screen.
- Map top controls sit on one row: direction switch on the left, route chips and refresh on the right — more map visible.

### Infra

- Added `bun test` script and unit tests for route geometry math (projection, interpolation, headings) that powers the live bus follower.

### Fixed

- Android widget now always follows the device light/dark theme instead of the in-app theme, with native day/night colors for background, text, and dividers — departure times stay readable regardless of the theme or palette chosen in the app.
- Widget route badge colors (380/316) still follow the app palette, but pick the light or dark variant matching the device theme.
- Removed the dark fading-edge bars the widget list drew over the direction toggle buttons and the last visible row.
- Direction toggle buttons are now pinned above the departure list instead of scrolling with it, so list edge effects can never overlap them; departure rows are slightly tighter so more times fit.
- The 3×3 widget now renders its preview in the widget picker instead of "Couldn't add widget" (its preview layout had an invalid `<include>` root).
- Widget no longer asks to "Open app to refresh": it now syncs a full week of scheduled departures and repeats the weekly timetable indefinitely, so it always shows upcoming times even if the app is never reopened.

## v2026.7.5
### Improved

- Simplified Departures direction handling so Kojori and Tbilisi panes stay behaviorally consistent.
- Improved accessibility labels for saved-stop, Settings, legal, and modal controls.

### Fixed

- Location errors in Settings now use localized app copy instead of English-only hook messages.
- Russian plural countdown labels now keep values like 21, 31, 41, and 51 instead of falling back to 1.
- Departures now trusts TTC live arrival times only when a matching active bus is visible in vehicle-position data, reducing noisy live badges for buses that have not started.
- Live buses whose TTC scheduled time points at a trip hours away now anchor to the nearest timetable slot by realtime ETA, so the next-bus card shows the scheduled time and drift instead of a bare "live" label alongside a duplicate scheduled row.
- The next-bus card no longer shows an orphaned dot separator when a live departure has no timetable anchor.
- Kojori stops now treat bus 316 as mid-route, so its live arrivals running several minutes ahead of the timetable are shown instead of being suppressed by the strict route-start filter (which still applies to 380 there).
- Route-start stops now accept live buses running up to 5 minutes late (buses still cannot depart more than 2 minutes ahead of the timetable there).

### Infra

- Removed unused starter/helper components from the app bundle and updated architecture notes to match.
- Restored Expo lint compatibility by disabling plugin checks that are already covered by TypeScript or incompatible with the current Expo lint stack.

## v2026.5.31
### Improved

- Reduced hidden-screen background work and tuned map/navigation motion for smoother tab switching, timetable updates, and live vehicle movement.
- Brake Dust now uses a calmer two-accent palette with brass navigation and muted rust UI elements.
- Bottom tab buttons now jump directly to distant tabs instead of sliding through Map and Timetable on the way.

## v2026.5.23
### Fixed

- First route stops now ignore live TTC countdowns that jump more than two minutes away from the timetable, keeping first-stop departures on schedule when live data is noisy.
- Russian Settings now capitalizes the Documents label consistently.

### Infra

- EAS Updates now use a stable manual runtime so compatible daily releases can receive automatic JS and asset updates.
- Release automation now supports same-day re-releases by incrementing the Android build suffix and replacing the existing GitHub release asset.
- Runtime checks now block releases and OTA publishes when native/runtime files changed without a runtime bump.

### Improved

- Theme changes now use simpler Settings controls, preview appearance choices locally, and delay app-wide updates until after interactions to reduce freezes on slower devices.
- The native map now unmounts while inactive, avoiding hidden map restyles during appearance changes.
- Added Brake Dust, a downhill-rider theme with graphite surfaces, fork-gold route marks, pine green, and trail orange.
- Sorbet theme colors now use stronger text, route, and status accents for better readability in light and dark mode.
- Woodland Party light theme now uses slightly stronger pink and route accents for readability.

### Fixed

- English countdown labels now use consistent pluralized hour/minute wording across Departures, Timetable, status, and Settings diagnostics.
- Scheduled-only next departure labels now use the themed muted text color instead of falling back to black.
- Russian next-departure relative times now use "через ..." wording instead of compact plus notation.
- Georgian live and relative departure labels now use words instead of compact plus/minus notation.

## v2026.5.22
### Improved

- App builds can now receive Expo over-the-air updates through the configured EAS production and preview channels.
- Next departure cards now lead with the time-until-arrival countdown while keeping the scheduled departure time and live/scheduled status visible.
- Scheduled-only next departure cards now emphasize the timetable time first and move the relative countdown into smaller supporting text.
- Russian next-departure labels are shorter so the card header fits beside the route and live signal.
- Live status dots now gently pulse while respecting reduced-motion settings.
- Start screen destination cards now use brighter daytime artwork and higher-contrast overlay details in light mode.
- Map direction switching now uses the same compact control as Departures and Timetable.
- Stop selector rows now reserve route accent colors for selected states and use consistent action-button tinting, making unselected stops easier to scan.
- Settings overview now uses tappable status cards, jumps the language card straight to language choices, and shows the last TTC data refresh instead of dataset counts.
- The bottom navigation now uses a compact rounded floating bar with a transparent fade behind it and no blur layer.
- The theme chooser now keeps the selected palette centered and shows compact palette position dots.
- Theme switching now avoids app-wide per-frame color interpolation, making palette changes much smoother.
- Dragging the theme chooser now previews palette changes before the carousel settles.
- Theme chooser swipes now require a shorter drag and settle to the palette preview shown during the drag.
- Non-selected theme cards now stay visually grounded in the active theme while still showing their palette accents.
- Tapping a theme card now immediately marks that card as selected and keeps carousel position in sync.

### Fixed

- Android now keeps the app window background themed so physical devices do not show a white frame around the app.
- Android status bar icons now switch between dark and light styles with the selected app theme.
- Departures no longer infer cancelled buses from TTC live-data gaps, keep delayed live buses visible after their scheduled time, and ignore noisy seven-minute live ETAs at early route stops when the schedule says the bus is sooner.
- Departures no longer keeps current-minute scheduled buses as "Now" when live data does not confirm them.
- Elene Akhvlediani now consistently uses Baratashvili for TTC data lookups while staying selectable as the displayed stop.
- Android widgets now open directly with the direction chooser and timetable, without the extra title and refresh row.
- Settings subpages now use a proper back icon with a cleaner touch target.
- Demo mode no longer creates fake cancelled departures.
- Focused map stop markers now use the active route color consistently and a larger centered bus glyph.
- Live delay badges in departure rows now get enough room for longer localized text.
- Live arrivals with stale TTC schedule anchors now stay visible without showing absurd delay badges.
- Live departures now show hard scheduled times when they can be matched to the timetable, without inventing scheduled times from live ETAs.
- Map rendering now uses fewer native route overlays and delays ordinary stop markers until close zoom to avoid Android map freezes.
- Live buses on the map now glide between TTC position updates, face along the route line, use route-aware speed caps, stop before the reported next stop, and stay still at route starts.
- Live bus positions now refresh every 5 seconds while the Map tab is active.
- Live bus markers now use a slightly translucent route pointer while keeping the route number readable.
- Map stop details now show live arrival chips when a selected stop has realtime buses.
- Ordinary map stops now use smaller route-colored dots that appear at mid zoom.
- Saved map stop pins now shrink into compact dots when decluttered at far and upper-mid zooms, with Kojori Center kept visible first.
- Saved map stop markers now use native Google map pins on Android instead of clipped custom marker views.
- Saved map stop markers now use route-colored bus-stop icons instead of Google's brighter native pin tint.
- The start screen app icon now stays visible in light mode.

### Infra

- Release automation now embeds the production update channel and publishes the matching EAS update after the GitHub release is created.

## v2026.5.20
### Improved

- Shortened the Russian timetable stop heading so the direction switch has more room.
- Removed the duplicate plus sign from the add-stop button.
- Removed the decorative SVG background from the start direction chooser.
- Added the app icon and name to the start direction chooser.
- Live departure cards now ignore stale live ETAs and match delayed buses to the correct scheduled trip.

## v2026.5.19
### Improved

- Stop cards now use a cleaner plain background, put the stop-change action beside the map button, and sit more comfortably below the status area.

## v2026.5.17
### Improved

- Departures and Timetable now fold direction switching into the stop card, leaving stop changes available without a separate route card.
- Timetable no longer shows departure-count totals in the header or section dividers.

### Fixed

- Bottom sheets now use a single scroll-aware implementation, so long stop lists remain scrollable while preserving drag-to-close.
- Departures no longer shows a redundant header clock and refresh button; pull-to-refresh remains available for manual updates.

## v2026.5.16
### Improved

- Web now shows Kojori app tabs instead of Expo starter navigation.
- Map stops are now actionable: tap a stop to save or remove it, or jump straight to the next buses.
- Focused map stops can now be dismissed by tapping empty map space or using Android back.
- Map stop and vehicle popups now use the same themed panel treatment as the rest of the map controls.
- Accessibility labels and selected states are clearer across tabs, route filters, map controls, TTC status, and Settings, with reduced-motion support for decorative animations.
- Light and dark theme switches now apply immediately instead of crossfading the full app palette.
- Appearance settings no longer include retired themes; old saved theme choices fall back to Midnight Fig.
- Added Woodland Party, a dusty pink and forest olive palette with bus colors from the reference swatches.
- Theme choices now start with Midnight Fig, followed by Woodland Party and Sorbet Static.
- Departures now calls out the last bus of the day and shows the next scheduled service instead of dead-ending after service ends.
- App status and empty-state copy is warmer in English, Georgian, and Russian, with plural-aware counts for stops, departures, durations, and saved TTC datasets.
- Stop picker badges now sit next to the stop name instead of floating at the row edge, with clearer Russian copy for the timetable start stop.
- TTC offline states now appear in a thin expandable top bar on Departures and Timetable, explaining the current fallback mode without covering route controls.
- Hidden demo controls can now force unstable, offline, rate-limited, and device-offline TTC states for UI testing.
- Russian TTC rate-limit copy now says “request limit” instead of calling TTC “busy”.

### Fixed

- Timetable rows stay fully readable after their scheduled time has passed.
- Bottom tab icons now reliably update their active tint when the app theme changes.
- Bottom tab highlighting now updates after direct tab taps even when the pager does not emit scroll progress.
- Saved map stop markers no longer clip their bus-stop glyph at smaller zoom levels.
- Stop cards no longer flash an uneven map-texture background during pointer interaction.
- Map refresh stays reachable when a TTC warning chip is visible.

### Infra

- Added an i18n parity check so English, Georgian, and Russian translation keys and placeholders stay aligned.
- Aligned Android native dependencies with Expo 55 compatibility so debug builds install cleanly after dependency updates.

## v2026.5.15
### Improved

- Map zoom now stays around the Tbilisi-Kojori route area, uses smaller live bus pins, and makes ordinary stop markers clearer at route zooms while keeping saved stops visible.
- Map now uses code-drawn circular live bus icons with custom popups and TTC-style route stop markers, with saved stops emphasized and focused stops opening a larger callout.
- Stop pickers now start with curated Kojori and Tbilisi stops, local hints, and in-app map focus buttons.
- Start screen destination cards now use generated full-card landmark imagery for Kojori's Azeula Fortress and Tbilisi's Liberty Square.
- Android back now behaves more naturally: it returns through visited tabs and reopens the destination picker from Departures instead of immediately closing the app
- Header refresh button now uses the same centered vector icon treatment as the rest of the app chrome
- Start screen now uses a lighter destination-picker layout with landmark cards, direct arrows, and clearer location preference copy
- Russian app copy now uses friendlier wording across the start screen, live departure labels, and Settings
- Destination picker now stays focused on manual direction choices without the extra location action
- Departures now keeps both destination panes mounted, so switching sides no longer waits for the route screen to rebuild
- Direction changes now update visible app state before persisting the remembered direction, making picker switches feel immediate
- Direction and stop-selection bottom sheets now use native Android swipe-down dismissal
- Settings now opens to a compact hub with Commute, Appearance, Widget, Data, and About sections instead of one long flat page
- Hidden service demo now previews both cancelled replacement departures and live demo buses on the Map
- Live-departure chips now use the live color consistently, with timing differences kept in the label
- Boarding stop cards now include a subtle street-map texture behind the controls
- TTC data refreshes now run one request at a time with no artificial delay, and refreshed datasets rest for three hours before their buttons can run again
- Timetable spacing is tighter between the stop card, bus filters, and time-of-day sections
- Data refresh no longer calls individual stop-detail endpoints for stop names, reducing TTC rate-limit pressure
- Direction controls now use a FROM / TO card style and toggle destination directly without opening a sheet
- Direction toggles now animate Kojori and Tbilisi swapping places, with the accent color easing into the next route before the rest of the screen updates
- Map route overlays now wait until the Map tab is active before catching up to direction changes made elsewhere
- Timetable bus filter chips now have more breathing room below the stop card
- Timetable entries now use rounded grouped rows with subtle upcoming-time hints
- Live departure status text now avoids repeating "live" and uses shorter drift labels in compact chips
- Direction pills now adapt their width for localized city names while keeping the swap animation consistent
- Georgian start-screen destination cards now avoid clipping display text
- First-install defaults now explicitly start Tbilisi departures at Elene Akhvlediani Street and Kojori departures at Kojori Center
- Sorbet Static now uses the requested lilac and mint route colors for buses 380 and 316

### Fixed

- Departures tab and next-bus highlights now update to the active palette colors after theme changes
- Map theme now refreshes when switching between light and dark mode instead of keeping the previous Google Maps style
- Start screen now follows the selected light or dark theme instead of always using a light background

### Infra

- Changelog entries now collect under `[UNRELEASED]`; the release script renames that section to the release version automatically
- Release builds now bake fresh TTC static data before prebuild so packaged schedules stay current

## v2026.5.13

### Improved

- Live departures now show the scheduled timetable time as a small secondary hint next to the live-adjusted time
- Hidden maintenance tools now live in one Settings admin section, with saved-data diagnostics kept out of the normal Settings flow
- TTC request logs in Settings now use a compact scrollable panel instead of taking over the page
- Russian Settings copy now uses more natural wording for saved data, update status, admin tools, and TTC logs

## v2026.5.9

### New

- App language support for English, Georgian, and Russian, including a Settings language selector, localized app chrome, Georgian TTC labels where supported, Russian known-stop labels, and localized Android widget text

### Improved

- TTC data sync in Settings now shows per-request progress, wait states, and clearer Russian layout while keeping the TTC-friendly 10-second request pacing
- TTC data sync now shows freshness per dataset, with the summary based on the oldest available offline data instead of the newest single update
- Russian and Georgian coverage now includes Settings data/source/legal rows, widget size labels, theme names, live-status badges, compact countdowns, and fallback stop names from English TTC data
- Destination cards now wait for a completed tap instead of triggering as soon as a finger touches down
- All themes now use the swapped Kojori/Tbilisi destination accent colors consistently
- Start screen location copy now makes it clearer that location is a next-launch preference, not another manual destination choice
- Opening after the destination picker now feels snappier: Departures is prepared behind the picker, heavier tabs wait until after selection, and the launch reveal animation is shorter

### Infra

- Release state is now ignored locally so generated `.release-state.json` files do not block release preflight
- Release APK builds now restart Gradle with stable tool paths so stale daemon environments do not break Expo autolinking

## v2026.4.21

### New

- **Start screen** — first-launch destination picker with hand-drawn landmark illustrations (Azeula fortress ruins for Kojori, Sameba Cathedral for Tbilisi); preloads arrivals so the departures screen lands without a spinner
- **Direction pill** — single header control across Departures, Map, and Timetable; tap to switch direction, enable smart detection, or refresh location. Replaces the ambiguous arrow toggle with an explicit "to <destination>" label
- **Add stop from the picker sheet** — reorder sheet now has an "Add another stop" action, so you can add new stops without needing exactly one already
- **TTC data updates** — Settings now has deliberate one-at-a-time refresh controls for timetables, stops, map lines, and stop names, plus a slow weekly refresh when cached data is stale

### Improved

- Map tab now respects the shared direction instead of resetting on every open
- Smart direction rechecks on every launch and foreground instead of riding a 30-min cache; cache (15 min) only seeds the UI instantly while a fresh fetch runs in parallel
- Settings now has a single **On launch** choice: ask every time, use location, or remember the last direction
- TTC data refresh now shows queued/updating/updated states and uses a shorter 10-second gap between safe refresh requests
- Smart direction auto-skips the start screen when it resolves within ~1.8 s of launch; slow or failed detection still falls back to the manual picker
- Android widget now uses `to Kojori` / `to Tbilisi` wording instead of arrow-based direction labels, matching the app UI

### Fixed

- Direction arrow was ambiguous about which side you were going to — dedicated destination picker removes the guesswork
- Smart direction was inverted — detecting you in Tbilisi set the direction *to* Tbilisi instead of suggesting Kojori. Now suggests the opposite side from your location.
- "Checking location" no longer lingers — location detection now falls back within 2 seconds instead of hanging on the loading state

## v2026.4.15

First public release of **Kojoring Time** — a real-time transit companion for Kojori–Tbilisi bus routes 380 and 316.

### New

- **Home screen departures** — next bus card with live countdown, schedule drift indicator, and automatic refresh between API calls
- **Full timetable view** — complete daily schedule for both directions with live overlay highlighting upcoming departures
- **Live map** — real-time vehicle GPS positions on Google Maps with 10-second refresh, directional markers, locate-me button, and interactive route legend chips
- **Android home screen widget** — three size variants (2x2, 2x3, 3x3) with live countdown, scrollable departure list, refresh button, and pin-to-home from Settings
- **Searchable stop picker** — modal stop selector with stop codes, used across home and timetable views
- **Favorites system** — save preferred stops per direction, persisted across sessions and shared with timetable
- **TTC outage detection** — header badge with popover details; distinguishes between offline, rate-limited (520), and API errors
- **Cancelled bus inference** — surfaces likely cancelled departures when live data skips scheduled times
- **Late bus handling** — keeps late buses visible until live data confirms they've passed
- **Offline support** — static TTC schedule and stop data baked into the app; works without network
- **Animated route color palettes** — persistent theme colors per bus route
- **Legal docs** — bundled privacy policy and terms, accessible from Settings with Play Store policy links
- **Zebra-striped polylines** — shared road segments show both routes with zebra pattern instead of overlapping lines
- **Map bounds clamping** — keeps map focused on the Kojori–Tbilisi corridor
- **Elene Akhvlediani stop** — added as actual first Tbilisi departure stop (TTC API omits it)
- **Expanded theme suite** — Night Shift, Ember Punch, Sorbet Static, and Midnight Fig palettes with animated switching
- **Color mode selector** — each palette can now run in Light, Dark, or follow the system setting

### Improved

- Swipeable tab pager with smooth animated highlight following scroll position
- Arrival times formatted as hours + minutes for large values ("3h 53min" instead of "233 min")
- Stop selection stays prominent without dominating the screen
- Departure countdowns tick live between API refreshes
- Timetable refresh throttled to one API call per 30 seconds to avoid rate limits
- Serialized warmup requests prevent TTC rate limiting on startup
- Widget operates fully offline (schedule-only, no API calls from native side)
- Widget preview shows realistic sample data
- Location permission is opt-in, card hidden while status loads
- Settings footer with version, app name, and vibecoded tagline
- Data source internals behind debug unlock for cleaner Settings
- Refresh spinner inside button instead of replacing it
- Compact legal section (3 rows instead of 6)
- Theme switching now animates across app chrome, palette picker, and mode controls
- Departures, Timetable, stop picker, and map overlays now follow the active palette instead of fixed dark colors
- Settings uses modern in-app notice sheets for debug unlock and easter egg messages
- Smart direction now asks for location before enabling and shows a first-run opt-in prompt

### Fixed

- Widget crash on Android 12+ (uses `set()` instead of `setExact()`, no SCHEDULE_EXACT_ALARM needed)
- Widget direction/stop mismatch resolved
- Toggle chips no longer clipped by widget rounded corners
- Google Maps marker clipping while keeping vehicle direction readable
- Stale departures no longer present as next arrivals
- Android switch tint now stays palette-correct instead of falling back to violet
- Google Maps now correctly switches between light and dark styling with app theme mode
- Smart direction now turns itself off when location permission is denied
- Permission and notice modals now respect light mode instead of staying dark

### Infra

- Date-based versioning (`YYYY.M.D`) with automated release script (`bun release`)
- Dynamic version computation in dev via `app.config.ts`; stamped values for production in `app.json`
- Baked static TTC data pipeline (`bun scripts/bake-ttc.ts`)
- Icon generation from SVG source (`bun scripts/generate-icons.ts`)
- ESLint configured via Expo
- Local Gradle path for production APK builds
- EAS-managed versionCode
- App renamed to Kojoring Time with fortress-and-bus icon artwork
