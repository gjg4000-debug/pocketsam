# Pocket SAM

A field logger for chemical feed and biofilter readings, organized by county/city and site.
Works offline. Each person's data stays on their own device.

**Open the app:** https://gjg4000-debug.github.io/pocketsam/

## Install it like an app

- **iPhone:** open the link in **Safari** → Share → **Add to Home Screen**. Always open it from that icon.
- **Android:** open the link in **Chrome** → ⋮ → **Add to Home screen** (or **Install app**).
- **Windows:** open the link in **Edge** → ⋯ → **Apps** → **Install this site as an app**.

## What it does

- Pick a county/city, then a site. Each site keeps its current settings.
- **CHEM FEED GPD** = (Pump1 mL/min × 60 × Pump1 hrs + Pump2 mL/min × 60 × Pump2 hrs) ÷ 3785.41. A blank timer counts as 24 hrs.
- **Sample Point:** pH, temperature °C, total sulfide (mg/L), H2S (ppm), nitrate residual (mg/L), peroxide residual (mg/L). No calculations.
- **Airflow:** duct diameter (inches) and FPM give CFM = FPM × π × (diameter ÷ 12)² ÷ 4.
- **Nutrient pump:** max GPH × speed % × stroke % × run time = gal/day, where run time per day = 24 hrs × ON seconds ÷ (ON seconds + OFF minutes × 60). Also shows days until the nutrient tank is empty.
- **SAVE** stores the site's numbers and keeps a dated copy for **HISTORY** (one per date; saving again the same day updates it).
- **EXPORT BACKUP / IMPORT** share sites between phones (same file format as the Android app). Import merges readings by date: same site and date = the imported reading replaces yours; other dates are kept.
- **Complete** checkbox: check it and tap CONFIRM (or SAVE), and the site shows green with ✓ in the site list for the rest of the month. Every site goes back to black on the 1st. Complete marks travel with backup files.
- **Site lists:** IMPORT also takes a plain text or CSV list of sites (`County, Site` per line, or a `County:` heading line followed by site names). It only adds sites that are missing. Site lists stay on the phone; nothing is uploaded.
- **EXPORT CSV** gives one row per reading for Excel or Google Sheets.

## Sharing with a Google Sheet (REFRESH)

Everyone's SAVE / CONFIRM goes to one Google Sheet, and REFRESH pulls in everyone's latest.
Setup is done once by the Sheet owner: make a Google Sheet, open Extensions -> Apps Script,
paste in `sync/Code.gs`, change the password on the first line, then Deploy -> New deployment ->
Web app (Execute as: Me, Who has access: Anyone). Each phone taps REFRESH once and enters that
link and the password. The link and password are never stored on GitHub.

## Files

- `index.html` – the whole app
- `manifest.webmanifest`, `sw.js`, `icon-*.png` – home-screen install and offline support
- `sync/Code.gs` – the Google Sheet script used by REFRESH
- `android/MainActivity.kt` – older Android Studio version (no longer updated)

## Handoff: keeping Pocket SAM going

- **What it is:** one web page (`index.html`) for logging pump feed, readings and spare parts by county and site. It works on a phone and keeps everything on the phone first.
- **Team sharing:** optional. Readings go to a Google Sheet through `sync/Code.gs`. The Sheet owner sets the sync up once and gives each person the link and passcode in person. Never post those anywhere public.
- **Rules we've followed:** changes go on a preview branch first and only go to main once the owner says so. Don't change old saved data formats without a plan for existing readings.
- **Where things are kept:** code and docs in this repo. Private setup details (sheet location, passcodes, deploy steps) are kept outside the repo, by the owner.
- **If you take this over:** start by reading this README and the comments at the top of `index.html` and `sync/Code.gs`, then test on a demo county before touching real sites.
