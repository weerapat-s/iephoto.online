<?php
/**
 * GISTDA Disaster Open API (api-gateway.gistda.or.th) — ตัวช่วยฝั่งเซิร์ฟเวอร์
 *
 * API key อยู่ฝั่งเซิร์ฟเวอร์เท่านั้น หน้าเว็บเรียกผ่าน api/gistda.php
 * ขนาดข้อมูลจริง (วัด 1 ต.ค. 2569): น้ำท่วม 3 วัน ~12,000 แปลง, 7 วัน ~119,000, 30 วัน ~123,000,
 * น้ำท่วมซ้ำซาก ~7.9 ล้านแปลง — การแสดงบนแผนที่จึงใช้ WMS (ภาพ) ไม่ใช่ดึงรูปหลายเหลี่ยมทั้งหมด
 */

if (!defined('GISTDA_API_KEY')) define('GISTDA_API_KEY', 'jLWz12oQsyCyBdL04HQ0jstKNp4GBmusQuSMuSmEPfkB4iyO5d4zy2o8p6daODZF');
const GISTDA_BASE = 'https://api-gateway.gistda.or.th/api/2.0/resources';

/** ชั้นข้อมูลที่เปิดให้หน้าเว็บใช้: key => [path ของ features/maps, ชื่อชั้น WMS สำรอง, อายุแคช tile (วินาที)] */
function gistdaLayers(): array {
    return [
        'flood1'  => ['path' => 'flood/1day',   'wms' => '676e3c965e01949dda35fa23', 'ttl' => 1800,   'label' => 'น้ำท่วม 1 วัน'],
        'flood3'  => ['path' => 'flood/3days',  'wms' => '676e3d66d710b3b9a64a503e', 'ttl' => 1800,   'label' => 'น้ำท่วม 3 วัน'],
        'flood7'  => ['path' => 'flood/7days',  'wms' => '673bffd740c0fc078a820adb', 'ttl' => 3600,   'label' => 'น้ำท่วม 7 วัน'],
        'flood30' => ['path' => 'flood/30days', 'wms' => '673c0081a9d1a551eebff626', 'ttl' => 3600,   'label' => 'น้ำท่วม 30 วัน'],
        'freq'    => ['path' => 'flood-freq',   'wms' => '6799ab8c6f832362f99030e6', 'ttl' => 604800, 'label' => 'น้ำท่วมซ้ำซาก'],
    ];
}

/** GET ไปยัง GISTDA พร้อม api-key; คืน [status, body, contentType] */
function gistdaGet(string $pathAndQuery, int $timeout = 25): array {
    $ch = curl_init(GISTDA_BASE . '/' . ltrim($pathAndQuery, '/'));
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => $timeout,
        CURLOPT_CONNECTTIMEOUT => 6,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_HTTPHEADER => ['api-key: ' . GISTDA_API_KEY, 'Accept: */*', 'User-Agent: WaterWatch/1.0'],
    ]);
    $body = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $type = (string) curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
    unset($ch);
    return [$status, is_string($body) ? $body : '', $type];
}

/** ชื่อชั้น WMS ปัจจุบันของแต่ละชุดข้อมูล (GISTDA เปลี่ยนรหัสชั้นได้) — แคช 1 วัน, ใช้ค่าสำรองเมื่ออ่านไม่ได้ */
function gistdaWmsLayerName(string $key, string $cacheDir): string {
    $layers = gistdaLayers();
    $file = $cacheDir . '/gistda_wms_layers.json';
    $map = is_file($file) ? (json_decode((string) @file_get_contents($file), true) ?: []) : [];
    if (isset($map[$key]) && time() - ($map['_at'][$key] ?? 0) < 86400) return $map[$key];
    [$status, $xml] = gistdaGet('maps/' . $layers[$key]['path'] . '/wms?service=WMS&request=GetCapabilities', 12);
    if ($status === 200 && preg_match('#queryable="[01]"><Title>[^<]*</Title><Name>([0-9a-f]{16,})</Name>#', $xml, $m)) {
        $map[$key] = $m[1];
        $map['_at'][$key] = time();
        @file_put_contents($file, json_encode($map), LOCK_EX);
        return $m[1];
    }
    return $map[$key] ?? $layers[$key]['wms'];
}

/**
 * สรุปพื้นที่น้ำท่วมรายจังหวัดจาก "ทุกแปลง" ของช่วงเวลา (ไม่ใช่ตัวอย่าง 250 แปลงแรก)
 * ทำงานแบบต่อเนื่องได้: เรียกหนึ่งครั้งประมวลผลได้ ~$budget วินาที แล้วเก็บความคืบหน้าไว้ ครั้งถัดไปทำต่อ
 * คืน ['done'=>bool, 'progress'=>0..1, ...สรุป]
 */
function gistdaFloodSummary(string $key, string $cacheDir, int $budget = 14, int $ttl = 3600): array {
    $layers = gistdaLayers();
    $file = $cacheDir . '/gistda_sum_' . $key . '.json';
    $state = is_file($file) ? json_decode((string) @file_get_contents($file), true) : null;
    if (is_array($state) && !empty($state['done']) && time() - ($state['finishedAt'] ?? 0) < $ttl) return $state;

    $lock = @fopen($file . '.lock', 'c');
    if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) {
        // อีก process กำลังสรุปอยู่ — รายงานความคืบหน้าล่าสุด (หรือผลเดิมถ้ามี)
        if (is_array($state) && !empty($state['done'])) return $state;
        return ['done' => false, 'progress' => is_array($state) ? ($state['progress'] ?? 0) : 0];
    }
    try {
        if (!is_array($state) || !empty($state['done'])) {
            $previous = is_array($state) && !empty($state['done']) ? $state : null;
            $state = ['done' => false, 'offset' => 0, 'total' => null, 'provinces' => [], 'passes' => [], 'areaSqm' => 0, 'startedAt' => time(), 'previous' => $previous];
        }
        $t0 = microtime(true);
        $page = 1000;
        while (microtime(true) - $t0 < $budget) {
            [$status, $body] = gistdaGet('features/' . $layers[$key]['path'] . '?limit=' . $page . '&offset=' . $state['offset'], 30);
            $json = $status === 200 ? json_decode($body, true) : null;
            unset($body);
            if (!is_array($json) || !isset($json['features'])) { $state['error'] = 'ดึงข้อมูล GISTDA ไม่สำเร็จ (HTTP ' . $status . ')'; break; }
            unset($state['error']);
            $state['total'] = (int) ($json['numberMatched'] ?? 0);
            $state['timeStamp'] = $json['timeStamp'] ?? null;
            foreach ($json['features'] as $f) {
                $p = $f['properties'] ?? [];
                $pv = $p['pv_tn'] ?? 'ไม่ระบุ';
                $area = (float) ($p['f_area'] ?? 0);
                if (!isset($state['provinces'][$pv])) $state['provinces'][$pv] = ['areaSqm' => 0, 'cells' => 0, 'districts' => []];
                $state['provinces'][$pv]['areaSqm'] += $area;
                $state['provinces'][$pv]['cells']++;
                if (!empty($p['ap_tn'])) $state['provinces'][$pv]['districts'][$p['ap_tn']] = true;
                $state['areaSqm'] += $area;
                foreach (explode(',', (string) ($p['file_name'] ?? '')) as $pass) {
                    // ชื่อไฟล์ดาวเทียม เช่น S1C_20260928_0550 → วันที่ผ่าน
                    if (preg_match('/_(\d{8})_/', $pass, $m)) $state['passes'][$m[1]] = true;
                }
            }
            $got = count($json['features']);
            unset($json);
            $state['offset'] += $got;
            if ($got < $page || $state['offset'] >= $state['total']) { $state['done'] = true; break; }
        }
        if (!empty($state['done'])) {
            $provinces = [];
            foreach ($state['provinces'] as $name => $v) {
                $provinces[] = ['province' => $name, 'areaRai' => round($v['areaSqm'] / 1600, 1), 'cells' => $v['cells'], 'districts' => count($v['districts'])];
            }
            usort($provinces, fn($a, $b) => $b['areaRai'] <=> $a['areaRai']);
            $passes = array_map('strval', array_keys($state['passes']));   // key ตัวเลขถูก PHP แปลงเป็น int
            sort($passes);
            $state = [
                'done' => true, 'progress' => 1, 'layer' => $key, 'cells' => $state['total'],
                'areaRai' => round($state['areaSqm'] / 1600, 1), 'areaSqKm' => round($state['areaSqm'] / 1e6, 2),
                'provinces' => $provinces, 'lastPass' => $passes ? end($passes) : null, 'firstPass' => $passes[0] ?? null,
                'timeStamp' => $state['timeStamp'] ?? null, 'finishedAt' => time(),
            ];
        } else {
            $state['progress'] = $state['total'] ? round($state['offset'] / max(1, $state['total']), 3) : 0;
        }
        @file_put_contents($file, json_encode($state, JSON_UNESCAPED_UNICODE), LOCK_EX);
        if (empty($state['done'])) {
            // ยังไม่เสร็จ: ส่งเฉพาะความคืบหน้า (และผลรอบก่อนถ้ามี เพื่อให้หน้าเว็บมีตัวเลขแสดงระหว่างรอ)
            return ['done' => false, 'progress' => $state['progress'], 'error' => $state['error'] ?? null, 'previous' => $state['previous'] ?? null];
        }
        return $state;
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

/**
 * สรุปพื้นที่น้ำท่วมรายจังหวัดจากบริการสรุปรายตำบลของ GISTDA Disaster Platform (ชุดเดียวกับหน้า dashboard ของ GISTDA)
 * เร็วกว่าการไล่ดึงทุกแปลงมาก และมีครบทุกช่วง 3/7/30 วัน — ยอด 3 วันตรวจแล้วตรงกับการรวมจากทุกแปลง
 * คืน null เมื่อบริการนี้ใช้ไม่ได้ (ผู้เรียก fallback ไป gistdaFloodSummary สำหรับช่วง 1 และ 3 วัน)
 */
function gistdaDashboardSummary(string $key, string $cacheDir, int $ttl = 1800): ?array {
    $paths = ['flood1' => '1day', 'flood3' => '3days', 'flood7' => '7days', 'flood30' => '30days'];
    if (!isset($paths[$key])) return null;
    $file = $cacheDir . '/gistda_dash_' . $key . '.json';
    $cached = is_file($file) ? json_decode((string) @file_get_contents($file), true) : null;
    if (is_array($cached) && time() - filemtime($file) < $ttl) return $cached;

    $ch = curl_init('https://disaster.gistda.or.th/app-api/services/flood/' . $paths[$key]);
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 25, CURLOPT_CONNECTTIMEOUT => 6,
        CURLOPT_FOLLOWLOCATION => false, CURLOPT_HTTPHEADER => ['Accept: application/json', 'User-Agent: WaterWatch/1.0']]);
    $body = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    unset($ch);
    $json = $status === 200 && is_string($body) ? json_decode($body, true) : null;
    if (!is_array($json) || !isset($json['items']) || !is_array($json['items'])) {
        return is_array($cached) ? $cached + ['stale' => true] : null;
    }
    $provinces = []; $area = 0; $rice = 0; $building = 0; $population = 0;
    foreach ($json['items'] as $t) {
        $pv = (string) ($t['province'] ?? 'ไม่ระบุ');
        $f = (float) ($t['flood'] ?? 0);
        if (!isset($provinces[$pv])) $provinces[$pv] = ['areaSqm' => 0, 'tambons' => 0, 'districts' => []];
        $provinces[$pv]['areaSqm'] += $f;
        $provinces[$pv]['tambons']++;
        if (!empty($t['amphoe'])) $provinces[$pv]['districts'][$t['amphoe']] = true;
        $area += $f; $rice += (float) ($t['rice'] ?? 0); $building += (int) ($t['building'] ?? 0); $population += (float) ($t['population'] ?? 0);
    }
    $list = [];
    foreach ($provinces as $name => $v) {
        $list[] = ['province' => $name, 'areaRai' => round($v['areaSqm'] / 1600, 1), 'cells' => $v['tambons'], 'districts' => count($v['districts'])];
    }
    usort($list, fn($a, $b) => $b['areaRai'] <=> $a['areaRai']);
    $out = [
        'done' => true, 'progress' => 1, 'layer' => $key, 'unit' => 'tambon', 'tambons' => count($json['items']),
        'areaRai' => round($area / 1600, 1), 'areaSqKm' => round($area / 1e6, 2), 'riceRai' => round($rice / 1600, 1),
        'buildings' => $building, 'population' => (int) round($population), 'provinces' => $list, 'finishedAt' => time(),
        'source' => 'GISTDA Disaster Platform (สรุปรายตำบล)',
    ];
    @file_put_contents($file, json_encode($out, JSON_UNESCAPED_UNICODE), LOCK_EX);
    return $out;
}
