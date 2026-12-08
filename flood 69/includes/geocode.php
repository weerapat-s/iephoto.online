<?php
/**
 * หาพิกัดของสถานที่ที่ข่าว/ประกาศเอ่ยถึง — ใช้โดย api/events.php และ api/power.php
 *
 *   geoResolve($place, $district, $province, $title)  คืน ['lat','lng','precision','label','outline'] หรือ null
 *       outline = รูปร่างของสถานที่จาก OpenStreetMap ถ้ามี: ['t' => 'poly' (ขอบเขตอาคาร/ลาน) | 'line' (แนวถนน), 'pts' => [[lat,lng],…]]
 *       precision: 'venue' สถานที่จัดงานที่รู้จัก (config/venues.json) · 'point' จุด/ถนน/ซอยจากบริการค้นหา · 'place' ย่าน ·
 *                  'district' เขต/อำเภอ · 'province' จังหวัด (ใช้บอกพื้นที่กว้าง ๆ เท่านั้น ไม่วาดรัศมี)
 *   geoSearchBudget($n)   จำนวนครั้งที่ยอมถามบริการค้นหาภายนอกในคำขอนี้ (ปกติ 0 = ใช้เฉพาะที่จำไว้)
 *
 * บริการค้นหา: Longdo Map ก่อน (ชื่อสถานที่ ซอย จุดสังเกตในไทยละเอียดกว่า — includes/longdo.php) แล้วจึง Nominatim ของ OpenStreetMap
 * — Longdo ใช้ไม่ได้ (key หมดอายุ/ถูกปฏิเสธ) = ใช้ Nominatim อย่างเดียวเหมือนเดิม · Nominatim ไม่เกิน 1 คำขอ/วินาที และจำผลไว้ 30 วัน (ทั้งที่พบและไม่พบ) ตามเงื่อนไขการใช้งาน
 */
require_once __DIR__ . '/longdo.php';
function geoTables(): array {
    static $t = null;
    if ($t !== null) return $t;
    $gz = json_decode((string) @file_get_contents(__DIR__ . '/../config/gazetteer.json'), true) ?: [];
    $venues = json_decode((string) @file_get_contents(__DIR__ . '/../config/venues.json'), true)['venues'] ?? [];
    $provinces = $gz['provinces'] ?? [];
    foreach (['กรุงเทพ' => 'กรุงเทพมหานคร', 'กทม' => 'กรุงเทพมหานคร', 'อยุธยา' => 'พระนครศรีอยุธยา', 'โคราช' => 'นครราชสีมา'] as $alias => $name) {
        if (isset($provinces[$name])) $provinces[$alias] = $provinces[$name];
    }
    if (!isset($provinces['กรุงเทพมหานคร'])) $provinces['กรุงเทพมหานคร'] = $gz['aliases']['กรุงเทพ'] ?? [13.7563, 100.5018];
    uksort($provinces, fn($a, $b) => mb_strlen($b) <=> mb_strlen($a));
    return $t = ['venues' => $venues, 'places' => ($gz['places'] ?? []) + array_diff_key($gz['aliases'] ?? [], ['กรุงเทพ' => 1, 'กทม' => 1, 'อยุธยา' => 1, 'โคราช' => 1]),
        'districts' => $gz['bangkokDistricts'] ?? [], 'provinces' => $provinces, 'needPrefix' => $gz['needPrefix'] ?? []];
}

function geoSearchBudget(?int $set = null): int {
    static $left = 0;
    if ($set !== null) $left = $set;
    return $left;
}

/** ย่อรูปร่าง GeoJSON ของผลค้นหาเป็นวง/เส้นเดียว (ไม่เกิน 70 จุด) — ไม่เก็บรูปที่กว้างเกิน ~3 กม. (เขต/ตำบล ไม่ใช่สถานที่) */
function geoShape($geo): ?array {
    if (!is_array($geo)) return null;
    $type = (string) ($geo['type'] ?? ''); $c = $geo['coordinates'] ?? null;
    $rings = $type === 'Polygon' ? [$c[0] ?? []] : ($type === 'MultiPolygon' ? array_map(fn($p) => $p[0] ?? [], (array) $c) : ($type === 'LineString' ? [$c] : ($type === 'MultiLineString' ? (array) $c : [])));
    $best = [];
    foreach ($rings as $r) if (is_array($r) && count($r) > count($best)) $best = $r;
    if (count($best) < 2) return null;
    $pts = [];
    $step = max(1, (int) ceil(count($best) / 70));
    foreach ($best as $i => $xy) if ($i % $step === 0 || $i === count($best) - 1) $pts[] = [round((float) $xy[1], 5), round((float) $xy[0], 5)];
    $lats = array_column($pts, 0); $lngs = array_column($pts, 1);
    if ((max($lats) - min($lats)) * 111 > 3 || (max($lngs) - min($lngs)) * 108 > 3) return null;
    return ['t' => str_contains($type, 'Polygon') ? 'poly' : 'line', 'pts' => $pts];
}

/** ถาม Nominatim (จำผลไว้ในไฟล์) — คืน [lat, lng, ชนิด, รูปร่างหรือ null] หรือ null · ไม่ถามเมื่อหมดโควตาของคำขอนี้ */
function geoSearch(string $query): ?array {
    $query = trim(preg_replace('/\s+/u', ' ', $query));
    if (mb_strlen($query) < 4) return null;
    $file = __DIR__ . '/../cache/geocode.json';
    static $cache = null;
    if ($cache === null) $cache = json_decode((string) @file_get_contents($file), true) ?: [];
    $key = md5('v2:' . mb_strtolower($query));
    if (isset($cache[$key]) && $cache[$key]['t'] > time() - 30 * 86400) return $cache[$key]['r'];
    if (geoSearchBudget() < 1) return null;
    geoSearchBudget(geoSearchBudget() - 1);
    // เว้นระยะอย่างน้อย 1.1 วินาทีจากคำขอก่อนหน้า (ทั้งเซิร์ฟเวอร์ ไม่ใช่เฉพาะคำขอนี้)
    $lock = fopen($file . '.lock', 'c');
    if ($lock) { flock($lock, LOCK_EX); $wait = 1.1 - (microtime(true) - (float) @filemtime($file . '.lock')); if ($wait > 0 && $wait < 2) usleep((int) ($wait * 1e6)); }
    $ch = curl_init('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=th&accept-language=th&polygon_geojson=1&polygon_threshold=0.00005&q=' . rawurlencode($query));
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
        CURLOPT_USERAGENT => 'WaterWatch69/1.0 (event geocoding; cached 30 days)']);
    $body = curl_exec($ch); $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE); unset($ch);
    if ($lock) { @touch($file . '.lock'); flock($lock, LOCK_UN); }
    if ($status !== 200 || !is_string($body)) return null;                         // บริการล่ม — ไม่จำผล รอบหน้าลองใหม่
    $hit = json_decode($body, true)[0] ?? null;
    $result = null;
    if (is_array($hit) && is_numeric($hit['lat'] ?? null) && is_numeric($hit['lon'] ?? null)) {
        $kind = (string) ($hit['addresstype'] ?? $hit['type'] ?? '');
        // ผลที่เป็นทั้งจังหวัด/ประเทศ ไม่ใช่ตำแหน่งของสถานที่ที่ถาม
        if (!in_array($kind, ['state', 'province', 'country', 'region'], true)) {
            $area = in_array($kind, ['city', 'town', 'municipality', 'county', 'district', 'suburb', 'city_district', 'subdistrict', 'village', 'quarter'], true);
            $result = [round((float) $hit['lat'], 5), round((float) $hit['lon'], 5), $area ? 'district' : 'point', $area ? null : geoShape($hit['geojson'] ?? null)];
        }
    }
    $cache[$key] = ['t' => time(), 'r' => $result, 'q' => mb_substr($query, 0, 80)];
    if (count($cache) > 3000) { uasort($cache, fn($a, $b) => $b['t'] <=> $a['t']); $cache = array_slice($cache, 0, 2500, true); }
    @file_put_contents($file, json_encode($cache, JSON_UNESCAPED_UNICODE), LOCK_EX);
    return $result;
}

function geoResolve(string $place, string $district = '', string $province = '', string $title = ''): ?array {
    $t = geoTables();
    $place = trim($place); $district = trim(preg_replace('/^(เขต|อำเภอ|อ\.)\s*/u', '', trim($district))); $province = trim(preg_replace('/^(จังหวัด|จ\.)\s*/u', '', trim($province)));
    $text = $place . ' ' . $title;
    // ข่าวระบุจังหวัดอื่นที่อยู่ไกล = ข้ามสถานที่/ย่าน/เขตของกรุงเทพฯ ที่ชื่อบังเอิญตรงกัน (กัน "ปากข้าวสาร จ.อยุธยา" ไปปักที่ถนนข้าวสาร)
    $named = $province !== '' && !in_array($province, ['กรุงเทพมหานคร', 'กรุงเทพ', 'กทม'], true) ? ($t['provinces'][$province] ?? null) : null;
    $namedName = $named ? $province : null;
    if (!$named && $province === '') foreach ($t['provinces'] as $name => $ll) {
        if (in_array($name, ['กรุงเทพมหานคร', 'กรุงเทพ', 'กทม'], true)) continue;
        $hit = in_array($name, $t['needPrefix'], true) ? (bool) preg_match('/(จ\.|จังหวัด)\s*' . preg_quote($name, '/') . '/u', $text) : mb_strpos($text, $name) !== false;
        if ($hit) { $named = $ll; $namedName = $name; break; }
    }
    // จุดของย่าน/เขต/สถานที่ที่ห่างจุดกลางของจังหวัดที่ข่าวระบุเกิน 30 กม. = คนละที่ (จังหวัดรอบกรุงเทพฯ อยู่ใกล้กันมาก จึงใช้ระยะสั้น)
    $far = fn(array $ll) => $named && hypot(($ll[0] - $named[0]) * 110.6, ($ll[1] - $named[1]) * 108) > 30;
    // 1) สถานที่จัดงาน/จุดชุมนุมที่รู้จัก
    foreach ($t['venues'] as $v) {
        if ($namedName && !empty($v['province']) && mb_strpos((string) $v['province'], $namedName) === false && mb_strpos($namedName, (string) $v['province']) === false) continue;
        if ($far([(float) $v['lat'], (float) $v['lng']])) continue;
        if (@preg_match('/' . str_replace('/', '\\/', (string) $v['match']) . '/iu', $text) === 1) {
            // รูปร่างของสถานที่: ถามบริการค้นหาด้วยชื่อสถานที่ (ใช้เฉพาะเมื่อผลอยู่ห่างพิกัดที่ตั้งไว้ไม่เกิน ~1 กม.)
            $hit = geoSearch((string) $v['name'] . ' ' . (string) ($v['province'] ?? ''));
            $ok = $hit && !empty($hit[3]) && abs($hit[0] - $v['lat']) < 0.01 && abs($hit[1] - $v['lng']) < 0.01;
            return ['lat' => (float) $v['lat'], 'lng' => (float) $v['lng'], 'precision' => 'venue', 'label' => (string) $v['name'], 'cap' => (int) ($v['cap'] ?? 0), 'outline' => $ok ? $hit[3] : null];
        }
    }
    // 2) บริการค้นหา: ชื่อสถานที่/ถนนที่ระบุ (ต้องมีจังหวัดหรือเขตกำกับ กันชื่อซ้ำ)
    //    2a) Longdo — ผลต้องอยู่ในจังหวัด/เขตที่ข่าวระบุ (longdoBest) · จำผลไว้ 14 วัน · ไม่เกิน 15 คำค้นใหม่ต่อคำขอ
    static $longdoLeft = 15;
    if (mb_strlen($place) >= 3 && ($province !== '' || $district !== '') && $longdoLeft > 0) {
        $longdoLeft--;
        $ref = $t['provinces'][$province] ?? ($province === '' ? $t['provinces']['กรุงเทพมหานคร'] ?? null : null);
        $hits = longdoSearch($place, $ref[0] ?? null, $ref[1] ?? null, 6);
        $best = $hits ? longdoBest($hits, $place, $district, $province) : null;
        if ($best) {
            // รูปร่างของสถานที่ยังมาจาก OpenStreetMap (ถ้าจำไว้แล้วหรือยังมีโควตา) เมื่อผลอยู่ใกล้จุดของ Longdo ไม่เกิน ~300 ม.
            $osm = geoSearch(trim($place . ' ' . ($district !== '' ? $district . ' ' : '') . $province));
            $outline = $osm && !empty($osm[3]) && abs($osm[0] - $best['lat']) < 0.003 && abs($osm[1] - $best['lng']) < 0.003 ? $osm[3] : null;
            return ['lat' => $best['lat'], 'lng' => $best['lng'], 'precision' => 'point', 'label' => $place, 'outline' => $outline, 'via' => 'longdo', 'poi' => $best['name']];
        }
    }
    if (mb_strlen($place) >= 4 && ($province !== '' || $district !== '')) {
        $hit = geoSearch(trim($place . ' ' . ($district !== '' ? $district . ' ' : '') . $province));
        if ($hit) return ['lat' => $hit[0], 'lng' => $hit[1], 'precision' => $hit[2], 'label' => $place, 'outline' => $hit[3] ?? null];
    }
    // 3) ย่านที่ข่าวเรียกบ่อย · เขตของกรุงเทพฯ
    foreach ($t['places'] as $name => $ll) if (mb_strpos($text, $name) !== false && !$far($ll)) return ['lat' => $ll[0], 'lng' => $ll[1], 'precision' => 'place', 'label' => 'ย่าน' . $name];
    foreach ($t['districts'] as $name => $ll) {
        if ($far($ll)) break;
        if ($district === $name || mb_strpos($text, 'เขต' . $name) !== false) return ['lat' => $ll[0], 'lng' => $ll[1], 'precision' => 'district', 'label' => 'เขต' . $name];
    }
    // 4) อำเภอ (ผ่านบริการค้นหา) · จังหวัด
    if ($district !== '' && $province !== '') {
        $hit = geoSearch('อำเภอ' . $district . ' ' . $province);
        if ($hit) return ['lat' => $hit[0], 'lng' => $hit[1], 'precision' => 'district', 'label' => 'อ.' . $district . ' จ.' . $province];
    }
    foreach ($t['provinces'] as $name => $ll) {
        $inTitle = in_array($name, $t['needPrefix'], true) ? (bool) preg_match('/(จ\.|จังหวัด)\s*' . preg_quote($name, '/') . '/u', $text) : mb_strpos($text, $name) !== false;
        if ($province === $name || $inTitle) return ['lat' => $ll[0], 'lng' => $ll[1], 'precision' => 'province', 'label' => 'จ.' . ($name === 'กทม' || $name === 'กรุงเทพ' ? 'กรุงเทพมหานคร' : $name)];
    }
    return null;
}
