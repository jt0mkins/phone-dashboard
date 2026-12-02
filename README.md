# Phone dashboard

An always-on pixel-art / 8-bit dashboard for a Galaxy A24 in landscape. Vite + TypeScript, no framework.
Fonts (bundled, work offline): Press Start 2P and VT323, both SIL Open Font License.

**Live:** <https://jt0mkins.github.io/phone-dashboard/>

## Install on the phone
1. Open the live link in **Chrome** on the phone.
2. Menu (⋮) → **Install app** (or **Add to Home screen** → Install).
3. Open it from the new pixel-huntaway icon: it runs full-screen in landscape and starts even with no Wi-Fi.

Updates: push to `main` and GitHub Actions rebuilds and publishes the site (about a minute).
The app picks up the new version the next time it's opened with a connection.
For kiosk use, Fully Kiosk Browser can use the live link as its start URL instead.

Note: everything the app stores on the phone (to-dos, reminders, keys, Spotify login) belongs to
the address `jt0mkins.github.io`, which your other GitHub Pages sites share. Don't add third-party
scripts to those sites.

## Run locally
```
npm install
npm run dev        # serves HTTPS on your LAN; open the "Network" URL on the phone
npm run build      # production build in dist/
node scripts/make-icons.mjs   # regenerate the app icons
```

## Config
`public/config.example.json` is used unless `public/config.json` exists (git-ignored).
Both are **served publicly** once hosted, so they must hold nothing personal.
Personal data (birthdays, bills, calendar) arrives in later stages via the private
Apps Script or a setup screen stored only on the phone.

Events: add more to `events`; the soonest one today or later is shown, and a past
event drops off the day after.

The dev server uses a self-signed certificate (the phone's location only works over HTTPS).
The first time, the phone warns about it: tap Advanced → Proceed. In Fully Kiosk, turn on
Advanced Web Settings → Ignore SSL Errors while testing. The hosted version will have a real certificate.

## Location
With `location.useDevice` (default on), weather, sun and UV follow the phone's position.
Allow location when asked (in Fully Kiosk: Web Content Settings → Enable Geolocation Access,
and grant Android's location permission to Fully). The position is rounded to ~1 km and kept only
on the phone. If it's refused or unavailable, `location.latitude/longitude` are used and the
weather card's status line says why. The swim spot is always `activities.swimSpot`.

## Screens
1. Clock, weather, countdown, sun, UV. Under the date: alerts (felt quake, aurora), next calendar
   event, things due, a running Pomodoro, now playing. A pixel huntaway lives here too (see below).
2. Today's calendar, email, shared shopping list. **Setup** connects Google:
   see [apps-script/README.md](apps-script/README.md), including the security trade-offs.
3. What to wear, and ride / run / swim.
4. Top 3 to-do and Pomodoro timer.
5. Spotify: big pixelated cover art, track, device, progress and controls.
6. Coming up (bin day, rent, bills), birthdays, cafe of the week.
7. Sky & earth: felt quakes near you (GeoNet) and the aurora outlook (NOAA Kp + your cloud forecast).

The dashboard returns to screen 1 after `returnToMainSeconds` without a touch,
but never while you are typing a to-do. A running Pomodoro shows on screen 1 under the date.

- **What to wear**: layers come from the coldest "feels like" temperature in the next `wear.hours`;
  after sunset it plans for tomorrow's daylight. Rain, wind, UV and big temperature swings add extras.
- **Good day for…**: checks the daylight hours left today (or tomorrow) against `activities.*`
  thresholds and shows the first good window, or the most common reason there isn't one.
  A threshold left out of your config is not checked.
  Swim also uses the Open-Meteo Marine API (sea temperature, waves). It is a comfort guide,
  **not a safety check**, and its ~8 km grid reports open-water waves even at a sheltered beach.
- **To-do and Pomodoro** are stored only on this phone (localStorage). Ticked to-dos drop off the
  next day. The Pomodoro chime needs one tap on Start first (browser audio rule).

- **Reminders and birthdays** are personal, so they are kept only on the phone, never in config
  (config is publicly readable once hosted) and never in git. On screen 6 tap **Edit** and paste
  your list; `personal.example.json` shows the format:
  - reminder: `name`, `start` (first date, YYYY-MM-DD), optional `every` + `unit`
    (day/week/month/year; leave out for a one-off), `leadDays` (default 1), `note` (e.g. "$420").
    Monthly on the 31st falls on the last day of shorter months.
  - birthday: `name`, `date` as `MM-DD`, or `YYYY-MM-DD` to show the age they turn.
  Anything due within its `leadDays` also shows in amber under the date on screen 1 (including at night).
- **Cafe of the week**: `cafes` in config, one per week, changing each Monday.

## The dog
A small pixel huntaway walks along the top of the bottom panels, sits and wags, naps now and then,
and sleeps under the clock at night. Tap it for a woof. It barks (with a speech bubble) 5 minutes
before a calendar event, when rain is due within the hour, when a Pomodoro phase ends, for a felt
quake, and when the aurora might be visible.

## Quakes and aurora
- **Quakes**: GeoNet's felt quakes (MMI 3+) within `quakes.radiusKm` over `quakes.days`, plus the
  biggest in NZ. A quake felt near you (MMI 4+) or M5+ anywhere in the last 30 min shows on screen 1,
  and a very fresh one gives the screen a little shake. Data: GeoNet (GNS Science), CC BY 3.0 NZ.
- **Aurora**: NOAA SWPC's planetary Kp now and its 3-day forecast, combined with darkness and cloud
  cover for tonight. Kp is global, so it's a rough guide: `aurora.cameraKp` / `eyeKp` set what's
  visible from your spot (defaults suit Canterbury; lower them for Otago/Southland).

## Spotify
Needs **Spotify Premium** on the account that owns the Spotify app: since February 2026,
development-mode apps only work for Premium owners (and up to 5 allow-listed users).

1. <https://developer.spotify.com/dashboard> → Create app. Tick **Web API**.
2. On the phone, screen 5 → **Connect**. It shows the exact Redirect URI to add to the app
   (must match character for character, including the trailing `/`).
3. Paste the app's **Client ID** (not a secret; or put it in config as `spotify.clientId`) → Connect,
   then log in to Spotify. In Fully Kiosk, log in with email and password: Google/Apple sign-in
   buttons are often blocked inside embedded browsers.

Uses Authorization Code with PKCE (no client secret). Tokens stay on the phone. Spotify ends the
login 6 months after you connect; the card shows the date, and **Reconnect** appears when needed.
Spotify only accepts HTTPS redirect addresses; its docs don't say whether a home-network IP like
the dev URL is accepted. If it's refused, connect from the hosted HTTPS address instead.

## Testing
- `?screen=3` opens on screen 3.
- `?night=1` / `?night=0` forces night or day mode.
- Night mode: only a dim amber clock; tap to see everything for `peekSeconds`.
- Every widget shows `updated HH:MM`, or `offline · last HH:MM` in amber when stale.
  Weather is cached on the phone, so it survives a reload with no Wi-Fi.

## Fully Kiosk Browser (recommended)
- Start URL: the hosted (HTTPS) URL, or the dev URL while testing.
- Keep screen on; launch on boot; screen orientation: landscape.
- Optional: Advanced Web Settings → Enable JavaScript Interface (PLUS licence)
  lets night mode lower the real backlight (`night.brightness` in config).
- Android: Settings → Battery → Protect battery (stops charging at 80-85%).

Weather data by [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0).
