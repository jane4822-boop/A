#!/usr/bin/env python3
"""NEON BAY 051 — merge OSM (ODbL) + VWorld 실측 추출 → data/world.json

Layers
  coast      OpenStreetMap natural=coastline          (부산 광안리~해운대)
  buildings  VWorld 추출 28,278동 (height_m / floors)  + OSM 건물(추출 경계 밖 보충)
  roads      OSM 도로망(등급/폭) + VWorld 도로(중복 제거 후 미매핑 골목 보충)
  bridges    OSM bridge=yes way 중 이름 있는 교량 체인 (광안대로 등)
  landmarks  VWorld 주요 지점 9곳 (광안대교 중앙 포함)

All coordinates: local metres, x = east, z = south, origin lon 129.14 / lat 35.155,
the same origin the VWorld extract uses, so both sources line up without a warp.
"""
import gzip
import json
import math
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OSM = os.path.join(ROOT, "data", "osm-raw.json")
OUT = os.path.join(ROOT, "data", "world.json")
VW_DIR = os.path.join(
    os.path.dirname(ROOT), "..", "..", "memory", "clones",
    "e9ecd48f-leedohyeon84", "pickle", "2026-12-14-2325", "received")

ROAD_WIDTH = {0: 26.0, 1: 21.0, 2: 17.0, 3: 13.5, 4: 11.0, 5: 8.0, 6: 6.0, 7: 5.0, 8: 9.0}
VWORLD_BBOX = (129.09, 35.13, 129.19, 35.18)  # lon0, lat0, lon1, lat1


def vw_path(name):
    for base in (VW_DIR, os.path.join(ROOT, ".cache", "vworld")):
        p = os.path.join(base, name)
        if os.path.exists(p):
            return p
    sys.exit("missing VWorld file: %s" % name)


def load_gz_json(path):
    with gzip.open(path, "rt", encoding="utf-8") as f:
        return json.load(f)


def poly_area(pts):
    a = 0.0
    for i in range(len(pts)):
        x1, z1 = pts[i]
        x2, z2 = pts[(i + 1) % len(pts)]
        a += x1 * z2 - x2 * z1
    return a / 2.0


def footprint(pts):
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
    u0 = u1 = v0 = v1 = None
    for x, z in pts:
        dx, dz = x - cx, z - cz
        u = dx * ca + dz * sa
        v = -dx * sa + dz * ca
        if u0 is None:
            u0 = u1 = u
            v0 = v1 = v
        else:
            u0, u1 = min(u0, u), max(u1, u)
            v0, v1 = min(v0, v), max(v1, v)
    w, d = u1 - u0, v1 - v0
    if w < 1.5 or d < 1.5:
        return None
    return cx, cz, w, d, rot, abs(a)


class Grid:
    """cheap nearest-segment lookup for road de-duplication."""

    def __init__(self, cell=40.0):
        self.cell = cell
        self.cells = {}

    def _key(self, x, z):
        return (int(math.floor(x / self.cell)), int(math.floor(z / self.cell)))

    def add_segment(self, ax, az, bx, bz, payload):
        for x in (ax, bx):
            for z in (az, bz):
                pass
        # rasterise by bounding box cells (segments are short)
        x0, x1 = min(ax, bx), max(ax, bx)
        z0, z1 = min(az, bz), max(az, bz)
        kx0, kz0 = self._key(x0, z0)
        kx1, kz1 = self._key(x1, z1)
        for kx in range(kx0, kx1 + 1):
            for kz in range(kz0, kz1 + 1):
                self.cells.setdefault((kx, kz), []).append((ax, az, bx, bz, payload))

    def nearest(self, x, z, max_r=3):
        kx, kz = self._key(x, z)
        best = None
        bd = 1e9
        for dx in range(-max_r, max_r + 1):
            for dz in range(-max_r, max_r + 1):
                for ax, az, bx, bz, payload in self.cells.get((kx + dx, kz + dz), ()):
                    vx, vz = bx - ax, bz - az
                    L2 = vx * vx + vz * vz
                    t = 0.0 if L2 == 0 else max(0.0, min(1.0, ((x - ax) * vx + (z - az) * vz) / L2))
                    px, pz = ax + vx * t, az + vz * t
                    d = math.hypot(x - px, z - pz)
                    if d < bd:
                        bd = d
                        best = payload
        return bd, best


def stitch(chains, tol=35.0):
    """join polylines whose endpoints are within tol metres."""
    chains = [list(c) for c in chains if len(c) > 1]
    out = []
    while chains:
        cur = chains.pop(0)
        merged = True
        while merged:
            merged = False
            for i, other in enumerate(chains):
                for a_end in (0, -1):
                    for b_end in (0, -1):
                        pa = cur[a_end]
                        pb = other[b_end]
                        if math.hypot(pa[0] - pb[0], pa[1] - pb[1]) < tol:
                            head = cur if a_end == 0 else list(reversed(cur))
                            tail = other if b_end == -1 else list(reversed(other))
                            cur = head + tail[1:]
                            chains.pop(i)
                            merged = True
                            break
                    if merged:
                        break
                if merged:
                    break
        out.append(cur)
    return out


def main():
    osm = json.load(open(OSM, encoding="utf-8"))
    vw_b = load_gz_json(vw_path("0-buildings.game.json.gz"))
    vw_l = json.load(open(vw_path("2-landmarks.json"), encoding="utf-8"))

    # ---- buildings -------------------------------------------------------
    buildings = []
    for h, floors, name, cx, cz, ring in vw_b["buildings"]:
        pts = [(p[0] / 10.0, p[1] / 10.0) for p in ring]
        fp = footprint(pts)
        if not fp:
            continue
        bx, bz, w, d, rot, area = fp
        if area < 10:
            continue
        hh = float(h) if h and h > 2.0 else max(3.0, (floors or 1) * 3.1)
        hh = min(180.0, hh)
        if floors and floors >= 7:
            bt = 2          # apartment / high-rise
        elif floors and floors >= 3:
            bt = 1          # mid-rise
        else:
            bt = 0          # low-rise
        if len(name or "") > 0 and hh > 45:
            bt = 3          # landmark tower
        buildings.append((bx, bz, w, d, rot, hh, float(floors or 0), bt))

    lon0, lat0, lon1, lat1 = VWORLD_BBOX
    for cx, cz, w, d, rot, hh, bt in osm["buildings"]:
        lon = 129.14 + cx / 91014.94
        lat = 35.155 - cz / 110540.0
        if lon0 - 0.002 <= lon <= lon1 + 0.002 and lat0 - 0.002 <= lat <= lat1 + 0.002:
            continue  # covered by the VWorld layer
        buildings.append((cx, cz, w, d, rot, hh, 0.0, bt))

    # ---- roads -----------------------------------------------------------
    grid = Grid()
    osm_roads = []
    for r in osm["roads"]:
        p = r["p"]
        for i in range(len(p) - 1):
            grid.add_segment(p[i][0], p[i][1], p[i + 1][0], p[i + 1][1], r["c"])
        osm_roads.append({"c": r["c"], "w": r["w"], "p": p})

    added, dup = 0, 0
    vw_roads = []
    for rr in vw_b.get("roads", []):
        pts = [(p[0] / 10.0, p[1] / 10.0) for p in rr["p"]]
        if len(pts) < 2:
            continue
        dists = []
        classes = []
        for i in range(0, len(pts) - 1):
            for t in (0.0, 0.5):
                x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t
                z = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t
                dd, cls = grid.nearest(x, z)
                dists.append(dd)
                if cls is not None:
                    classes.append(cls)
        if not dists:
            continue
        median = sorted(dists)[len(dists) // 2]
        if median < 11.0:
            dup += 1
            continue
        cls = 5
        if classes:
            classes.sort()
            cls = classes[len(classes) // 2]
        vw_roads.append({"c": cls, "w": ROAD_WIDTH[cls] * 0.85, "p": pts})
        added += 1

    # ---- bridges ---------------------------------------------------------
    named = {}
    for b in osm["bridges"]:
        if not b["n"]:
            continue
        dx = b["p"][0][0] - b["p"][-1][0]
        dz = b["p"][0][1] - b["p"][-1][1]
        if dx * dx + dz * dz > 1e-6:
            named.setdefault(b["n"], []).append(b["p"])
    bridge_chains = []
    for name, chains in named.items():
        for c in stitch(chains):
            length = sum(math.dist(c[i], c[i + 1]) for i in range(len(c) - 1))
            if length > 220:
                bridge_chains.append({"n": name, "len": round(length),
                                      "p": [[round(x, 1), round(z, 1)] for x, z in c]})
    bridge_chains.sort(key=lambda b: -b["len"])

    # ---- landmarks -------------------------------------------------------
    landmarks = [{"n": i["name"], "x": i["x"], "z": i["z"],
                  "lon": i["lon"], "lat": i["lat"]} for i in vw_l["items"]]

    data = {
        "meta": {
            "title": "NEON BAY 051 world",
            "origin": vw_b["origin"],
            "axes": "x=+east m, z=+south m, y=up m",
            "sources": [
                "© OpenStreetMap contributors (ODbL 1.0) — coastline, road network, bridge geometry",
                "VWorld 실측 추출 (이도현 님 비서 전달, 2026-12-14) — 건물 28,278동, 도로명, 주요 지점",
            ],
            "counts": {
                "buildings": len(buildings),
                "roads_osm": len(osm_roads),
                "roads_vworld_extra": added,
                "roads_vworld_deduped": dup,
                "coast_segments": len(osm["coast"]),
                "bridges": len(bridge_chains),
                "landmarks": len(landmarks),
            },
        },
        "coast": osm["coast"],
        "roads": osm_roads + [{"c": r["c"], "w": round(r["w"], 1),
                               "p": [[round(x, 1), round(z, 1)] for x, z in r["p"]]} for r in vw_roads],
        "bridges": bridge_chains,
        "buildings": [[round(b[0], 1), round(b[1], 1), round(b[2], 1), round(b[3], 1),
                       round(b[4], 3), round(b[5], 1), int(b[6]), b[7]] for b in buildings],
        "landmarks": landmarks,
        "labels": osm["labels"],
    }
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(data, f, separators=(",", ":"), ensure_ascii=False)
    size = os.path.getsize(OUT)
    summary = dict(data["meta"]["counts"], json_bytes=size,
                   roads_total=len(data["roads"]))
    with open(os.path.join(ROOT, "tools", "world-stats.json"), "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2, ensure_ascii=False)
    print(json.dumps(summary, indent=2, ensure_ascii=False))
    for b in bridge_chains[:5]:
        print("bridge", b["n"], b["len"], b["p"][0], b["p"][-1])


if __name__ == "__main__":
    main()
