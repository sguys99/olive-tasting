#!/usr/bin/env python3
"""
협업 레스토랑 지도 데이터 생성 (plan.md 7-a, DESIGN.md 5.18)

  python3 scripts/map/build-seoul-map.py            장소(src/content/places.json)를 바꾼 뒤 다시 실행

- 입력: 통계청 센서스용 행정구역경계 2013 서울 구 경계(southkorea/seoul-maps 단순화본, 공공누리), src/content/places.json
- 출력: src/content/seoul-map.json (viewBox 1000 폭, 외곽선, 구 경계, 한강선, 구 이름 자리, 장소 점 좌표)
- 한강선: 강 북쪽 4개 구와 남쪽 7개 구가 맞닿은 경계를 잇는다 (하천 데이터를 따로 쓰지 않음)
- 투영: 위도 37.5665에서의 경도 축척(cos)으로 보정한 등장방형. 서울 범위에서 왜곡은 화면에 보이지 않을 만큼 작다
"""
import json, math, os, sys, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = "https://raw.githubusercontent.com/southkorea/seoul-maps/master/kostat/2013/json/seoul_municipalities_geo_simple.json"
NORTH = {'마포구', '용산구', '성동구', '광진구'}
SOUTH = {'강서구', '영등포구', '동작구', '서초구', '강남구', '송파구', '강동구'}
W, PAD, LAT0 = 1000, 8, 37.5665


def main():
    geo = json.load(urllib.request.urlopen(SRC, timeout=30))
    places = json.load(open(os.path.join(ROOT, "src", "content", "places.json"), encoding="utf-8"))["places"]
    k = math.cos(math.radians(LAT0))
    feats = geo["features"]

    def rings(f):
        g = f["geometry"]
        return [g["coordinates"][0]] if g["type"] == "Polygon" else [p[0] for p in g["coordinates"]]

    xs, ys = [], []
    for f in feats:
        for r in rings(f):
            for lng, lat in r:
                xs.append(lng * k)
                ys.append(-lat)
    minx, maxx, miny, maxy = min(xs), max(xs), min(ys), max(ys)
    s = (W - 2 * PAD) / (maxx - minx)
    H = round((maxy - miny) * s + 2 * PAD)

    def P(lng, lat):
        return (round((lng * k - minx) * s + PAD, 1), round((-lat - miny) * s + PAD, 1))

    def key(pt):
        return (round(pt[0], 6), round(pt[1], 6))

    count, owner = {}, {}
    for f in feats:
        n = f["properties"]["name"]
        for r in rings(f):
            for a, b in zip(r, r[1:]):
                e = frozenset((key(a), key(b)))
                count[e] = count.get(e, 0) + 1
                owner.setdefault(e, set()).add(n)

    def chain(edges):
        adj = {}
        for e in edges:
            a, b = tuple(e)
            adj.setdefault(a, []).append(b)
            adj.setdefault(b, []).append(a)
        used, lines = set(), []
        for v0 in [v for v in adj if len(adj[v]) != 2] + list(adj):
            for v1 in adj[v0]:
                if frozenset((v0, v1)) in used:
                    continue
                line = [v0, v1]
                used.add(frozenset((v0, v1)))
                while True:
                    nxt = [w for w in adj[line[-1]] if frozenset((line[-1], w)) not in used]
                    if len(adj[line[-1]]) != 2 or not nxt:
                        break
                    used.add(frozenset((line[-1], nxt[0])))
                    line.append(nxt[0])
                lines.append(line)
        return lines

    def d_of(lines):
        return " ".join("M" + " L".join("%s %s" % P(*pt) for pt in l) for l in lines)

    outer = [e for e, c in count.items() if c == 1]
    inner = [e for e, c in count.items() if c > 1]
    river = [e for e in inner if owner[e] & NORTH and owner[e] & SOUTH]
    labels = {}
    for f in feats:
        r = max(rings(f), key=len)
        cx, cy = sum(p[0] for p in r) / len(r), sum(p[1] for p in r) / len(r)
        labels[f["properties"]["name"]] = list(P(cx, cy))
    out = {
        "viewBox": [0, 0, W, H],
        "outline": d_of(chain(outer)),
        "districts": d_of(chain(inner)),
        "river": d_of(chain(river)),
        "guCenters": labels,
        "points": {p["id"]: list(P(p["lng"], p["lat"])) for p in places},
        "source": "행정경계: 통계청 센서스용 행정구역경계 2013(southkorea/seoul-maps). 한강선: 강 북쪽과 남쪽 구가 맞닿은 경계",
    }
    path = os.path.join(ROOT, "src", "content", "seoul-map.json")
    with open(path, "w", encoding="utf-8") as fp:
        json.dump(out, fp, ensure_ascii=False, separators=(",", ":"))
    print("written", path, os.path.getsize(path), "bytes", file=sys.stderr)


if __name__ == "__main__":
    main()
