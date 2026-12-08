<?php
/**
 * คุณภาพอากาศ — AQI, PM2.5, PM10, O3, CO, NO2, SO2
 *
 *   ?src=stations   สถานีตรวจวัดคุณภาพอากาศของกรมควบคุมมลพิษ (Air4Thai) และ กทม. ~170 สถานีทั่วประเทศ — ค่าที่เครื่องวัดได้ รายชั่วโมง
 *                   + เมืองหลักของประเทศรอบข้าง 18 เมือง จากแบบจำลอง CAMS ผ่าน Open-Meteo (model: true — ไม่ใช่ค่าที่วัดได้) — แคช 15 นาที
 *
 * หน่วย: PM2.5, PM10 = µg/m³ · O3, NO2, SO2 = ppb · CO = ppm (เมืองรอบข้างแปลงจาก µg/m³ ที่ 25 °C แล้ว)
 * aqi = ดัชนีคุณภาพอากาศของไทย (กรมควบคุมมลพิษ) · cls: 1 ดีมาก (0–25) · 2 ดี (26–50) · 3 ปานกลาง (51–100) · 4 เริ่มมีผลกระทบต่อสุขภาพ (101–200) · 5 มีผลกระทบต่อสุขภาพ (> 200) · 0 ไม่มีค่า
 * เมืองรอบข้างคำนวณ aqi จาก PM2.5 รายชั่วโมงด้วยเกณฑ์ของไทย (ดัชนีทางการใช้ค่าเฉลี่ย 24 ชม.) จึงเป็นค่าโดยประมาณ
 */
@ini_set('display_errors', '0');
date_default_timezone_set('Asia/Bangkok');
require_once __DIR__ . '/../includes/api-cache.php';

if (($_GET['src'] ?? 'stations') !== 'stations') apiFail(400, 'ระบุ src=stations');

/** ดัชนีคุณภาพอากาศไทยจาก PM2.5 (µg/m³) — ช่วงค่าตามประกาศกรมควบคุมมลพิษ พ.ศ. 2566 */
function airAqiFromPm25(?float $pm): ?int {
    if ($pm === null || $pm < 0) return null;
    foreach ([[0, 15, 0, 25], [15.1, 25, 26, 50], [25.1, 37.5, 51, 100], [37.6, 75, 101, 200]] as [$lo, $hi, $a, $b]) {
        if ($pm <= $hi) return (int) round($a + ($b - $a) * (max($pm, $lo) - $lo) / ($hi - $lo));
    }
    return (int) round(200 + ($pm - 75));
}
function airClass(?int $aqi): int {
    return $aqi === null ? 0 : ($aqi <= 25 ? 1 : ($aqi <= 50 ? 2 : ($aqi <= 100 ? 3 : ($aqi <= 200 ? 4 : 5))));
}

apiCached(__DIR__ . '/../cache/air_stations.json', 900, function () {
    $near = [
        ['เวียงจันทน์', 'ลาว', 17.97, 102.63], ['หลวงพระบาง', 'ลาว', 19.89, 102.14], ['ปากเซ', 'ลาว', 15.12, 105.80],
        ['ย่างกุ้ง', 'เมียนมา', 16.84, 96.17], ['เนปยีดอ', 'เมียนมา', 19.75, 96.10], ['มัณฑะเลย์', 'เมียนมา', 21.96, 96.09], ['ท่าขี้เหล็ก', 'เมียนมา', 20.45, 99.88], ['ทวาย', 'เมียนมา', 14.08, 98.20],
        ['พนมเปญ', 'กัมพูชา', 11.56, 104.92], ['เสียมราฐ', 'กัมพูชา', 13.36, 103.86],
        ['ฮานอย', 'เวียดนาม', 21.03, 105.85], ['ดานัง', 'เวียดนาม', 16.05, 108.20], ['โฮจิมินห์', 'เวียดนาม', 10.82, 106.63],
        ['กัวลาลัมเปอร์', 'มาเลเซีย', 3.14, 101.69], ['ปีนัง', 'มาเลเซีย', 5.41, 100.33], ['สิงคโปร์', 'สิงคโปร์', 1.35, 103.82],
        ['คุนหมิง', 'จีน', 25.04, 102.71], ['เชียงรุ่ง', 'จีน', 22.01, 100.80],
    ];
    $res = apiFetch([
        'pcd' => 'https://air4thai.pcd.go.th/services/getNewAQI_JSON.php',
        // สำเนาข้อมูลชุดเดียวกันที่ ปภ. เผยแพร่ — ใช้เมื่อดึงจากกรมควบคุมมลพิษตรงไม่ได้ (เครื่องของ Air4Thai ส่งใบรับรองไม่ครบสาย ซึ่ง PHP บางเครื่องตรวจไม่ผ่าน)
        'ddpm' => 'https://cctv.disaster.go.th/api/air-quality',
        'cams' => 'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=' . implode(',', array_column($near, 2)) . '&longitude=' . implode(',', array_column($near, 3))
            . '&current=pm2_5,pm10,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone&timezone=Asia%2FBangkok',
    ], 30);
    $pcd = json_decode(preg_replace('/^\xEF\xBB\xBF/', '', $res['pcd'] ?? ''), true);
    $via = 'air4thai';
    if (!is_array($pcd['stations'] ?? null)) {
        // แปลงรูปแบบของ ปภ. ให้เหมือนของ Air4Thai
        $mirror = json_decode($res['ddpm'] ?? '', true);
        if (!is_array($mirror['stations'] ?? null)) return null;
        $via = 'ddpm';
        $pcd = ['stations' => array_map(function ($s) {
            $m = $s['metrics'] ?? [];
            $last = ['date' => $s['last']['date'] ?? '', 'time' => $s['last']['time'] ?? '', 'AQI' => ['aqi' => $m['aqi']['aqi'] ?? null, 'param' => $m['aqi']['param'] ?? '']];
            foreach (['PM25' => 'pm25', 'PM10' => 'pm10', 'O3' => 'o3', 'CO' => 'co', 'NO2' => 'no2', 'SO2' => 'so2'] as $to => $from) $last[$to] = ['value' => $m[$from]['value'] ?? null];
            return ['stationID' => $s['stationId'] ?? '', 'nameTH' => $s['nameTH'] ?? '', 'areaTH' => $s['areaTH'] ?? '', 'stationType' => $s['stationType'] ?? '',
                'lat' => $s['lat'] ?? 0, 'long' => $s['long'] ?? 0, 'AQILast' => $last];
        }, $mirror['stations'])];
    }

    // ต้นทางใช้ -1 / "-" / "N/A" แทนไม่มีค่า
    $val = fn($v, int $dp = 1) => is_numeric($v) && (float) $v >= 0 ? round((float) $v, $dp) : null;
    $items = [];
    foreach ($pcd['stations'] as $s) {
        $lat = (float) ($s['lat'] ?? 0); $lng = (float) ($s['long'] ?? 0);
        $id = (string) ($s['stationID'] ?? '');
        $last = $s['AQILast'] ?? null;
        if (!is_array($last) || !preg_match('/^[A-Za-z0-9_-]{1,12}$/', $id) || $lat < 5 || $lat > 21 || $lng < 97 || $lng > 106) continue;
        $ts = strtotime(($last['date'] ?? '') . ' ' . ($last['time'] ?? ''));
        // สถานีที่ไม่ส่งค่าเกิน 6 ชม. = ไม่มีค่าปัจจุบัน (ต้นทางยังคงค่าครั้งสุดท้ายไว้)
        $fresh = $ts && time() - $ts < 6 * 3600;
        $aqi = $fresh && is_numeric($last['AQI']['aqi'] ?? null) && (int) $last['AQI']['aqi'] >= 0 ? (int) $last['AQI']['aqi'] : null;
        $area = trim((string) ($s['areaTH'] ?? ''));
        $province = str_contains($area, ',') ? trim(substr($area, strrpos($area, ',') + 1)) : '';
        $it = ['id' => $id, 'name' => trim((string) ($s['nameTH'] ?? '')) ?: $id, 'area' => $area,
            'province' => $province === 'กรุงเทพฯ' ? 'กรุงเทพมหานคร' : $province, 'country' => 'ไทย',
            'lat' => round($lat, 5), 'lng' => round($lng, 5), 'owner' => ($s['stationType'] ?? '') === 'BKK' ? 'กทม.' : 'กรมควบคุมมลพิษ',
            't' => $ts ? date('c', $ts) : null, 'aqi' => $aqi, 'cls' => airClass($aqi),
            'main' => $aqi !== null ? (['PM25' => 'PM2.5', 'PM10' => 'PM10', 'O3' => 'O3', 'CO' => 'CO', 'NO2' => 'NO2', 'SO2' => 'SO2'][$last['AQI']['param'] ?? ''] ?? null) : null];
        foreach (['pm25' => ['PM25', 1], 'pm10' => ['PM10', 0], 'o3' => ['O3', 0], 'co' => ['CO', 2], 'no2' => ['NO2', 0], 'so2' => ['SO2', 0]] as $key => [$src, $dp]) {
            $it[$key] = $fresh ? $val($last[$src]['value'] ?? null, $dp) : null;
        }
        $items[] = $it;
    }
    if (count($items) < 30) return null;

    // เมืองรอบข้าง: แบบจำลอง CAMS ให้ทุกค่าเป็น µg/m³ — แปลงก๊าซเป็น ppb/ppm (25 °C, 1 atm: ppb = µg/m³ × 24.45 / มวลโมเลกุล)
    $cams = json_decode($res['cams'] ?? '', true);
    $model = 0;
    if (is_array($cams) && isset($cams[0]['current'])) {
        $ppb = fn($v, float $mw) => is_numeric($v) && $v >= 0 ? (float) $v * 24.45 / $mw : null;
        foreach ($near as $i => [$name, $country, $lat, $lng]) {
            $c = $cams[$i]['current'] ?? null;
            if (!is_array($c)) continue;
            $pm = $val($c['pm2_5'] ?? null);
            $aqi = airAqiFromPm25($pm);
            $co = $ppb($c['carbon_monoxide'] ?? null, 28.01);
            $items[] = ['id' => 'cams-' . $i, 'name' => $name, 'area' => $country, 'province' => '', 'country' => $country, 'lat' => $lat, 'lng' => $lng,
                'owner' => 'แบบจำลอง CAMS', 'model' => true, 't' => isset($c['time']) ? $c['time'] . ':00+07:00' : null,
                'aqi' => $aqi, 'cls' => airClass($aqi), 'main' => $aqi !== null ? 'PM2.5' : null,
                'pm25' => $pm, 'pm10' => $val($c['pm10'] ?? null, 0), 'o3' => $val($ppb($c['ozone'] ?? null, 48.0), 0), 'co' => $co !== null ? round($co / 1000, 2) : null,
                'no2' => $val($ppb($c['nitrogen_dioxide'] ?? null, 46.01), 0), 'so2' => $val($ppb($c['sulphur_dioxide'] ?? null, 64.07), 0)];
            $model++;
        }
    }

    $thai = array_values(array_filter($items, fn($it) => empty($it['model']) && $it['aqi'] !== null));
    $count = [0, 0, 0, 0, 0, 0];
    foreach ($items as $it) if (empty($it['model'])) $count[$it['cls']]++;
    usort($thai, fn($a, $b) => $b['aqi'] <=> $a['aqi']);
    $pm = array_values(array_filter(array_column($thai, 'pm25'), fn($v) => $v !== null));
    $brief = fn($it) => ['id' => $it['id'], 'name' => $it['name'], 'province' => $it['province'], 'aqi' => $it['aqi'], 'pm25' => $it['pm25'], 'lat' => $it['lat'], 'lng' => $it['lng']];
    // จังหวัดที่มีสถานีเกินเกณฑ์ (AQI > 100)
    $bad = [];
    foreach ($thai as $it) if ($it['aqi'] > 100 && $it['province'] !== '') $bad[$it['province']] = max($bad[$it['province']] ?? 0, $it['aqi']);
    arsort($bad);
    return [
        'via' => $via, 'count' => count($items), 'measured' => count($items) - $model, 'model' => $model, 'reporting' => count($thai),
        'byClass' => ['none' => $count[0], 'verygood' => $count[1], 'good' => $count[2], 'moderate' => $count[3], 'unhealthy' => $count[4], 'veryunhealthy' => $count[5]],
        'worst' => array_map($brief, array_slice($thai, 0, 5)), 'best' => $thai ? $brief($thai[count($thai) - 1]) : null,
        'avgPm25' => $pm ? round(array_sum($pm) / count($pm), 1) : null, 'overLimit' => array_keys($bad),
        'classes' => [1 => 'ดีมาก (0–25)', 2 => 'ดี (26–50)', 3 => 'ปานกลาง (51–100)', 4 => 'เริ่มมีผลกระทบต่อสุขภาพ (101–200)', 5 => 'มีผลกระทบต่อสุขภาพ (> 200)'],
        'units' => ['pm25' => 'µg/m³', 'pm10' => 'µg/m³', 'o3' => 'ppb', 'co' => 'ppm', 'no2' => 'ppb', 'so2' => 'ppb'],
        'items' => $items,
        'note' => 'ค่าในไทยเป็นค่าที่สถานีวัดได้ รายงานรายชั่วโมง (PM2.5/PM10 เฉลี่ย 24 ชม. · O3/CO เฉลี่ย 8 ชม. · NO2/SO2 เฉลี่ย 1 ชม.) · เมืองในประเทศรอบข้างเป็นค่าจากแบบจำลอง ไม่ใช่ค่าที่วัดได้',
        'credit' => 'คุณภาพอากาศ: Air4Thai กรมควบคุมมลพิษ · สำนักสิ่งแวดล้อม กทม. · แบบจำลอง CAMS ผ่าน Open-Meteo (CC BY 4.0)', 'creditUrl' => 'http://air4thai.pcd.go.th/',
    ];
}, 'ดึงข้อมูลคุณภาพอากาศไม่สำเร็จ');
