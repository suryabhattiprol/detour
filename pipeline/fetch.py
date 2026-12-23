#!/usr/bin/env python3
"""Download the public inputs for Posted into a folder outside the repository.

    python3 -I pipeline/fetch.py --raw DIR
"""
import argparse
import json
import os
import time
import urllib.parse
import urllib.request

COUNTIES = ["Barron", "Vernon", "Buffalo", "Trempealeau"]
UA = {"User-Agent": "posted-build/1.0"}
BRIDGES = "https://dotmaps.wi.gov/arcgis/rest/services/agohub/WEIGHT_RESTRICTED_BRIDGES/MapServer/0/query"
COUNTY = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/State_County/MapServer/1/query"
STATIONS = "https://carto.nationalmap.gov/arcgis/rest/services/structures/MapServer/51/query"
STRUCTURES = "https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/USA_Structures_View/FeatureServer/0/query"
OVERPASS = "https://overpass-api.de/api/interpreter"
HIGHWAYS = ("motorway|trunk|primary|secondary|tertiary|unclassified|residential|motorway_link|"
            "trunk_link|primary_link|secondary_link|tertiary_link|living_street|service|track|road")
# Degrees of road and station margin around the county, so routes can leave it and come back.
PAD = 0.18


def get(url, params=None, data=None):
    if params:
        url += "?" + urllib.parse.urlencode(params)
    body = urllib.parse.urlencode(data).encode() if data else None
    for attempt in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, body, UA), timeout=200) as r:
                out = json.load(r)
            if "error" in out:
                raise RuntimeError(out["error"])
            return out
        except Exception as err:  # network services fail in many ways; retry them all
            print("  retry", attempt + 1, str(err)[:200])
            time.sleep(10 * (attempt + 1))
    raise SystemExit(f"gave up on {url[:120]}")


def save(raw, name, obj):
    with open(os.path.join(raw, name), "w") as f:
        json.dump(obj, f)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", required=True)
    raw = ap.parse_args().raw
    os.makedirs(raw, exist_ok=True)
    have = lambda n: os.path.exists(os.path.join(raw, n))

    if not have("bridges.json"):
        d = get(BRIDGES, dict(where="1=1", outFields="*", returnGeometry="false", f="json"))
        save(raw, "bridges.json", {"retrieved": time.strftime("%Y-%m-%d"), "features": d["features"]})
    for name in COUNTIES:
        key = name.lower()
        if not have(f"{key}.county.json"):
            d = get(COUNTY, dict(where=f"STATE='55' AND BASENAME='{name}'", outFields="GEOID,BASENAME",
                                 outSR=4326, geometryPrecision=4, maxAllowableOffset=0.001, f="geojson"))
            save(raw, f"{key}.county.json", d["features"][0])
        county = json.load(open(os.path.join(raw, f"{key}.county.json")))
        g = county["geometry"]
        rings = g["coordinates"] if g["type"] == "Polygon" else [r for p in g["coordinates"] for r in p]
        xs = [p[0] for r in rings for p in r]
        ys = [p[1] for r in rings for p in r]
        w, s, e, n = min(xs) - PAD, min(ys) - PAD, max(xs) + PAD, max(ys) + PAD
        fips = county["properties"]["GEOID"]
        print(name, fips, [round(v, 3) for v in (w, s, e, n)])

        if not have(f"{key}.roads.json"):
            q = f'[out:json][timeout:180];way["highway"~"^({HIGHWAYS})$"]({s},{w},{n},{e});out body geom qt;'
            save(raw, f"{key}.roads.json", get(OVERPASS, data={"data": q}))
            print("  roads")
        if not have(f"{key}.stations.json"):
            d = get(STATIONS, dict(where="1=1", geometry=f"{w},{s},{e},{n}", geometryType="esriGeometryEnvelope",
                                   inSR=4326, outSR=4326, spatialRel="esriSpatialRelIntersects",
                                   outFields="name,city,state", f="json"))
            save(raw, f"{key}.stations.json", d["features"])
            print("  stations", len(d["features"]))
        if not have(f"{key}.buildings.json"):
            rows, offset = [], 0
            while True:
                d = get(STRUCTURES, dict(where=f"FIPS='{fips}' AND OCC_CLS='Residential' AND SQFEET>800",
                                         outFields="OBJECTID", returnGeometry="false", returnCentroid="true",
                                         outSR=4326, resultOffset=offset, resultRecordCount=2000,
                                         orderByFields="OBJECTID", f="json"))
                got = d["features"]
                rows += [[f["centroid"]["x"], f["centroid"]["y"]] for f in got if f.get("centroid")]
                offset += len(got)
                if not got or not d.get("exceededTransferLimit"):
                    break
            save(raw, f"{key}.buildings.json", rows)
            print("  buildings", len(rows))


if __name__ == "__main__":
    main()
