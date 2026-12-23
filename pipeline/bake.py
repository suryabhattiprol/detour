#!/usr/bin/env python3
"""Turn the raw downloads into one compact road graph per county for the browser.

    python3 -I pipeline/bake.py --raw DIR

Standard library only. Coordinates are stored as integers of 1e-5 degrees.
"""
import argparse
import collections
import gzip
import json
import math
import os
import re

COUNTIES = ["Barron", "Vernon", "Buffalo", "Trempealeau"]
# Assumed travel speeds in miles per hour by road type. These are not measured.
SPEED = dict(motorway=60, trunk=55, primary=50, secondary=48, tertiary=42, unclassified=38,
             residential=35, living_street=15, service=12, track=8, road=25)
ROADWORDS = r"\b(AVENUE|AVE\.?|AV|STREET|ST|ROAD|RD|DRIVE|DR|LANE|LN|COUNTY|HIGHWAY|HWY|CTH|TOWN|CO|USH|STH)\b"
BRIDGE_SNAP_M = 80
CELL = 300.0  # metres, for the spatial index


def words(s):
    s = (s or "").upper()
    s = re.sub(ROADWORDS, "", s)
    s = s.replace("½", " 1/2").replace("¼", " 1/4").replace("¾", " 3/4")
    s = re.sub(r"(\d)(ST|ND|RD|TH)\b", r"\1", s)
    return set(re.sub(r"[^A-Z0-9/ ]", " ", s).split())


def seg_project(p, a, b):
    ax, ay = a
    dx, dy = b[0] - ax, b[1] - ay
    l2 = dx * dx + dy * dy
    t = 0.0 if l2 == 0 else max(0.0, min(1.0, ((p[0] - ax) * dx + (p[1] - ay) * dy) / l2))
    return math.hypot(p[0] - ax - dx * t, p[1] - ay - dy * t), t


class Index:
    def __init__(self, segs, xy):
        self.segs, self.xy, self.grid = segs, xy, collections.defaultdict(list)
        for k, (a, b) in segs.items():
            (x1, y1), (x2, y2) = xy[a], xy[b]
            for i in range(int(min(x1, x2) // CELL), int(max(x1, x2) // CELL) + 1):
                for j in range(int(min(y1, y2) // CELL), int(max(y1, y2) // CELL) + 1):
                    self.grid[i, j].append(k)

    def near(self, p, radius):
        """All segments within radius metres as (distance, key, fraction along segment)."""
        ci, cj, r = int(p[0] // CELL), int(p[1] // CELL), int(radius // CELL) + 1
        seen, out = set(), []
        for i in range(ci - r, ci + r + 1):
            for j in range(cj - r, cj + r + 1):
                for k in self.grid.get((i, j), ()):
                    if k not in seen:
                        seen.add(k)
                        a, b = self.segs[k]
                        d, t = seg_project(p, self.xy[a], self.xy[b])
                        if d <= radius:
                            out.append((d, k, t))
        return out

    def nearest(self, p):
        for radius in (250, 1000, 4000, 16000):
            hits = self.near(p, radius)
            if hits:
                return min(hits)
        return None


def main_component(segs):
    adj = collections.defaultdict(list)
    for a, b in segs:
        adj[a].append(b)
        adj[b].append(a)
    seen, best = set(), set()
    for start in adj:
        if start in seen:
            continue
        comp, stack = {start}, [start]
        seen.add(start)
        while stack:
            for n in adj[stack.pop()]:
                if n not in seen:
                    seen.add(n)
                    comp.add(n)
                    stack.append(n)
        if len(comp) > len(best):
            best = comp
    return best


def thin(line, tol):
    """Douglas-Peucker on metre points; returns the indexes to keep."""
    keep, stack = {0, len(line) - 1}, [(0, len(line) - 1)]
    while stack:
        a, b = stack.pop()
        far, at = tol, None
        for i in range(a + 1, b):
            d = seg_project(line[i], line[a], line[b])[0]
            if d > far:
                far, at = d, i
        if at is not None:
            keep.add(at)
            stack += [(a, at), (at, b)]
    return sorted(keep)


def bake(out_dir, meta, ways, county, bridges_in, stations_in, homes_in):
    """bridges_in: dicts with lon, lat, on, match and the fields the site shows.
    stations_in: (name, lon, lat). homes_in: (lon, lat, number of homes)."""
    g = county["geometry"]
    rings = g["coordinates"] if g["type"] == "Polygon" else [r for p in g["coordinates"] for r in p]

    lat0 = sum(w["geometry"][0]["lat"] for w in ways) / len(ways)
    kx, ky = 111320 * math.cos(math.radians(lat0)), 111130
    xy, ll, segs = {}, {}, {}  # segs: id -> (node a, node b)
    info = []  # per segment: class, one-way, name, is OSM bridge
    for w in ways:
        t = w["tags"]
        cls = t["highway"].replace("_link", "")
        nodes, geo = w["nodes"], w["geometry"]
        oneway = t.get("oneway")
        if oneway == "-1":
            nodes, geo, oneway = nodes[::-1], geo[::-1], "yes"
        one = oneway == "yes" or t.get("junction") == "roundabout" or (cls == "motorway" and oneway != "no")
        label = t.get("name") or t.get("ref") or ""
        both = " ".join(x for x in (t.get("name"), t.get("ref")) if x)
        for n, p in zip(nodes, geo):
            ll[n] = (p["lon"], p["lat"])
            xy[n] = (p["lon"] * kx, p["lat"] * ky)
        for a, b in zip(nodes, nodes[1:]):
            if a != b:
                segs[len(info)] = (a, b)
                info.append((cls, one, label, both, bool(t.get("bridge"))))
    minor = lambda k: info[k][0] in ("service", "track")
    index = Index(segs, xy)

    # Snap each restricted bridge to a road segment, preferring one whose name matches.
    w_, s_, e_, n_ = (min(p[0] for p in ll.values()), min(p[1] for p in ll.values()),
                      max(p[0] for p in ll.values()), max(p[1] for p in ll.values()))
    bridges, unsnapped, bridge_segs = [], [], set()
    for src in bridges_in:
        lon, lat = src["lon"], src["lat"]
        if not (w_ < lon < e_ and s_ < lat < n_):
            continue
        p = (lon * kx, lat * ky)
        hits = index.near(p, BRIDGE_SNAP_M)
        want = words(src["on"])
        named = [h for h in hits if want & words(info[h[1]][3])]
        pool = named or hits
        if not pool:
            unsnapped.append(dict(id=src["id"], on=src["on"], county=src["county"]))
            continue
        best = min(pool, key=lambda h: h[0] + (0 if named or not minor(h[1]) else 60))
        bridge_segs.add(best[1])
        bridges.append(dict(src, seg=best[1], lon=round(lon, 5), lat=round(lat, 5), named=bool(named),
                            snapM=round(best[0]), deadEnd="DEAD END" in src["on"].upper()))

    major = {n for k, se in segs.items() if not minor(k) for n in se}
    major_index = Index({k: se for k, se in segs.items() if not minor(k)}, xy)
    station_nodes = []
    for name, lon, lat in stations_in:
        _, k, t = major_index.nearest((lon * kx, lat * ky))
        n = segs[k][0] if t < 0.5 else segs[k][1]
        station_nodes.append((name, n))

    comp = main_component(list(segs.values()))
    home_index = Index({k: se for k, se in segs.items() if se[0] in comp and k not in bridge_segs}, xy)
    homes = []
    for lon, lat, units in homes_in:
        hit = home_index.nearest((lon * kx, lat * ky))
        if hit:
            homes.append((hit[1], hit[2], lon, lat, units))

    # Merge chains of segments between junctions into single edges.
    at = collections.defaultdict(list)
    for k, (a, b) in segs.items():
        at[a].append(k)
        at[b].append(k)
    keep = {n for _, n in station_nodes}
    for k in bridge_segs:
        keep.update(segs[k])

    def is_junction(n):
        if n in keep or len(at[n]) != 2:
            return True
        i, j = at[n]
        if info[i][:3] != info[j][:3]:
            return True
        # One-way chains must keep flowing the same direction through this node.
        return info[i][1] and (segs[i][1] == n) == (segs[j][1] == n)

    junction = {n for n in at if is_junction(n)}
    used, edges, where = set(), [], {}  # where: seg -> (edge index, distance before, seg length, reversed)

    def walk(start, k):
        chain, pts, n = [], [start], start
        while True:
            used.add(k)
            a, b = segs[k]
            rev = a != n
            n = a if rev else b
            chain.append((k, rev))
            pts.append(n)
            if n in junction or n == start:
                return chain, pts
            k = at[n][0] if at[n][0] != k else at[n][1]

    for seg_first in (True, False):  # second pass catches rings with no junction
        for n in (junction if seg_first else list(at)):
            for k in at[n]:
                if k in used:
                    continue
                chain, pts = walk(n, k)
                cls, one, label = info[chain[0][0]][:3]
                if one and chain[0][1]:  # store one-way edges in their travel direction
                    chain = [(c, not r) for c, r in chain[::-1]]
                    pts = pts[::-1]
                total = 0.0
                for c, rev in chain:
                    a, b = segs[c]
                    d = math.dist(xy[a], xy[b])
                    where[c] = (len(edges), total, d, rev)
                    total += d
                edges.append(dict(pts=pts, len=total, cls=cls, one=one, name=label))

    node_ids, coords = {}, []

    def node(n):
        if n not in node_ids:
            node_ids[n] = len(node_ids)
            coords.extend((round(ll[n][0] * 1e5), round(ll[n][1] * 1e5)))
        return node_ids[n]

    names, name_ids = [], {}
    u, v, ms, flags, nm, geom = [], [], [], [], [], []
    for e in edges:
        u.append(node(e["pts"][0]))
        v.append(node(e["pts"][-1]))
        ms.append(max(1, round(e["len"] / (SPEED[e["cls"]] * 1609.34 / 60000))))  # milliminutes
        flags.append((1 if e["one"] else 0) | (2 if e["cls"] in ("service", "track") else 0)
                     | (4 if e["cls"] in ("motorway", "trunk", "primary", "secondary") else 0))
        if e["name"] not in name_ids:
            name_ids[e["name"]] = len(names)
            names.append(e["name"])
        nm.append(name_ids[e["name"]])
        px, py = 0, 0
        line = []
        for n in [e["pts"][i] for i in thin([xy[n] for n in e["pts"]], 8)]:
            x, y = round(ll[n][0] * 1e5), round(ll[n][1] * 1e5)
            line.extend((x - px, y - py))
            px, py = x, y
        geom.append(line)

    for b in bridges:
        b["edge"] = where[b.pop("seg")][0]
    flat = []
    for k, t, lon, lat, units in homes:
        edge, before, d, rev = where[k]
        frac = (before + d * ((1 - t) if rev else t)) / max(edges[edge]["len"], 1e-9)
        flat.extend((edge, round(frac * 1000), round(lon * 1e5), round(lat * 1e5), units))

    data = dict(
        meta, fips=county["properties"]["GEOID"],
        border=[[[round(x, 4), round(y, 4)] for x, y in r] for r in rings],
        nodes=coords, u=u, v=v, ms=ms, flags=flags, nameId=nm, names=names, geom=geom,
        bridges=bridges, unsnapped=[x for x in unsnapped if x["county"] == meta["name"]],
        stations=[dict(name=s, node=node(n)) for s, n in station_nodes], homes=flat)
    path = os.path.join(out_dir, f"{data['fips']}.json.gz")
    with gzip.open(path, "wt", compresslevel=9) as f:
        json.dump(data, f, separators=(",", ":"))
    print(f"{meta['name']}, {meta['state']}: {len(u)} edges, {len(flat) // 5} home points, {len(stations_in)} stations, "
          f"{len(bridges)} weak bridges in box, {os.path.getsize(path) / 1e6:.2f} MB", flush=True)


def wisconsin(raw, out_dir, name, bridges_raw):
    """The four Wisconsin counties use the state's own list of posted signs and FEMA building outlines."""
    key = name.lower()
    load = lambda kind: json.load(open(os.path.join(raw, f"{key}.{kind}.json")))
    ways = [w for w in load("roads")["elements"] if w["type"] == "way" and w["tags"].get("access") != "no"]
    bridges = []
    for f in bridges_raw["features"]:
        a = f["attributes"]
        on = (a["SERVICEFEATUREON"] or "").strip()
        if re.fullmatch(r"[A-Z]{1,2}", on):  # Wisconsin's lettered county trunk highways
            on = f"County Road {on}"
        bridges.append(dict(
            id=a["STRUCTUREID"], on=on, under=(a["SERVICEFEATUREUNDER"] or "").strip(),
            town=(a["MUNICIPALITY"] or "").title(), county=(a["COUNTYNAME"] or "").title(),
            posting=a["CURRENTLOADPOSTING"], category=a["BRIDGECATEGORY"],
            single=a["SINGLEAXLEWEIGHTLIMIT"], tandem=a["TANDEMAXLEWEIGHTLIMIT"], gross=a["GROSSWEIGHTLIMIT"],
            lon=float(a["LONGITUDE"]), lat=float(a["LATITUDE"]), estimated=False))
    stations = [(f["attributes"].get("name") or "Fire station", f["geometry"]["x"], f["geometry"]["y"])
                for f in load("stations")]
    bake(out_dir, dict(name=name, label=f"{name} County", state="WI", retrieved=bridges_raw["retrieved"], source="wisdot"), ways,
         load("county"), bridges, stations, [(lon, lat, 1) for lon, lat in load("buildings")])


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", required=True)
    args = ap.parse_args()
    out = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "data")
    os.makedirs(out, exist_ok=True)
    bridges_json = json.load(open(os.path.join(args.raw, "bridges.json")))
    for county_name in COUNTIES:
        wisconsin(args.raw, out, county_name, bridges_json)
