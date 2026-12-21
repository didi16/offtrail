"""Build a multi-day trip map track from recorded Strava activities in the running dashboard's cache.

    pixi run python -I scripts/trip_from_strava.py races/trips/<trip>.yml public/tracks/<trip>.json [<running_dir>]

For each day in the YAML, use the activity given by `strava:` (an id), or else the hike or run that starts on
`date:` and covers the most distance. Writes, per day: title, colour, anchor, Strava id, km, D+, moving time and
the recorded route (Strava's summary polyline, a point every ~50-80 m). Nothing else from the cache is copied.
"""

import json
import sys
from pathlib import Path

import yaml


def decode_polyline(s):
    pts, i, lat, lon = [], 0, 0, 0
    while i < len(s):
        for k in range(2):
            shift = res = 0
            while True:
                b = ord(s[i]) - 63
                i += 1
                res |= (b & 0x1F) << shift
                shift += 5
                if b < 0x20:
                    break
            d = ~(res >> 1) if res & 1 else res >> 1
            if k == 0:
                lat += d
            else:
                lon += d
        pts.append([round(lat / 1e5, 5), round(lon / 1e5, 5)])
    return pts


def main(trip_file, out, running_dir="~/workspaces/running"):
    trip = yaml.safe_load(Path(trip_file).read_text())
    cache = Path(running_dir).expanduser() / ".cache/users/1/strava/activities.json"
    acts = json.loads(cache.read_text())
    by_id = {a["activity_id"]: a for a in acts}
    days = []
    for n, d in enumerate(trip["days"], 1):
        if d.get("strava"):
            a = by_id[d["strava"]]
        else:
            same_day = [a for a in acts if a["date"][:10] == str(d["date"]) and a.get("summary_polyline")
                        and (a.get("activity_type") or "").lower() in ("hike", "walk", "run", "trailrun")]
            a = max(same_day, key=lambda a: a["distance_km"] or 0)
        minutes = int(a["duration_min"])  # whole minutes, as Strava and Garmin show it
        days.append({
            "day": n, "title": d["title"], "anchor": d.get("anchor"), "color": d["color"], "date": str(d["date"]),
            "strava": a["activity_id"], "km": round(a["distance_km"], 1), "dplus": round(a["elevation_gain"] or 0),
            "time": f"{minutes // 60}h {minutes % 60:02d}m", "route": decode_polyline(a["summary_polyline"]),
        })
        print(f"day {n}: {a['name']} ({a['activity_id']}) {a['distance_km']:.1f} km, {len(days[-1]['route'])} points")
    data = {"name": trip["name"], "days": days,
            "total": {"km": round(sum(d["km"] for d in days), 1), "dplus": sum(d["dplus"] for d in days), "days": len(days)}}
    Path(out).write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    print(f"{out}: {data['total']}")


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:4]))
