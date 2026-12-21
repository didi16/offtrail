"""Turn a race's FIT file into the small JSON the Race explorer reads.

    pixi run python -I scripts/fit_to_track.py races/utsf-2026.yml /path/to/activity.fit

Only what the page needs is kept: distance, position, altitude, elapsed time and heart rate,
every ~50 m. Device serials, the Garmin user profile and everything else stay in the FIT file,
which is never published.

Aid-station arrivals are found from the data: the plan's km are scaled to the measured
distance, and the stop (speed ~0 for 90 s+) nearest to that point is taken as the visit.
Stations with no stop (ran straight through) use the time the scaled km was passed.

For a DNF, mark the last entry `dnf: true` (with the km where you stopped and the planned time
there). The plan is then not scaled, and the track is cut where that last stop began, so time
spent waiting afterwards (e.g. at the ambulance) is left out.

Without a plan, leave `planned` out (e.g. only a finish entry): the page then shows the map,
profile, pace and heart rate, without the plan-vs-reality section.
"""

import json
import statistics
import sys
from pathlib import Path

import fitdecode
import yaml

STEP_KM = 0.05
STOP_SPEED = 0.3  # m/s
STOP_MIN_S = 90


def read_records(path):
    rows = []
    with fitdecode.FitReader(path) as fit:
        for frame in fit:
            if not (isinstance(frame, fitdecode.FitDataMessage) and frame.name == "record"):
                continue
            r = {f.name: f.value for f in frame.fields}
            if r.get("distance") is None or r.get("position_lat") is None:
                continue
            rows.append({
                "t": r["timestamp"],
                "km": r["distance"] / 1000,
                "lat": r["position_lat"] * 180 / 2**31,
                "lon": r["position_long"] * 180 / 2**31,
                "ele": r.get("enhanced_altitude"),
                "hr": r.get("heart_rate"),
                "v": r.get("enhanced_speed") or 0,
            })
    t0 = rows[0]["t"]
    for r in rows:
        r["s"] = (r["t"] - t0).total_seconds()
    return rows


def downsample(rows):
    """One point per STEP_KM: median altitude and mean heart rate over the stretch."""
    out, bucket, next_km = [], [], 0.0
    for r in rows:
        bucket.append(r)
        if r["km"] >= next_km:
            eles = [b["ele"] for b in bucket if b["ele"] is not None]
            hrs = [b["hr"] for b in bucket if b["hr"]]
            out.append([
                round(r["km"], 3), round(r["lat"], 5), round(r["lon"], 5),
                round(statistics.median(eles)) if eles else None,
                int(r["s"]), round(sum(hrs) / len(hrs)) if hrs else None,
            ])
            bucket, next_km = [], next_km + STEP_KM
    last = rows[-1]
    if out[-1][4] != int(last["s"]):
        out.append([round(last["km"], 3), round(last["lat"], 5), round(last["lon"], 5), round(last["ele"]), int(last["s"]), last["hr"]])
    return out


def find_stops(rows):
    stops, start = [], None
    for i, r in enumerate(rows):
        # No GPS for a while (e.g. inside an aid-station tent) without covering ground also counts.
        if i and r["s"] - rows[i - 1]["s"] >= STOP_MIN_S and r["km"] - rows[i - 1]["km"] < 0.2:
            stops.append((rows[i - 1], r))
        if r["v"] < STOP_SPEED:
            start = i if start is None else start
            continue
        if start is not None and rows[i - 1]["s"] - rows[start]["s"] >= STOP_MIN_S:
            stops.append((rows[start], rows[i - 1]))
        start = None
    return sorted(stops, key=lambda st: st[0]["s"])


def to_seconds(hms):
    parts = [int(x) for x in str(hms).split(":")] + [0]
    return parts[0] * 3600 + parts[1] * 60 + parts[2]


def match_aid_stations(plan, rows, stops):
    dnf = plan["aid_stations"][-1].get("dnf", False)
    scale = 1 if dnf else rows[-1]["km"] / plan["plan_distance_km"]
    result, prev_km = [], 0.0
    for st in plan["aid_stations"]:
        expected = st["km"] * scale
        if st.get("finish"):
            arrive = leave = rows[-1]
        elif st.get("dnf"):
            near = [s for s in stops if s[0]["km"] >= expected - 2 and s[0]["km"] > prev_km]
            arrive = leave = near[0][0] if near else rows[-1]
        else:
            # Stops within the window around the expected point; a cluster of short stops counts as one visit.
            near = [s for s in stops if expected - 2 <= s[0]["km"] <= expected + 3 and s[0]["km"] > prev_km]
            if near:
                first = min(near, key=lambda s: abs(s[0]["km"] - expected))
                cluster = [s for s in near if abs(s[0]["km"] - first[0]["km"]) <= 1.0]
                arrive, leave = min(cluster, key=lambda s: s[0]["s"])[0], max(cluster, key=lambda s: s[1]["s"])[1]
            else:
                arrive = leave = next(r for r in rows if r["km"] >= expected)
        prev_km = leave["km"]
        result.append({
            "name": st["name"], "km": round(arrive["km"], 2),
            "lat": round(arrive["lat"], 5), "lon": round(arrive["lon"], 5),
            **({"planned": to_seconds(st["planned"])} if "planned" in st else {}), "arrive": int(arrive["s"]), "leave": int(leave["s"]),
            **({"dnf": True} if st.get("dnf") else {}),
        })
    return result


def main(plan_path, fit_path):
    plan = yaml.safe_load(Path(plan_path).read_text())
    rows = read_records(fit_path)
    aid = match_aid_stations(plan, rows, find_stops(rows))
    if aid[-1].get("dnf"):
        rows = [r for r in rows if r["s"] <= aid[-1]["arrive"]]
    track = downsample(rows)
    data = {
        "name": plan["name"],
        "start": rows[0]["t"].isoformat(),
        "fields": ["km", "lat", "lon", "ele", "elapsed_s", "hr"],
        "track": track,
        "aid": aid,
    }
    out = Path(plan["output"])
    out.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False))
    print(f"{out}: {len(track)} points, {out.stat().st_size // 1024} KiB")
    for a in aid:
        line = f"  {a['name']:20} km {a['km']:6}  arrive {a['arrive']//3600}:{a['arrive']%3600//60:02d}"
        if "planned" in a:
            d = a["arrive"] - a["planned"]
            line += f"  planned {a['planned']//3600}:{a['planned']%3600//60:02d}  ({'+' if d >= 0 else '-'}{abs(d)//3600}h{abs(d)%3600//60:02d})"
        print(f"{line}  stopped {(a['leave'] - a['arrive'])//60} min")


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:3]))
