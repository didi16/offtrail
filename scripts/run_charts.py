"""Snapshot per-run training data (effort, feel, heart rate, pace) and weekly distance from the running dashboard.

    pixi run python -I scripts/run_charts.py <running_dir> <user_id> <from> <to> <name>
    e.g. ... ~/workspaces/running 1 2024-06-10 2024-12-15 training-2024

Writes races/charts/<name>-runs.json (one entry per run, used by [run-chart: <name> rpe|feel|hr-pace]) and
races/charts/<name>-distance.json (weekly km, used by [weekly-chart: <name>-distance]).
Running activities only (running, treadmill, trail, ultra), as in the dashboard's charts. Race markers come from
milestones.json (shown ones, except "Ultra Train"). Only dates and the numbers above are copied: no names,
locations or routes.
"""

import datetime as dt
import json
import sys
from collections import defaultdict
from pathlib import Path


def monday(day):
    return day - dt.timedelta(days=day.weekday())


def main(running_dir, user_id, start, end, name):
    root = Path(running_dir).expanduser()
    acts = json.loads((root / ".cache/users" / user_id / "garmin_connect/activities.json").read_text())
    milestones = json.loads((root / "data/users" / user_id / "milestones.json").read_text())
    start, end = dt.date.fromisoformat(start), dt.date.fromisoformat(end)

    runs, weeks = [], defaultdict(float)
    for a in sorted(acts, key=lambda a: a["date"]):
        day = dt.date.fromisoformat(a["date"][:10])
        if not (start <= day <= end) or "run" not in (a.get("activity_type") or ""):
            continue
        weeks[monday(day)] += a.get("distance_km") or 0
        pace = a.get("pace_min_per_km")
        runs.append({
            "date": a["date"][:10],
            "km": round(a.get("distance_km") or 0, 1),
            "rpe": a.get("workout_rpe"),
            "feel": a.get("workout_feel"),
            "hr": round(a["avg_hr"]) if a.get("avg_hr") else None,
            "pace": round(pace * 60) if pace and pace < 15 else None,  # seconds per km
        })
    series, w = [], monday(start)
    while w <= end:
        series.append([w.isoformat(), round(weeks.get(w, 0), 1)])
        w += dt.timedelta(days=7)
    races = sorted({(m["date"][:10], m["name"]) for m in milestones
                    if m.get("show") and m["name"] != "Ultra Train" and start <= dt.date.fromisoformat(m["date"][:10]) <= end})
    races = [{"date": d, "name": n} for d, n in races]

    out = Path("races/charts")
    (out / f"{name}-runs.json").write_text(json.dumps({"from": start.isoformat(), "to": end.isoformat(), "runs": runs, "races": races}, indent=1))
    (out / f"{name}-distance.json").write_text(json.dumps({
        "title": "Weekly distance", "subtitle": "Total running distance per week", "unit": "km",
        "weeks": series, "races": races}, indent=1))
    print(f"{name}: {len(runs)} runs, {len(series)} weeks, races {[r['name'] for r in races]}")


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:6]))
