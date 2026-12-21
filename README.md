# offtrail.run

Static rebuild of offtrail.run (formerly WordPress.com), built with [Astro](https://astro.build) and meant for GitHub Pages.

## Commands

| Command | What it does |
| --- | --- |
| `pixi install && pixi run install` | Set up Node.js/Python and install npm packages |
| `pixi run dev` | Local preview at http://localhost:4321 with live reload |
| `pixi run build` | Build the static site into `dist/` |
| `pixi run preview` | Serve the built `dist/` locally |
| `pixi run export-wordpress` | Re-import everything from WordPress (**overwrites** `src/content/blog` and `src/content/pages`, including all hand edits made since the import: the Markdown is now the source of truth) |

## Writing a post

Create `src/content/blog/<slug>/index.md` with the images in the same folder:

```markdown
---
title: My next race
date: 2027-03-01
description: One or two sentences for the post list and link previews.
categories: [Race reports]
tags: [ultra, trail running]
cover: ./cover.jpg
draft: true   # visible in `pixi run dev`, left out of the build
---

Text… ![Alt text](./photo.jpg)

<div class="gallery">

![](./a.jpg)

![](./b.jpg)

</div>
```

Conventions that get special styling:

- **Race stats line**: a paragraph like `📍 Place | 🏃 42km | ⛰️ 1200m | ⏱️ 4h 10m [View on Strava](https://…)`
  (or `🏨 Hotel …` for multi-day trips) is turned into a stat strip at build time.
- **Contents box**: a nested list of `[Section](#section)` links inside `<nav class="toc">` (copy one from a post).
  On long posts it also powers the floating "Contents" button.
- **Photo descriptions**: write what the photo shows in the `![…]` part; screen readers and Google use it.
- Links to other websites open in a new tab automatically.
- **Race explorer** (interactive map, elevation profile, plan vs reality): write the plan in `races/<race>.yml`
  (copy `races/utsf-2026.yml`), then run
  `pixi run python -I scripts/fit_to_track.py races/<race>.yml /path/to/activity.fit`
  and put `<div class="race-explorer" data-track="/tracks/<race>.json"></div>` in the post.
  Only distance, position, altitude, time and heart rate are published; the FIT file itself is not.
- **Trip map** (multi-day trips: each day's recorded route in its own colour, with a day list): list the days in
  `races/trips/<trip>.yml` (copy `races/trips/gr132.yml`: title, Strava activity id, colour), then run
  `pixi run python -I scripts/trip_from_strava.py races/trips/<trip>.yml public/tracks/<trip>.json` and put
  `<div class="trip-map" data-trip="/tracks/<trip>.json"></div>` in the post. Routes come from the Strava cache of the
  running dashboard (simplified recorded route, distance, climb and time only).
- **Nutrition plan** (fuel map on the course profile + full table): copy `races/omd-2026-nutrition.yml`
  to `races/<race>-nutrition.yml` and fill in your aid stations and fuel, make the profile from the course GPX with
  `pixi run python -I scripts/gpx_to_profile.py "/path/to/course.gpx" races/profiles/<race>.json <plan km>`,
  and put a paragraph reading exactly `[nutrition-plan: <race>]` in the post. Changes to the plan show up on the next page load.
- **Weekly elevation chart** (bars per week with race markers): snapshot the data from the running dashboard with
  `pixi run python -I scripts/weekly_elevation.py ~/workspaces/running 1 <from> <to> races/charts/<name>-elevation.json [<highlight from> "<label>"]`
  and put a paragraph reading exactly `[elevation-chart: <name>]` in the post. Only weekly totals and race names are copied.
- **Training charts from the dashboard** (per-run effort, feel, heart rate vs pace, and weekly distance):
  `pixi run python -I scripts/run_charts.py ~/workspaces/running 1 <from> <to> <name>`, then in a post
  `[run-chart: <name> rpe]`, `[run-chart: <name> feel]`, `[run-chart: <name> hr-pace]` or `[weekly-chart: <name>-distance]`.
- **Course charts** (course profile from the watch, in the nutrition plan's style): write `races/<race>-course.yml`
  (copy `races/schnalstal-vk-2026-course.yml`), make the profile with
  `pixi run python -I scripts/gpx_to_profile.py public/tracks/<race>.json races/profiles/<race>.json`, and put a paragraph
  reading exactly `[course-plan: <race> treadmill]` (a treadmill simulation of the course: its climb over the real
  profile, the incline of each section and the table; the build checks the durations add up) or
  `[course-plan: <race> pacing]` (the profile split into the blocks of a pacing plan, with key numbers) in the post.
- **Races page** (`/races/`): edit `races/races.yml` by hand. Past races need date, name, km, D+, elapsed time and the
  Strava activity id; add `report:` to link a post, `result:` for a badge, `dnf: true`. Upcoming races go under
  `upcoming:` and move off the list by themselves once their date has passed (add them to `past:` with the result).
- **Weekly training schedule**: copy the `<figure class="week-plan">` block from the Tenerife Blue Trail post;
  `wp-key` marks a key session, `wp-easy` an easy one, `wp-rest` a rest day.

It is published at `/<slug>/` (the folder name), so pick a short, readable folder name that is not already a page (`about`, `races`…). The six posts that came from WordPress also keep their old `/YYYY/MM/DD/<slug>/` address as a redirect (listed in `astro.config.mjs`). Use `index.mdx` instead
when a post needs interactive components (charts, maps).

## Deploying (not set up yet)

`.github/workflows/deploy.yml` builds and publishes on every push to `main`. In the GitHub repo:
Settings → Pages → Source: **GitHub Actions**. `public/CNAME` already contains `offtrail.run`; point the
domain's DNS at GitHub Pages only once the new site is live.
