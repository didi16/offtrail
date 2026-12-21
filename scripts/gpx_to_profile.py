"""Turn a course GPX into the elevation profile the nutrition plan draws.

    pixi run python -I scripts/gpx_to_profile.py "/path/to/course.gpx" races/profiles/<race>.json [plan_km]

Instead of a GPX you can pass a race-explorer track (public/tracks/<race>.json, from
fit_to_track.py), e.g. when you finished the race and have no separate course file.

Keeps only [km, elevation] every 100 m (no coordinates). If plan_km is given, distances are
stretched to it so the aid stations from the plan land in the right place on the profile.
"""

import json
import math
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

STEP_KM = 0.1


def haversine(a, b):
    r = 6371000
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    dp, dl = p2 - p1, math.radians(b[1] - a[1])
    return 2 * r * math.asin(math.sqrt(math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2))


def read_track_json(path):
    """[km, lat, lon, ele, ...] points from fit_to_track.py -> (distances, elevations)."""
    track = json.loads(Path(path).read_text())["track"]
    track = [t for t in track if t[3] is not None]
    return [t[0] for t in track], [(None, None, t[3]) for t in track]


def main(gpx, out, plan_km=None):
    if gpx.endswith(".json"):
        dist, pts = read_track_json(gpx)
        return write(dist, pts, out, plan_km)
    root = ET.parse(gpx).getroot()
    ns = {"g": root.tag.split("}")[0].strip("{")}
    pts = []
    for p in root.iterfind(".//g:trkpt", ns):
        ele = p.findtext("g:ele", namespaces=ns)
        if ele is not None:
            pts.append((float(p.get("lat")), float(p.get("lon")), float(ele)))
    dist = [0.0]
    for i in range(1, len(pts)):
        dist.append(dist[-1] + haversine(pts[i - 1], pts[i]) / 1000)
    return write(dist, pts, out, plan_km)


def write(dist, pts, out, plan_km):
    scale = float(plan_km) / dist[-1] if plan_km else 1.0
    profile, next_km, bucket = [], 0.0, []
    for d, p in zip(dist, pts):
        bucket.append(p[2])
        if d * scale >= next_km:
            profile.append([round(d * scale, 2), round(sorted(bucket)[len(bucket) // 2])])
            bucket, next_km = [], next_km + STEP_KM
    profile.append([round(dist[-1] * scale, 2), round(pts[-1][2])])
    Path(out).write_text(json.dumps(profile, separators=(",", ":")))
    print(f"{out}: {len(profile)} points, {dist[-1]:.1f} km in the GPX" + (f", stretched to {plan_km} km" if plan_km else "")
          + f", {min(e for _, e in profile)}–{max(e for _, e in profile)} m")


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:4]))
