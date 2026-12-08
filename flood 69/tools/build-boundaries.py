#!/usr/bin/env python3
"""สร้าง assets/data/boundaries.json — เส้นขอบเขตประเทศ จังหวัดทั้งประเทศ และอำเภอรอบกรุงเทพฯ–ภาคกลางตอนล่าง

ใช้:  python3 tools/build-boundaries.py                                   (ดึงจากต้นทางแล้วเขียนไฟล์ — ไฟล์จังหวัดราว 58 MB)
      python3 tools/build-boundaries.py adm0.json adm1.json adm2.geojson   (ใช้ไฟล์ที่ดาวน์โหลดไว้)

ที่มา:
  ประเทศ + จังหวัด — "Thailand country boundary" (COD-AB ของกรมแผนที่ทหาร ฉบับ 21 ก.พ. 2562) เผยแพร่โดย Open Development Thailand
                     https://data.thailand.opendevelopmentmekong.net/th/dataset/thailand-country-boundary (ดึงผ่าน WFS ของ GeoServer)
  อำเภอ            — geoBoundaries gbOpen ADM2 (กรมแผนที่ทหาร / OCHA ROAP, CC BY 3.0 IGO)
ชื่อจังหวัดภาษาไทยมากับข้อมูลต้นทาง (ADM1_TH) · ไฟล์อำเภอให้ชื่อเป็นอักษรโรมัน ชื่อไทยจึงมีเฉพาะ
กรุงเทพฯ ปทุมธานี นนทบุรี สมุทรปราการ และฉะเชิงเทรา (ตาราง AMPHOE_TH) — ที่เหลือเก็บเฉพาะเส้น
"""
import json, sys, urllib.request, datetime

ODM = 'https://data.opendevelopmentmekong.net/geoserver/ODMekong/ows?service=WFS&version=1.0.0&request=GetFeature&outputFormat=application/json&typeName=ODMekong:'
ADM0 = ODM + 'tha_admbnda_adm0_rtsd_20190221'
ADM1 = ODM + 'tha_admbnda_adm1_rtsd_20190221'
ADM2 = 'https://github.com/wmgeolab/geoBoundaries/raw/9469f09/releaseData/gbOpen/THA/ADM2/geoBoundaries-THA-ADM2_simplified.geojson'
AMPHOE_BBOX = (13.2, 99.9, 14.7, 102.0)   # lat0, lng0, lat1, lng1 — ครอบคลุมพื้นที่ที่หน้าแผนที่ใช้บ่อย
TOL_COUNTRY = 0.004      # องศา ≈ 440 ม.
TOL_PROVINCE = 0.0025    # องศา ≈ 270 ม.
MIN_SPAN = 0.03          # องศา ≈ 3 กม. — เกาะ/เศษรูปที่เล็กกว่านี้ไม่เก็บ (ยกเว้นรูปใหญ่สุดของแต่ละหน่วย)
TOL_AMPHOE = 0.0012      # องศา ≈ 130 ม.

TH = {
    '10': 'กรุงเทพมหานคร', '11': 'สมุทรปราการ', '12': 'นนทบุรี', '13': 'ปทุมธานี', '14': 'พระนครศรีอยุธยา', '15': 'อ่างทอง',
    '16': 'ลพบุรี', '17': 'สิงห์บุรี', '18': 'ชัยนาท', '19': 'สระบุรี', '20': 'ชลบุรี', '21': 'ระยอง', '22': 'จันทบุรี',
    '23': 'ตราด', '24': 'ฉะเชิงเทรา', '25': 'ปราจีนบุรี', '26': 'นครนายก', '27': 'สระแก้ว', '30': 'นครราชสีมา',
    '31': 'บุรีรัมย์', '32': 'สุรินทร์', '33': 'ศรีสะเกษ', '34': 'อุบลราชธานี', '35': 'ยโสธร', '36': 'ชัยภูมิ',
    '37': 'อำนาจเจริญ', '38': 'บึงกาฬ', '39': 'หนองบัวลำภู', '40': 'ขอนแก่น', '41': 'อุดรธานี', '42': 'เลย',
    '43': 'หนองคาย', '44': 'มหาสารคาม', '45': 'ร้อยเอ็ด', '46': 'กาฬสินธุ์', '47': 'สกลนคร', '48': 'นครพนม',
    '49': 'มุกดาหาร', '50': 'เชียงใหม่', '51': 'ลำพูน', '52': 'ลำปาง', '53': 'อุตรดิตถ์', '54': 'แพร่', '55': 'น่าน',
    '56': 'พะเยา', '57': 'เชียงราย', '58': 'แม่ฮ่องสอน', '60': 'นครสวรรค์', '61': 'อุทัยธานี', '62': 'กำแพงเพชร',
    '63': 'ตาก', '64': 'สุโขทัย', '65': 'พิษณุโลก', '66': 'พิจิตร', '67': 'เพชรบูรณ์', '70': 'ราชบุรี',
    '71': 'กาญจนบุรี', '72': 'สุพรรณบุรี', '73': 'นครปฐม', '74': 'สมุทรสาคร', '75': 'สมุทรสงคราม', '76': 'เพชรบุรี',
    '77': 'ประจวบคีรีขันธ์', '80': 'นครศรีธรรมราช', '81': 'กระบี่', '82': 'พังงา', '83': 'ภูเก็ต', '84': 'สุราษฎร์ธานี',
    '85': 'ระนอง', '86': 'ชุมพร', '90': 'สงขลา', '91': 'สตูล', '92': 'ตรัง', '93': 'พัทลุง', '94': 'ปัตตานี',
    '95': 'ยะลา', '96': 'นราธิวาส',
}

# ชื่อเขต/อำเภอภาษาไทย: {จังหวัด: {ชื่ออักษรโรมันในไฟล์ต้นทาง: ชื่อไทย}}
AMPHOE_TH = {
    'กรุงเทพมหานคร': {
        'Bang Bon': 'บางบอน', 'Bang Kapi': 'บางกะปิ', 'Bang Khae': 'บางแค', 'Bang Khen': 'บางเขน', 'Bang Kho Laem': 'บางคอแหลม',
        'Bang Khun Thian': 'บางขุนเทียน', 'Bang Na': 'บางนา', 'Bang Phlat': 'บางพลัด', 'Bang Rak': 'บางรัก', 'Bang Sue': 'บางซื่อ',
        'Bangkok Noi': 'บางกอกน้อย', 'Bangkok Yai': 'บางกอกใหญ่', 'Bueng Kum': 'บึงกุ่ม', 'Chatuchak': 'จตุจักร', 'Chom Thong': 'จอมทอง',
        'Din Daeng': 'ดินแดง', 'Don Mueang': 'ดอนเมือง', 'Dusit': 'ดุสิต', 'Huai Khwang': 'ห้วยขวาง', 'Khan Na Yao': 'คันนายาว',
        'Khlong Sam Wa': 'คลองสามวา', 'Khlong San': 'คลองสาน', 'Khlong Toei': 'คลองเตย', 'Lak Si': 'หลักสี่', 'Lat Krabang': 'ลาดกระบัง',
        'Lat Phrao': 'ลาดพร้าว', 'Min Buri': 'มีนบุรี', 'Nong Chok': 'หนองจอก', 'Nong Khaem': 'หนองแขม', 'Pathum Wan': 'ปทุมวัน',
        'Phasi Charoen': 'ภาษีเจริญ', 'Phaya Thai': 'พญาไท', 'Phra Khanong': 'พระโขนง', 'Phra Nakhon': 'พระนคร',
        'Pom Prap Sattru Phai': 'ป้อมปราบศัตรูพ่าย', 'Prawet': 'ประเวศ', 'Rat Burana': 'ราษฎร์บูรณะ', 'Ratchathewi': 'ราชเทวี',
        'Sai Mai': 'สายไหม', 'Samphanthawong': 'สัมพันธวงศ์', 'Saphan Sung': 'สะพานสูง', 'Sathon': 'สาทร', 'Suan Luang': 'สวนหลวง',
        'Taling Chan': 'ตลิ่งชัน', 'Thawi Watthana': 'ทวีวัฒนา', 'Thon Buri': 'ธนบุรี', 'Thung Khru': 'ทุ่งครุ', 'Vadhana': 'วัฒนา',
        'Wang Thonglang': 'วังทองหลาง', 'Yan Nawa': 'ยานนาวา',
    },
    'ปทุมธานี': {'Khlong Luang': 'คลองหลวง', 'Lam Luk Ka': 'ลำลูกกา', 'Lat Lum Kaeo': 'ลาดหลุมแก้ว', 'Mueang Pathum Thani': 'เมืองปทุมธานี',
                 'Nong Suea': 'หนองเสือ', 'Sam Khok': 'สามโคก', 'Thanyaburi': 'ธัญบุรี'},
    'นนทบุรี': {'Bang Bua Thong': 'บางบัวทอง', 'Bang Kruai': 'บางกรวย', 'Bang Yai': 'บางใหญ่', 'Mueang Nonthaburi': 'เมืองนนทบุรี',
                'Pak Kret': 'ปากเกร็ด', 'Sai Noi': 'ไทรน้อย'},
    'สมุทรปราการ': {'Bang Bo': 'บางบ่อ', 'Bang Phli': 'บางพลี', 'Bang Sao Thong': 'บางเสาธง', 'Mueang Samut Prakan': 'เมืองสมุทรปราการ',
                    'Phra Pradaeng': 'พระประแดง', 'Phra Samut Chedi': 'พระสมุทรเจดีย์'},
    'ฉะเชิงเทรา': {'Ban Pho': 'บ้านโพธิ์', 'Bang Khla': 'บางคล้า', 'Bang Nam Priao': 'บางน้ำเปรี้ยว', 'Bang Pakong': 'บางปะกง',
                   'Khlong Khuean': 'คลองเขื่อน', 'Mueang Chachoengsao': 'เมืองฉะเชิงเทรา', 'Phanom Sarakham': 'พนมสารคาม',
                   'Plaeng Yao': 'แปลงยาว', 'Ratchasan': 'ราชสาส์น', 'Sanam Chai Khet': 'สนามชัยเขต', 'Tha Takiap': 'ท่าตะเกียบ'},
}

def load(src):
    if src.startswith('http'):
        req = urllib.request.Request(src, headers={'User-Agent': 'WaterWatch69/1.0 (boundary layer build)'})
        with urllib.request.urlopen(req, timeout=240) as res:
            return json.load(res)
    with open(src, encoding='utf-8') as fh:
        return json.load(fh)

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
            d = abs(dy * (px - ax) - dx * (py - ay)) / norm if norm else ((px - ax) ** 2 + (py - ay) ** 2) ** 0.5
            if d > best:
                best, idx = d, i
        if idx != -1 and best > tol:
            keep[idx] = True
            stack.append((a, idx)); stack.append((idx, b))
    return [p for p, k in zip(points, keep) if k]

def polygons(geom):
    return geom['coordinates'] if geom['type'] == 'MultiPolygon' else [geom['coordinates']]

def rings(geom, tol, min_points=4, min_span=0.0):
    """วงนอกของแต่ละรูป (ไม่เก็บรู) เป็น [lat, lng] ทศนิยม 4 ตำแหน่ง — ตัดเกาะ/เศษเล็ก ๆ ออก แต่เก็บรูปใหญ่สุดไว้เสมอ"""
    out = []
    polys = sorted(polygons(geom), key=lambda p: -len(p[0]))
    for i, poly in enumerate(polys):
        outer = [(p[0], p[1]) for p in poly[0]]
        if i and min_span:
            xs = [p[0] for p in outer]; ys = [p[1] for p in outer]
            if max(xs) - min(xs) < min_span and max(ys) - min(ys) < min_span:
                continue
        ring = simplify(outer, tol)
        if len(ring) >= min_points:
            out.append([[round(y, 4), round(x, 4)] for x, y in ring])
    return out

def inside(x, y, ring):
    hit = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]; xj, yj = ring[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            hit = not hit
        j = i
    return hit

def centroid(geom):
    ring = max((p[0] for p in polygons(geom)), key=len)
    return sum(p[0] for p in ring) / len(ring), sum(p[1] for p in ring) / len(ring)

def main():
    args = sys.argv[1:]
    adm0 = load(args[0] if len(args) > 0 else ADM0)
    adm1 = load(args[1] if len(args) > 1 else ADM1)
    adm2 = load(args[2] if len(args) > 2 else ADM2)
    country = []
    for f in adm0['features']:
        country += rings(f['geometry'], TOL_COUNTRY, min_span=MIN_SPAN)
    provinces, shapes = [], []
    for f in adm1['features']:
        props = f['properties']
        # ODM/COD-AB ให้ชื่อไทยมาเลย · ไฟล์ geoBoundaries (ทางเลือกสำรอง) มีแต่รหัส ISO
        name = props.get('ADM1_TH') or TH.get(str(props.get('shapeISO', '')).replace('TH-', ''))
        if not name:
            print('ไม่รู้จักจังหวัด:', props, file=sys.stderr)
            continue
        r = rings(f['geometry'], TOL_PROVINCE, min_span=MIN_SPAN)
        lats = [p[0] for ring in r for p in ring]; lngs = [p[1] for ring in r for p in ring]
        provinces.append({'name': name, 'bbox': [min(lats), min(lngs), max(lats), max(lngs)], 'rings': r})
        # รูปเต็ม (ลดจุดเล็กน้อย) ไว้ตรวจว่าอำเภออยู่ในจังหวัดใด
        shapes.append((name, [simplify([(p[0], p[1]) for p in poly[0]], 0.0005) for poly in polygons(f['geometry']) if len(poly[0]) > 50]))
    provinces.sort(key=lambda p: p['name'])

    lat0, lng0, lat1, lng1 = AMPHOE_BBOX
    amphoe = []
    for f in adm2['features']:
        cx, cy = centroid(f['geometry'])
        if not (lat0 <= cy <= lat1 and lng0 <= cx <= lng1):
            continue
        province = next((name for name, outer in shapes if any(inside(cx, cy, ring) for ring in outer)), '')
        en = f['properties'].get('shapeName', '')
        r = rings(f['geometry'], TOL_AMPHOE)
        if not r:
            continue
        lats = [p[0] for ring in r for p in ring]; lngs = [p[1] for ring in r for p in ring]
        amphoe.append({'en': en, 'name': AMPHOE_TH.get(province, {}).get(en, ''), 'province': province,
                       'bbox': [min(lats), min(lngs), max(lats), max(lngs)], 'rings': r})

    out = {
        'generated': datetime.date.today().isoformat(),
        'source': 'ประเทศและจังหวัด: Thailand country boundary (COD-AB กรมแผนที่ทหาร 2562) ผ่าน Open Development Thailand · อำเภอ: geoBoundaries gbOpen (กรมแผนที่ทหาร / OCHA ROAP, CC BY 3.0 IGO)',
        'country': country,
        'amphoeBbox': list(AMPHOE_BBOX),
        'provinces': provinces,
        'amphoe': amphoe,
    }
    path = __file__.rsplit('/tools/', 1)[0] + '/assets/data/boundaries.json'
    with open(path, 'w', encoding='utf-8') as fh:
        json.dump(out, fh, ensure_ascii=False, separators=(',', ':'))
    points = sum(len(r) for p in provinces for r in p['rings']), sum(len(r) for a in amphoe for r in a['rings'])
    print(f'ประเทศ {len(country)} รูป ({sum(len(r) for r in country)} จุด)')
    named = sum(1 for a in amphoe if a['name'])
    print(f'{len(provinces)} จังหวัด ({points[0]} จุด) · {len(amphoe)} อำเภอ ({points[1]} จุด, มีชื่อไทย {named}) → {path}')

if __name__ == '__main__':
    main()
