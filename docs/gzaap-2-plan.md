# Gzaap 2.0 plan

Branch `feat/gzaap-2`. Started 2026-12-12. Ships as one big release together with everything unreleased on `main` since v2026.9.23. "2.0" is the public name; version numbers stay date-based.

The artwork style is approved (2026-12-12): real map data rendered as a flat-shaded miniature. How it is made: [scene.md](agents/scene.md).

## Decided

- The boarding-stop map on Departures becomes an illustrated miniature of the real place. The rider recognises a stop by where it is, not by its name.
- **Our map for every route** (2026-12-12): the picture covers all TTC stops. Only a trip with a stop off the picture would get the street map.
- Most of the sharp tiles are not in the app: it downloads them from gzaap.whekin.dev/map, next to the web app (2026-12-12). The whole city in softer detail, and 380/316 in full detail, ship inside.
- One look replaces the four palettes: light, dark (evening) and New Year. *Changed 2026-12-25:* the beige was not liked as the default, so there are six themes with a pattern each, `mist` first; the old look stays as `hillside`.
- **Material You** (2026-12-13): on Android 12+ the rider can pick "Phone" colours in Settings. Backgrounds, cards, borders, text and the accent come from the wallpaper; the map, route, live, warning and error colours stay ours. Off by default.
- **One screen for buses and map** (2026-12-13): the map fills the Buses tab and the departures lie over it on a sheet; the Map tab is gone. Riders who need directions get a button that opens the stop in Google Maps.
- **Landmarks stay at their true positions.** Far ones (Azeula, Udzo, the TV tower) are small discoveries for whoever scrolls there.
- No more HTML demos. Iterate in the app; judge artwork from rendered stills.
- Stop names, first match wins: the rider's own name, our landmark name, the TTC name.
- Browsing the scene never changes the departures. Only confirming a stop does.
- Dragging does not change the stop being looked at either (2026-12-12): only a tap or the arrows do.

## Defaults, open to change

- **Artwork is made at build time.** A script in this repo builds the scene from map data (streets, river, building footprints, forest, hills) plus hand-made landmarks, and exports image tiles. No new native library, same result on Android, iOS and web. Measured size: 10.1 MB for the day version, 7.3 MB for evening, as AVIF.
- **The scene is drawn as a 3D model at build time**, with flat, illustrated shading. Evening and winter are then new lighting and snow on the same model, not redrawn art.
- **Drawn live on top:** route line, pins, buses, snow, lights. Reduced motion turns movement off.
- **Buses and stops are models too**, lit by the same sun: the Isuzu Novociti Life in Tbilisi green, the blue Ford Transit for minibus routes, and one family of signs, big for the rider's stop and small for the others (a separate shelter looked clumsy and went, 2026-12-12). The line's number and colour are on a tag under the bus, clear of the sign it stands at.
- **Positions are true to the map.** Landmarks are enlarged, never moved. Buses and pins use the same projection as the tiles, so they always line up.
- **The arrows** follow the route. 380 and 316 share their first 42 stops out of Tbilisi and split after Bakradze Street; only there does the rider choose a branch. With 56 stops on 380, dragging and tapping is the fast way to skip ahead.
- **Confirming a stop that is not saved** adds it to the trip's saved stops.
- **"Closest stop"** is one button. It moves the scene there and still asks to confirm.
- **New Year mode** is a switch in Settings, offered from mid-December to mid-January.

## Places to show

Positions from OpenStreetMap; handmade models in `scripts/miniature/landmarks.js`.

- Tbilisi: Liberty Square, Public Service Hall with its car park, flower market, Baratashvili Bridge, Bridge of Peace, Mother of Georgia, Narikala, churches.
- Mtatsminda: TV tower, the park with its big wheel, funicular, carousels and Wishing Tree.
- On the hill: Lost Hut, viewpoints and mapped paths. A trail network from the owner's GPX files comes later.
- Kojori: fountain square, entry monument, Dormition monastery, Bioli, Udzo monastery with its wall, Azeula fortress, 1921 memorial.
- Kiketi: Kiketi Farm.
- **Road types matter.** The rider finds the stop by where the side road leaves the main one (Baratashvili Street and Iunkerta Street), so main roads, through streets and lanes keep clearly different widths.
- Forest is planted only where the map has it, not as filler.

## Steps

1. **Artwork test.** Done, style approved.
2. **Scene in the app.** Tiles, drag, pins, confirm and live buses on Departures, place names, callouts and directions in Google Maps. Since 2026-12-13 all of it on one screen with the departures on a sheet. Built; open: the owner's check on a real phone (smooth, lines up with the streets).
3. **Departures redesign.** Stop, next bus, "stops away" and later buses around the scene. All existing states keep working: first stop, no live data, not confirmed, last bus, next day, offline, large text, three languages, tablet and desktop. Built; open: `couldArriveIn` against real buses on busy routes.
4. **Stop names.** Built: `src/i18n/stop-name-table.ts` has landmark names and TTC's names for 380 and 316 in three languages, a tap on the stop's name on Departures renames it, and every screen and widget shows the result.
5. **Full artwork.** Built: the whole city, evening, and winter by day and night with New Year lights. Snow starts at a height the rider picks, because Kojori and Tabakhmela often have it when Tbilisi does not.
6. **Rest of the app.** Start screen done (2026-12-13: each trip card opens on a still of its boarding stop, `StopStill`). Timetable done (2026-12-13: the stop as a `StopStill` under the trip's name, stop chips, hour grid with rounded minute chips). Settings done (2026-12-13: one grouped list of sections, sentence-case headings, no rails, mono or serif). Trip editor, stop selector, stop map picker and date picker done (2026-12-13: `RouteTag` chips, rounded headings, filled soft controls). Map and tab bar were already in the new look. The old palettes are gone. The new logo is in (icons, splash, start screen, website). The website is in the new look (2026-12-13: HILLSIDE colours, rounded headings, share picture `site/img/og.png` from `bun scripts/site-og.ts`); its app screenshots in `site/img/screens/` are retaken in the new look (2026-12-13). Android widget done in code (2026-12-13), to check on a device: the trip's pill wears the trip's colour, as its card in the app (`tripAccentIndex`, `pill` in the snapshot), the picker preview and the Android 11 fallback use HILLSIDE colours (Android 12+ surfaces stay Material You), and colours go to RemoteViews as resources or day/night pairs so the launcher switches them with the phone's theme (Android 11 and earlier: route colours follow at the next minute's refresh).
7. **Release.** Device checks, store and website screenshots (`site/img/screens/` still show the separate Map tab) and texts, changelog, `bun release`.

## Risks

- Artwork quality decides whether this works, so it comes first.
- Memory on older Android phones: load only the tiles near the view.
- OpenStreetMap data needs visible credit. The height data (Mapzen Terrain Tiles, SRTM) asks for credit too: add it to Settings → About.
- Kojori has a 380 loop that passes some streets twice; the scene must show which direction a stop serves.
