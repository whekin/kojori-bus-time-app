# TTC's limits

What we know about when TTC refuses to answer, what the app measures to learn more, and how to read it.

## What is known

- TTC's API sits behind Cloudflare. Phones ask it directly, all with the same key. The web app asks through our server.
- Our server asked twice a minute (at most 119 times in an hour) from 26 November to 23 December 2026: 56,070 requests. It never got a 429 or a 520. TTC's own failures were rare: 28 times 500, once 521, six times no answer.
- On 23 December at 10:05 the answer went from 200 to 403 between two requests 31 seconds apart, at the same pace as in the weeks before. From then on the server asked only every six hours, and only for positions, so its log does not show whether other questions were refused too.
- An open map asks far more often: positions every 5 s per line and arrivals every 30 s, about 26 requests a minute for 380 and 316. Whatever fails is asked again after 60 s.

Only guesses: that the server was refused because of its address; that there is a limit for one phone or for the key; that 520 has to do with limits at all.

Never try the limits out on TTC: no bursts, no probing. Everything here comes from what the app asks anyway.

## What a phone counts

`src/services/ttc-stats.ts` (pure, tested) and `ttc-stats-store.ts`, per day in Tbilisi, on Android and iPhone only: in a browser our own server answers.

- Requests in all and by kind: positions, arrivals, everything else.
- Answers: 2xx, 403, 429, 520, other 4xx, other 5xx, no answer in time. "Offline" is apart and in no other number: the request failed without any answer, so the phone's network is the likely reason. Should TTC ever cut connections instead of answering, it would show up there. Cancelled requests are not counted, though TTC may have seen them.
- The most requests in any one minute, ten minutes and hour (counted in steps of 5 s).
- In which parts of the day TTC answered anything, and with which status it refused then.
- Up to five refusals a day (403, 429, 503, 520): status, time, requests in the minute, ten minutes and hour before, Retry-After, how many more were refused, and how long until TTC answered again.

A refusal ends when TTC answers the *same kind* of question, as it may refuse one and answer another. If that kind is not asked any more, any answer two minutes later will do. When the app was closed in between, nobody knows when TTC came back; the time is then marked as an upper end (`watched: false`).

The follow service (`modules/bus-follow`) asks without JavaScript. It notes time, kind and result of its last 500 requests, and the app counts them together with its own, in one order. Counters of its own could not tell what came before a refusal, or its length, when the app saw one end and the service the other. Phones with the first build of `kojori-native-11` do not have this part; there only the app's own requests count.

Nothing is written per request: every 45 s and on leaving the app, under 20 KB; the service every five minutes.

## What leaves the phone

Finished days, seven at most, at most once a day (one attempt, whether it works or not), to `POST /v1/ttc-counts`. A day that ended with an open refusal waits one more day for its end. If the server does not answer in time the days are not sent again: it may have counted them, and one lost is better than one counted twice. The switch is the one of the usage count, Settings → About → Privacy; off also deletes what was counted. An example of the whole body: [`ttc-report-example.json`](../src/services/ttc-report-example.json). The server's tests read the same file; change both together.

Why these ranges:

| Range | Chosen because |
| --- | --- |
| In a minute: 0, 1-5, 6-15, 16-30, 31-60, 61+ | no map (and our server's 2), a map with one line (14), with two (26), with more |
| In ten minutes: 0, 1-20, 21-60, 61-150, 151-300, 301+ | the server's 20; a glance; the same maps open for ten minutes |
| In an hour: 0, 1-60, 61-300, 301-900, 901-1800, 1801+ | the server's 120; a map with two lines open for a whole hour is 1,560 |
| Time: up to 2 min, 2-10 min, 10-60 min, 1-6 h, over 6 h | the app asks again after 60 s, so nothing shorter can be told; rounded to minutes, as answers come a little after a whole one; the same for Retry-After, to compare |
| Day: 0-6, then every three hours | enough to see whether others got answers at the same time, too wide to follow somebody |

"0 before a refusal" is a range of its own: it means that the phone's own requests cannot be the reason.

## What the server keeps

Only totals, in `ttc_counts` (backend, `src/ttc-counts.ts`). Few people use the app, so rare combinations are avoided from the start:

- By day: how many phones reported, how many were refused with which status, and how many asked and were refused in which part of the day.
- When a day is more than a week old and can get no more reports, its parts are deleted. They stay only where two or more phones were refused together. Of a phone that was refused alone, its week keeps "one alone, while others got answers" or "nobody else asked". Otherwise a phone refused every day would show when it is used.
- All numbers of requests, times and Retry-After: by week, each in a total of its own.
- Version and platform: by week, and never next to a number. One phone with an old version would otherwise be recognised every day.

What this cannot do: while only one or two phones report in a week, that week's totals are practically theirs. They then tell roughly how many requests were made and how TTC answered, but no place, trip, version or time of day to go with it. Somebody with yesterday's and today's backup of the database could also see what one day added to the week.

## How to read it

On the operations page, "How TTC answers phones" (last four weeks), or for any period in the API container: `bun src/ttc-report.ts 2026-12-28 2027-01-31`. It reads only.

1. **One phone or all.** If in the same part of a day all phones that asked were refused, it is the shared key or a block of the whole app. If one was refused while others got answers, it is not the key.
2. **Was it the number of requests?** Compare what came before a refusal with the most that phones made on days without one. If refusals come at a pace others keep up without trouble, the number is not the reason.
3. **How long.** "Answered again after" was watched by the app. "At the latest after" means that the app was closed, and TTC may have been back much earlier.

It counts phone-days, not people: the server cannot tell whether two days are one phone. Under five phones a day or five refusals the report says itself that nothing follows from it. Whoever switched the count off or has an older version is missing.
