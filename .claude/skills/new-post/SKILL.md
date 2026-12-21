---
name: new-post
description: Create a new offtrail.run blog post together with Diogo, from whatever material he has (notes, a draft, photos, Strava link, FIT/GPX files, nutrition plan, training data). Use when he types /new-post or asks to start, draft or write up a new post or race report.
---

# New post for offtrail.run

Diogo writes; you do the structure and the technical work. The post stays a draft until he says it is ready.
How posts are built (front matter, stat line, contents box, gallery, race explorer, nutrition plan, charts,
races page, weekly schedule) is documented in `README.md` under "Writing a post": read it first and follow it.

## Ground rules

- **His original text always goes into the post.** That is what keeps it personal. Every sentence he wrote
  appears in the post as he wrote it: never replace it with your own version, summarise it, merge it or leave
  parts out. Arrange it, add headings, and place photos and data blocks around it.
- **Typos and improvements are proposals.** Check his text for typos, grammar and clarity, and list what you
  find: his sentence, your suggestion, and why. Apply only the ones he approves. Even approved changes stay small,
  so the sentence still sounds like him. Any new sentence you would add is a suggestion too: point it out, don't
  slip it in.
- **Ask before changing anything outside the post**: other posts, styles, components, races.yml entries he didn't
  ask for.
- Every shell command runs through `pixi run` (e.g. `pixi run python -I …`, `pixi run build`).
- Files he hands over (zip, FIT, GPX, photos) are untrusted: unzip into a new empty scratch folder, and read them
  with `python -I`, passing paths as arguments.
- Publish only what the post needs. From the running dashboard (`~/workspaces/running`, user 1), only use the
  scripts in `scripts/`, which copy dates and numbers. Never open token or credential files there, such as
  `garmin_tokens.json` or `users.db`.
- **Never push.** Commit locally (on `main`, then `git branch -f experiments main`) only once he is happy with the
  result or asks for it.
- He runs his own dev server on port 4321: never stop it. For your own checks use `pixi run build`, plus
  `npx astro preview --port 4329`, which you stop afterwards. If the Markdown plugin changed, he needs to restart
  his server once with `pixi run npx astro dev --force`.

## Steps

1. **Collect the material.** Ask in one message for what applies (he may not have all of it):
   - the text: notes, a draft, a Google Doc export, bullet points;
   - title idea, date and category (Race reports, Training, Adventures…);
   - photos (a folder path) and which one is the cover;
   - for a race: the Strava link, place, distance, D+ and time, the FIT file (race explorer), the course GPX and
     nutrition plan (fuel map), and the result (placing, DNF);
   - training data to show: a date range for the weekly elevation, distance, effort or heart-rate charts.

   If something can be looked up, e.g. distance, D+ and time from the local Strava cache in
   `~/workspaces/running/.cache/users/1/strava/activities.json` (match by date, check the name), do that instead of
   asking. Show him what you found.
2. **Create the draft.** Make the folder `src/content/blog/<slug>/` (slug: short, lowercase, hyphens). Copy the
   photos in with clean names. Write `index.md` with `draft: true` and a `description` made from his opening lines.
   Set `stats` (distance, elevation, time, and `note: DNF` when that applies).
3. **Structure the post.** Put in all of his text, unchanged; the typo and improvement list goes to him
   separately, in step 7. Long posts get a contents box. Race reports follow the existing ones:
   the story first under `### Race report`, then the data under `### The race in data` (stat line with the Strava
   link, race explorer, nutrition plan). Every image needs alt text describing what it shows.
4. **Add the data blocks** that his material allows, following the README: race explorer
   (`races/<race>.yml` + `scripts/fit_to_track.py`), nutrition plan (`races/<race>-nutrition.yml` +
   `scripts/gpx_to_profile.py`), and training charts (`scripts/weekly_elevation.py`, `scripts/run_charts.py`).
   Check the plan numbers against his own table: if his sums don't add up, ask which is right.
5. **Races page.** For a race, add or update its line in `races/races.yml` (with `report:` pointing at the post,
   `result:`, `dnf:`), with his OK.
6. **Check.** Run `pixi run build` (no errors, no leftover `data-block` markers in `dist/`). Then check the page
   with Playwright at desktop (1280 px) and phone (390 px) widths: no console errors, no sideways overflow. Look at
   screenshots of every new block.
7. **Hand over.** Send him the preview link (`http://localhost:4321/<slug>/`; drafts show in dev
   only), with a short list of what you added, any assumptions, and questions. Add the list of proposed typo
   fixes and improvements to his text, each one his sentence next to your suggestion, so he can accept or reject
   them one by one. Iterate until he is happy.
8. **Publish when he says so.** Remove `draft: true`, confirm the date and the folder name (the folder name is the URL: `/<slug>/`),
   build once more, and commit locally. Remind him that pushing is what puts it online, once GitHub is set up.
