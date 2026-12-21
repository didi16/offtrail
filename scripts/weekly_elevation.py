"""Snapshot weekly elevation gain (+ race markers) from the running dashboard's data.

    pixi run python -I scripts/weekly_elevation.py <running_dir> <user_id> <from> <to> <out.json> [highlight_from "label"]
    e.g. ... ~/workspaces/running 1 2024-06-10 2026-03-22 races/charts/tbt-2026-elevation.json 2026-01-05 "Blue Trail build"

Reads <running_dir>/.cache/users/<id>/garmin_connect/activities.json (all activity types, as the
dashboard's chart does) and <running_dir>/data/users/<id>/milestones.json (shown milestones,
except "Ultra Train" markers). Only weekly totals and race names/dates are written.
"""

import datetime as dt
import json
import sys
from collections import defaultdict
from pathlib import Path


def monday(day: dt.date) -> dt.date:
    return day - dt.timedelta(days=day.weekday())


def main(running_dir, user_id, start, end, out, highlight_from=None, highlight_label=None):
    root = Path(running_dir).expanduser()
    acts = json.loads((root / ".cache/users" / user_id / "garmin_connect/activities.json").read_text())
    milestones = json.loads((root / "data/users" / user_id / "milestones.json").read_text())
    start, end = dt.date.fromisoformat(start), dt.date.fromisoformat(end)

    weeks = defaultdict(float)
    for a in acts:
        day = dt.date.fromisoformat(a["date"][:10])
        if start <= day <= end and a.get("elevation_gain"):
            weeks[monday(day)] += a["elevation_gain"]
    series, w = [], monday(start)
    while w <= end:
        series.append([w.isoformat(), round(weeks.get(w, 0))])
        w += dt.timedelta(days=7)

    races = sorted(
        {(m["date"][:10], m["name"]) for m in milestones
         if m.get("show") and m["name"] != "Ultra Train" and start <= dt.date.fromisoformat(m["date"][:10]) <= end}
    )
    data = {
        "title": "Weekly elevation gain",
        "subtitle": f"All activities · {start:%b %Y} – {end:%b %Y}",
        "weeks": series,
        "races": [{"date": d, "name": n} for d, n in races],
    }
    if highlight_from:
        data["highlight"] = {"from": highlight_from, "label": highlight_label or "Highlighted weeks"}
    Path(out).write_text(json.dumps(data, ensure_ascii=False, indent=1))
    top = max(series, key=lambda s: s[1])
    print(f"{out}: {len(series)} weeks, {len(races)} races, biggest week {top[0]} with {top[1]} m")


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:8]))
