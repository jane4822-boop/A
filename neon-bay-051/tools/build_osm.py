#!/usr/bin/env python3
"""NEON BAY 051 — OpenStreetMap one-time extraction / lightweight preprocessing.

Source data: OpenStreetMap (ODbL 1.0) via the Geofabrik "South Korea" extract
(https://download.geofabrik.de/asia/south-korea/south-korea-latest.osm.pbf).
The public Overpass API instances refused this host (HTTP 403 / permanently
banned / broken DB), so the same OSM data is read once from the Geofabrik
planet extract with pyosmium and reduced to a small local JSON.

Output: work/aigit/neon-bay-051/data/world.json
  - coast   : coastline polylines (local metres, land on the left of the way)
  - roads   : {c: class, w: width, p: [[x,z],...]}
  - bridges : long bridge decks (광안대교 etc.)
  - buildings: [cx, cz, w, d, rot, h, type]  (instanced boxes)
  - labels  : named places / beaches for the HUD
No Google / Kakao / Naver map data is used anywhere.
"""
import json
import math
import os
import sys

import osmium

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "osm-raw.json")
PBF = os.path.join(ROOT, ".cache", "korea.osm.pbf")

# World origin: matches the VWorld extract delivered by 이도현 님's assistant
# (lon 129.14 / lat 35.155), so every layer shares one coordinate frame.
LAT0, LON0 = 35.155, 129.14
# minlat, minlon, maxlat, maxlon — 광안리·광안대교·민락동·마린시티·해운대·중동·산복도로
BBOX = (35.108, 129.082, 35.184, 129.186)

M_PER_DEG_LAT = 110540.0
M_PER_DEG_LON = 91014.94

ROAD_CLASS = {
    "motorway": 0, "trunk": 1, "primary": 2, "secondary": 3, "tertiary": 4,
    "unclassified": 5, "residential": 5, "living_street": 5, "pedestrian": 6,
    "service": 7, "motorway_link": 8, "trunk_link": 8, "primary_link": 8,
    "secondary_link": 8, "tertiary_link": 8,
}
ROAD_WIDTH = {
    0: 26.0, 1: 21.0, 2: 17.0, 3: 13.5, 4: 11.0,
    5: 8.0, 6: 6.0, 7: 5.0, 8: 9.0,
}
BUILDING_TYPES = {"residential": 0, "apartments": 1, "commercial": 2, "retail": 3,
                  "hotel": 4, "office": 2, "public": 5, "school": 5, "church": 5,
                  "industrial": 6, "house": 0, "yes": 0}


def project(lat, lon):
    return ((lon - LON0) * M_PER_DEG_LON, -(lat - LAT0) * M_PER_DEG_LAT)


def in_bbox(lat, lon):
    return BBOX[0] <= lat <= BBOX[2] and BBOX[1] <= lon <= BBOX[3]


class NodeStore(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.coords = {}

    def node(self, n):
        if not n.location.valid():
            return
        lat, lon = n.location.lat, n.location.lon
        if in_bbox(lat, lon):
            self.coords[n.id] = (lat, lon)


def rdp(points, eps):
    """Douglas-Peucker simplification (points are (x, z) metres)."""
    if len(points) < 3:
        return points
    ax, az = points[0]
    bx, bz = points[-1]
    dx, dz = bx - ax, bz - az
    norm = math.hypot(dx, dz)
    idx, best = -1, -1.0
    for i in range(1, len(points) - 1):
        px, pz = points[i]
        if norm == 0:
            d = math.hypot(px - ax, pz - az)
        else:
            d = abs(dz * (px - ax) - dx * (pz - az)) / norm
        if d > best:
            idx, best = i, d
    if best <= eps:
        return [points[0], points[-1]]
    return rdp(points[: idx + 1], eps)[:-1] + rdp(points[idx:], eps)


def poly_area(pts):
    a = 0.0
    for i in range(len(pts)):
        x1, z1 = pts[i]
        x2, z2 = pts[(i + 1) % len(pts)]
        a += x1 * z2 - x2 * z1
    return a / 2.0


def footprint(pts):
    """centroid + oriented extents of a closed ring (local metres)."""
    n = len(pts)
    a = poly_area(pts)
    if abs(a) < 1e-6:
        return None
    cx = cz = 0.0
    for i in range(n):
        x1, z1 = pts[i]
        x2, z2 = pts[(i + 1) % n]
        f = x1 * z2 - x2 * z1
        cx += (x1 + x2) * f
        cz += (z1 + z2) * f
    cx /= 6.0 * a
    cz /= 6.0 * a
    sxx = szz = sxz = 0.0
    for x, z in pts:
        dx, dz = x - cx, z - cz
        sxx += dx * dx
        szz += dz * dz
        sxz += dx * dz
    rot = 0.5 * math.atan2(2 * sxz, sxx - szz)
    ca, sa = math.cos(rot), math.sin(rot)
    u0 = u1 = v0 = v1 = 0.0
    first = True
    for x, z in pts:
        dx, dz = x - cx, z - cz
        u = dx * ca + dz * sa
        v = -dx * sa + dz * ca
        if first:
            u0 = u1 = u
            v0 = v1 = v
            first = False
        else:
            u0, u1 = min(u0, u), max(u1, u)
            v0, v1 = min(v0, v), max(v1, v)
    w, d = u1 - u0, v1 - v0
    if w < 2.0 or d < 2.0:
        return None
    return cx, cz, w, d, rot, abs(a)


def parse_height(tags, area, osm_id):
    h = None
    v = tags.get("height")
    if v:
        try:
            h = float(str(v).replace("m", "").replace(",", ".").strip())
        except ValueError:
            h = None
    if h is None:
        lv = tags.get("building:levels") or tags.get("levels")
        if lv:
            try:
                h = float(str(lv).split(";")[0]) * 3.1
            except ValueError:
                h = None
    if h is None:
        seed = (osm_id * 2654435761) % 1000 / 1000.0
        h = 7.0 + min(24.0, math.sqrt(area) * 0.55) + seed * 6.0
    return max(4.0, min(120.0, h))


class WayStore(osmium.SimpleHandler):
    def __init__(self, coords):
        super().__init__()
        self.coords = coords
        self.coast = []
        self.roads = []
        self.bridges = []
        self.buildings = []
        self.labels = []
        self.stats = {"ways": 0, "coast_ways": 0, "road_ways": 0,
                      "bridge_ways": 0, "building_ways": 0}

    def _segments(self, w):
        """way node refs -> list of consecutive projected segments (breaks on missing nodes)."""
        segs, cur = [], []
        for nr in w.nodes:
            c = self.coords.get(nr.ref)
            if c is None:
                if len(cur) > 1:
                    segs.append(cur)
                cur = []
                continue
            cur.append(project(*c))
        if len(cur) > 1:
            segs.append(cur)
        return segs

    def way(self, w):
        self.stats["ways"] += 1
        tags = w.tags
        hw = tags.get("highway")
        if tags.get("natural") == "coastline":
            for seg in self._segments(w):
                seg = rdp(seg, 3.0)
                if len(seg) > 1:
                    self.coast.append(seg)
                    self.stats["coast_ways"] += 1
        if hw and hw in ROAD_CLASS:
            if tags.get("tunnel") in ("yes", "building_passage"):
                return
            segs = self._segments(w)
            if not segs:
                return
            cls = ROAD_CLASS[hw]
            for seg in segs:
                seg = rdp(seg, 1.6)
                if len(seg) < 2:
                    continue
                length_m = sum(math.dist(seg[i], seg[i + 1]) for i in range(len(seg) - 1))
                if length_m < 12:
                    continue
                if tags.get("bridge") not in (None, "no") and length_m > 120:
                    self.bridges.append({"c": cls, "p": seg, "n": tags.get("name", "")})
                    self.stats["bridge_ways"] += 1
                else:
                    self.roads.append({"c": cls, "w": ROAD_WIDTH[cls], "p": seg})
                    self.stats["road_ways"] += 1
        if tags.get("building"):
            segs = self._segments(w)
            if not segs:
                return
            pts = segs[0]
            if len(pts) > 3 and (pts[0][0] - pts[-1][0]) ** 2 + (pts[0][1] - pts[-1][1]) ** 2 < 1.0:
                pts = pts[:-1]
            if len(pts) < 3:
                return
            fp = footprint(pts)
            if not fp:
                return
            cx, cz, bw, bd, rot, area = fp
            if area < 14:
                return
            h = parse_height(tags, area, w.id)
            bt = BUILDING_TYPES.get(tags.get("building", "yes"), 0)
            if area > 900 and h < 30:
                h = max(h, 18.0)
            self.buildings.append((cx, cz, bw, bd, rot, h, bt))
            self.stats["building_ways"] += 1
        name = tags.get("name")
        if name and (tags.get("leisure") == "beach" or tags.get("natural") == "beach"
                     or tags.get("place") in ("suburb", "neighbourhood", "quarter")
                     or hw in ("motorway", "trunk", "primary")):
            segs = self._segments(w)
            if segs:
                pts = segs[0]
                self.labels.append({"n": name, "x": round(pts[len(pts) // 2][0], 1),
                                    "z": round(pts[len(pts) // 2][1], 1),
                                    "k": "beach" if tags.get("natural") == "beach" or tags.get("leisure") == "beach"
                                    else ("place" if tags.get("place") else "road")})


def main():
    if not os.path.exists(PBF):
        sys.exit("PBF missing: %s" % PBF)
    print("[osm] pass 1: nodes in bbox", flush=True)
    ns = NodeStore()
    ns.apply_file(PBF, locations=False)
    print("[osm] nodes kept: %d" % len(ns.coords), flush=True)

    print("[osm] pass 2: ways", flush=True)
    ws = WayStore(ns.coords)
    ws.apply_file(PBF, locations=False)

    # buildings: keep the largest N footprints (area proxy = w*d)
    b = ws.buildings
    MAXB = 34000
    if len(b) > MAXB:
        b.sort(key=lambda r: r[2] * r[3], reverse=True)
        b = b[:MAXB]
    roads_out = []
    for r in ws.roads:
        roads_out.append({"c": r["c"], "w": r["w"],
                          "p": [[round(x, 1), round(z, 1)] for x, z in r["p"]]})
    bridges_out = []
    for r in ws.bridges:
        pts = r["p"]
        length = sum(math.dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1))
        bridges_out.append({"c": r["c"], "n": r["n"], "len": round(length),
                            "p": [[round(x, 1), round(z, 1)] for x, z in pts]})

    labels = {}
    for l in ws.labels:
        if l["n"] not in labels or l["k"] == "beach":
            labels[l["n"]] = l

    data = {
        "meta": {
            "title": "NEON BAY 051 world extract",
            "source": "OpenStreetMap contributors",
            "license": "ODbL 1.0",
            "origin": {"lat": LAT0, "lon": LON0},
            "bbox": {"minLat": BBOX[0], "minLon": BBOX[1], "maxLat": BBOX[2], "maxLon": BBOX[3]},
            "axes": "x=+east metres, z=+south metres, y=up",
        },
        "coast": [[[round(x, 1), round(z, 1)] for x, z in seg] for seg in ws.coast],
        "roads": roads_out,
        "bridges": bridges_out,
        "buildings": [[round(cx, 1), round(cz, 1), round(bw, 1), round(bd, 1),
                       round(rot, 3), round(h, 1), bt] for cx, cz, bw, bd, rot, h, bt in b],
        "labels": list(labels.values()),
        "stats": dict(ws.stats, buildings_kept=len(b)),
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(data, f, separators=(",", ":"), ensure_ascii=False)
    size = os.path.getsize(OUT)
    summary = dict(ws.stats, buildings_kept=len(b), coast_segments=len(ws.coast),
                   roads=len(roads_out), bridges=len(bridges_out),
                   labels=len(labels), json_bytes=size)
    with open(os.path.join(ROOT, "tools", "osm-stats.json"), "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)
    print(json.dumps(summary, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
