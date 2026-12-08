#!/usr/bin/env python3
"""สร้าง assets/data/rivers.json — เส้นแม่น้ำสายหลักจาก OpenStreetMap (ODbL) สำหรับชั้น "แม่น้ำและการไหล"

ใช้:  python3 tools/build-rivers.py            (ดึงจาก Overpass API แล้วเขียนไฟล์)
      python3 tools/build-rivers.py raw.json   (ใช้ผล Overpass ที่บันทึกไว้)

ท่อน (way) ของ OSM ลากตามทิศน้ำไหลอยู่แล้ว สคริปต์นี้ต่อท่อนที่ปลายชนกันเป็นเส้นยาว
แล้วลดจุดด้วย Douglas–Peucker (~35 ม.) ทิศของเส้นจึงยังเป็นทิศน้ำไหล (ต้นน้ำ → ปลายน้ำ)
"""
import json, sys, urllib.parse, urllib.request, datetime

RIVERS = ['แม่น้ำเจ้าพระยา', 'แม่น้ำปิง', 'แม่น้ำวัง', 'แม่น้ำยม', 'แม่น้ำน่าน', 'แม่น้ำป่าสัก', 'แม่น้ำท่าจีน',
          'แม่น้ำแม่กลอง', 'แม่น้ำบางปะกง', 'แม่น้ำมูล', 'แม่น้ำชี', 'แม่น้ำน้อย', 'แม่น้ำลพบุรี', 'แม่น้ำสะแกกรัง',
          'แม่น้ำปราจีนบุรี', 'แม่น้ำนครนายก', 'แม่น้ำสุพรรณบุรี']
QUERY = '''[out:json][timeout:120];
area["ISO3166-1"="TH"][admin_level=2]->.th;
(way["waterway"="river"]["name"~"^(%s)$"](area.th););
out tags geom;''' % '|'.join(RIVERS)
TOLERANCE = 0.00032   # องศา ≈ 35 ม.

def fetch():
    req = urllib.request.Request('https://overpass-api.de/api/interpreter',
                                 data=urllib.parse.urlencode({'data': QUERY}).encode(),
                                 headers={'User-Agent': 'WaterWatch69/1.0 (river layer build)', 'Accept': 'application/json'})
    with urllib.request.urlopen(req, timeout=240) as res:
        return json.load(res)

def simplify(points, tol):
    """Douglas–Peucker แบบไม่เรียกซ้ำ (เส้นยาวหลายพันจุด)"""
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

def chains(ways):
    """ต่อท่อนที่จุดปลายตรงกับจุดต้นของท่อนถัดไป (คงทิศน้ำไหล)"""
    lines = [[(round(p['lat'], 6), round(p['lon'], 6)) for p in w['geometry']] for w in ways if len(w.get('geometry', [])) > 1]
    by_start = {}
    for i, line in enumerate(lines):
        by_start.setdefault(line[0], []).append(i)
    ends = {line[-1] for line in lines}
    used, out = set(), []
    # เริ่มจากท่อนที่ไม่มีท่อนอื่นมาต่อเข้า (ต้นน้ำของแต่ละช่วง) แล้วค่อยเก็บที่เหลือ
    order = [i for i, line in enumerate(lines) if line[0] not in ends] + list(range(len(lines)))
    for i in order:
        if i in used:
            continue
        chain = list(lines[i]); used.add(i)
        while True:
            nxt = [j for j in by_start.get(chain[-1], []) if j not in used]
            if not nxt:
                break
            used.add(nxt[0]); chain += lines[nxt[0]][1:]
        out.append(chain)
    return out

def main():
    raw = json.load(open(sys.argv[1])) if len(sys.argv) > 1 else fetch()
    by_name = {}
    for el in raw['elements']:
        by_name.setdefault(el['tags']['name'], []).append(el)
    rivers, total = [], 0
    for name in RIVERS:
        if name not in by_name:
            continue
        lines = []
        for chain in chains(by_name[name]):
            pts = simplify(chain, TOLERANCE)
            if len(pts) > 1:
                lines.append([[round(a, 5), round(b, 5)] for a, b in pts]); total += len(pts)
        rivers.append({'name': name, 'lines': lines})
    out = {'source': 'OpenStreetMap contributors (ODbL) ผ่าน Overpass API', 'generated': datetime.date.today().isoformat(),
           'note': 'พิกัด [lat, lng] เรียงตามทิศน้ำไหล', 'rivers': rivers}
    path = __file__.rsplit('/', 2)[0] + '/assets/data/rivers.json'
    json.dump(out, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('wrote', path, 'rivers', len(rivers), 'lines', sum(len(r['lines']) for r in rivers), 'points', total)

if __name__ == '__main__':
    main()
