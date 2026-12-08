#!/usr/bin/env python3
"""สร้าง assets/data/canals.json — เส้นคลองในกรุงเทพฯ และปริมณฑลจาก OpenStreetMap (ODbL) สำหรับชั้น "เส้นคลองและทิศน้ำไหล"

ใช้:  python3 tools/build-canals.py                 (ดึงจาก Overpass API แล้วเขียนไฟล์)
      python3 tools/build-canals.py raw.json        (ใช้ผล Overpass ที่บันทึกไว้)
      ... [stations.json]                           (ผลของ api/klong.php?src=stations — คลองสั้นที่มีจุดวัดของ กทม. ถูกเก็บไว้ด้วย)

เก็บทางน้ำที่มีชื่อ (ไม่รวมแม่น้ำ ซึ่งอยู่ใน rivers.json) ต่อท่อนที่ชื่อเดียวกันและปลายชนกันเป็นเส้นยาว แล้วลดจุดด้วย Douglas–Peucker (~33 ม.)
ทิศของเส้นใน OSM ไม่ได้บอกทิศน้ำไหลของคลอง (คลองในที่ราบไหลกลับทิศได้ตามน้ำขึ้นลงและการสูบ) — หน้าเว็บคำนวณทิศจากระดับน้ำของจุดวัดบนคลองเอง
"""
import json, sys, math, urllib.parse, urllib.request, datetime

BBOX = (13.45, 100.25, 14.25, 100.98)          # ใต้ ตะวันตก เหนือ ตะวันออก
QUERY = '[out:json][timeout:180];(way["waterway"~"^(canal|river|stream)$"]["name"](%s,%s,%s,%s););out tags geom;' % BBOX
TOLERANCE = 0.0003       # องศา ≈ 33 ม.
MIN_NAME_KM = 2.0        # ความยาวรวมขั้นต่ำของคลองชื่อหนึ่ง (คลองที่มีจุดวัดของ กทม. ไม่ใช้เกณฑ์นี้)
MIN_LINE_KM = 0.35       # ท่อนเดี่ยวที่สั้นกว่านี้ทิ้ง
STATION_M = 150          # จุดวัดอยู่ห่างเส้นคลองไม่เกินเท่านี้ = อยู่บนคลองนั้น

def fetch():
    req = urllib.request.Request('https://overpass-api.de/api/interpreter', data=urllib.parse.urlencode({'data': QUERY}).encode(),
                                 headers={'User-Agent': 'WaterWatch69/1.0 (canal layer build)', 'Accept': 'application/json'})
    with urllib.request.urlopen(req, timeout=300) as res:
        return json.load(res)

def km(a, b):
    return math.hypot((a[0] - b[0]) * 110.6, (a[1] - b[1]) * 108.4)   # ที่ละติจูด ~13.8°

def length(line):
    return sum(km(a, b) for a, b in zip(line, line[1:]))

def simplify(points, tol):
    """Douglas–Peucker แบบไม่เรียกซ้ำ"""
    if len(points) < 3:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = points[a]; bx, by = points[b]
        dx, dy = bx - ax, by - ay
        norm = (dx * dx + dy * dy) ** 0.5
        best, idx = 0.0, -1
        for i in range(a + 1, b):
            px, py = points[i]
            d = abs(dy * px - dx * py + bx * ay - by * ax) / norm if norm else ((px - ax) ** 2 + (py - ay) ** 2) ** 0.5
            if d > best:
                best, idx = d, i
        if best > tol:
            keep[idx] = True
            stack += [(a, idx), (idx, b)]
    return [p for p, k in zip(points, keep) if k]

def chains(lines):
    """ต่อท่อนที่ปลายชนกัน (ไม่สนทิศของท่อน — กลับด้านท่อนได้)"""
    ends = {}
    for i, line in enumerate(lines):
        for p in (line[0], line[-1]):
            ends.setdefault(p, []).append(i)
    used, out = set(), []
    # เริ่มจากท่อนที่มีปลายอิสระ (ไม่ชนท่อนอื่น) ก่อน จะได้เส้นยาวต่อเนื่อง
    order = sorted(range(len(lines)), key=lambda i: (len(ends[lines[i][0]]) > 1) + (len(ends[lines[i][-1]]) > 1))
    for i in order:
        if i in used:
            continue
        used.add(i)
        chain = list(lines[i])
        if len(ends[chain[0]]) == 1 or len(ends[chain[-1]]) > 1:
            pass
        else:
            chain.reverse()           # ให้ปลายอิสระอยู่ต้นเส้น แล้วต่อไปทางปลายที่ชนท่อนอื่น
        for _ in range(2):            # ต่อท้ายจนสุด แล้วกลับด้านต่ออีกฝั่ง
            while True:
                nxt = [j for j in ends.get(chain[-1], []) if j not in used]
                if not nxt:
                    break
                j = nxt[0]; used.add(j)
                seg = lines[j] if lines[j][0] == chain[-1] else lines[j][::-1]
                chain += seg[1:]
            chain.reverse()
        out.append(chain)
    return out

def near_line(pt, line, limit_km):
    for a, b in zip(line, line[1:]):
        ax, ay = (a[1] - pt[1]) * 108.4, (a[0] - pt[0]) * 110.6
        bx, by = (b[1] - pt[1]) * 108.4, (b[0] - pt[0]) * 110.6
        dx, dy = bx - ax, by - ay
        t = 0 if dx == dy == 0 else max(0, min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy)))
        if math.hypot(ax + t * dx, ay + t * dy) <= limit_km:
            return True
    return False

def main():
    args = sys.argv[1:]
    raw = json.load(open(args[0])) if args else fetch()
    stations = [(s['lat'], s['lng']) for s in json.load(open(args[1]))['stations']] if len(args) > 1 else []
    by_name = {}
    for el in raw['elements']:
        name = el['tags'].get('name', '').strip()
        geom = el.get('geometry') or []
        if not name or name.startswith('แม่น้ำ') or len(geom) < 2:
            continue
        by_name.setdefault(name, []).append([(round(p['lat'], 6), round(p['lon'], 6)) for p in geom])
    canals, points, total = [], 0, 0.0
    for name, ways in sorted(by_name.items()):
        lines = [c for c in chains(ways)]
        has_station = [any(near_line(st, line, STATION_M / 1000) for st in stations) for line in lines]
        if sum(length(l) for l in lines) < MIN_NAME_KM and not any(has_station):
            continue
        keep = []
        for line, st in zip(lines, has_station):
            if length(line) < MIN_LINE_KM and not st:
                continue
            slim = simplify(line, TOLERANCE)
            keep.append([[round(p[0], 5), round(p[1], 5)] for p in slim])
        if not keep:
            continue
        dist = sum(length(l) for l in keep)
        canals.append({'name': name, 'km': round(dist, 1), 'lines': keep})
        points += sum(len(l) for l in keep); total += dist
    out = {'source': 'OpenStreetMap contributors (ODbL) ผ่าน Overpass API', 'generated': datetime.date.today().isoformat(),
           'bbox': BBOX, 'note': 'พิกัด [lat, lng] · ลำดับจุดของเส้นไม่ได้บอกทิศน้ำไหล', 'canals': canals}
    path = __file__.rsplit('/tools/', 1)[0] + '/assets/data/canals.json'
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print(f'{len(canals)} canals · {sum(len(c["lines"]) for c in canals)} lines · {points} points · {total:.0f} km → {path}')

if __name__ == '__main__':
    main()
