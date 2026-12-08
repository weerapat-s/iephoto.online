<?php
/**
 * ระดับน้ำจากสถานีกล้องวัดระดับน้ำของกรมป้องกันและบรรเทาสาธารณภัย (ปภ.) — ระบบเฝ้าระวังภัยพิบัติตามลุ่มน้ำและชุมชน (cctv.disaster.go.th)
 *
 *   ?src=levels            ทุกสถานี (~180): พิกัด จังหวัด ลุ่มน้ำ สถานะออนไลน์ และ "ระดับเตือน" 0–5 ที่ ปภ. ประเมินจากเกณฑ์ของสถานี — แคช 5 นาที
 *                          level: 0 ไม่มีค่า · 1 ติดตามข้อมูล · 2 เฝ้าระวังอย่างใกล้ชิด · 3 เตรียมพร้อมรับสถานการณ์ · 4 ให้อพยพ · 5 ต้องอพยพ
 *   ?src=station&code=X    สถานีเดียว: ระดับน้ำล่าสุด (เมตร เทียบเสาวัด และ ม.รทก.) ระดับตลิ่ง เกณฑ์เตือน 4 ขั้น กล้อง 2 ตัว
 *                          และระดับน้ำเฉลี่ยรายชั่วโมง 24 ชม. ล่าสุด — แคช 5 นาทีต่อสถานี (ต้นทางวัดทุก 5 นาที)
 *
 * ระดับน้ำอ่านจากภาพกล้องด้วยระบบของ ปภ. (ไม่ใช่เครื่องวัดโทรมาตร) · ไม่ใช่ประกาศเตือนภัยทางการ — ยึดประกาศของ ปภ. และหน่วยงานในพื้นที่
 * ภาพกล้องของสถานีอยู่ที่ api/metropolitan-cctv.php?provider=ddpm (รหัสกล้อง ddpm-<รหัสสถานี>-01 / -02)
 */
@ini_set('display_errors', '0');
date_default_timezone_set('Asia/Bangkok');
require_once __DIR__ . '/../includes/api-cache.php';

const DDPM_LEVELS = [0 => ['none', 'ไม่มีค่า'], 1 => ['low', 'ติดตามข้อมูล'], 2 => ['medium', 'เฝ้าระวังอย่างใกล้ชิด'], 3 => ['high', 'เตรียมพร้อมรับสถานการณ์'],
    4 => ['danger', 'ให้อพยพตามแนวทางที่กำหนด'], 5 => ['critical', 'ต้องอพยพและปฏิบัติตามข้อสั่งการ']];
const DDPM_CODE = '/^[A-Z]{2,5}\d{1,3}$/';
const DDPM_CREDIT = ['credit' => 'ระดับน้ำ: ระบบเฝ้าระวังภัยพิบัติตามลุ่มน้ำและชุมชน กรมป้องกันและบรรเทาสาธารณภัย (ปภ.)', 'creditUrl' => 'https://cctv.disaster.go.th/'];

$src = (string) ($_GET['src'] ?? '');
$cacheDir = __DIR__ . '/../cache';

if ($src === 'levels') {
    apiCached("$cacheDir/ddpm_levels.json", 300, function () {
        $url = 'https://gis-web.disaster.go.th/arcgis/rest/services/CCTV/STATIONS_PROD/FeatureServer/0/query?where=1%3D1'
            . '&outFields=CODE,NAME,AGENCY,BASIN,PROV_NAME,AMPHOE_NAME,TAMBON_NAME,STATUS,WATER_LEVEL_STATUS,IS_NEAR_RIVER_BANK,IS_ACTIVE,DELETED_AT&outSR=4326&f=json';
        $json = json_decode(apiFetch(['r' => $url])['r'] ?? '', true);
        if (!is_array($json['features'] ?? null)) return null;
        $items = []; $count = array_fill_keys(array_column(DDPM_LEVELS, 0), 0); $offline = 0;
        foreach ($json['features'] as $f) {
            $a = $f['attributes'] ?? []; $g = $f['geometry'] ?? [];
            $code = (string) ($a['CODE'] ?? '');
            $lat = (float) ($g['y'] ?? 0); $lng = (float) ($g['x'] ?? 0);
            if (!preg_match(DDPM_CODE, $code) || !empty($a['DELETED_AT']) || empty($a['IS_ACTIVE']) || $lat < 5 || $lat > 21 || $lng < 97 || $lng > 106) continue;
            $online = (int) ($a['STATUS'] ?? 0) !== 0;
            $level = $online ? max(0, min(5, (int) ($a['WATER_LEVEL_STATUS'] ?? 0))) : 0;
            $count[DDPM_LEVELS[$level][0]]++;
            if (!$online) $offline++;
            $items[] = ['code' => $code, 'name' => trim((string) ($a['NAME'] ?? '')) ?: $code,
                'place' => trim(implode(' ', array_filter(['ต.' . trim((string) ($a['TAMBON_NAME'] ?? '')), 'อ.' . trim((string) ($a['AMPHOE_NAME'] ?? ''))], fn($v) => mb_strlen($v) > 2))),
                'province' => trim((string) ($a['PROV_NAME'] ?? '')), 'basin' => trim((string) ($a['BASIN'] ?? '')) ?: null, 'agency' => trim((string) ($a['AGENCY'] ?? '')) ?: null,
                'lat' => round($lat, 5), 'lng' => round($lng, 5), 'online' => $online, 'level' => $level, 'status' => DDPM_LEVELS[$level][0],
                'nearBank' => (int) ($a['IS_NEAR_RIVER_BANK'] ?? 0) > 0];
        }
        if (count($items) < 20) return null;
        usort($items, fn($x, $y) => [$y['level'], $x['province'], $x['code']] <=> [$x['level'], $y['province'], $y['code']]);
        return ['count' => count($items), 'offline' => $offline, 'byStatus' => $count,
            'statuses' => array_column(DDPM_LEVELS, 1, 0), 'items' => $items,
            'note' => 'ระดับเตือนเป็นค่าที่ ปภ. ประเมินจากระดับน้ำที่อ่านจากภาพกล้องเทียบเกณฑ์ของแต่ละสถานี · ค่าระดับน้ำและเกณฑ์ของสถานีดูที่ ?src=station&code=<รหัส> · ไม่ใช่ประกาศเตือนภัยทางการ'] + DDPM_CREDIT;
    }, 'ดึงทะเบียนสถานีของ ปภ. ไม่สำเร็จ');
}

if ($src === 'station') {
    $code = (string) ($_GET['code'] ?? '');
    if (!preg_match(DDPM_CODE, $code)) apiFail(400, 'ระบุ code เป็นรหัสสถานี เช่น PTN07');
    apiCached("$cacheDir/ddpm_st_$code.json", 300, function () use ($code) {
        $base = 'https://cctv.disaster.go.th/api/v1';
        $res = apiFetch(['d' => "$base/stations/$code", 'g' => "$base/water-level/graph?stationCode=$code&type=hour&isSimulatorMode=false"], 20);
        $d = json_decode($res['d'] ?? '', true);
        if (!is_array($d) || ($d['code'] ?? '') !== $code) return null;
        $num = fn($v, int $dp = 2) => is_numeric($v) ? round((float) $v, $dp) : null;
        $online = (int) ($d['status'] ?? 0) !== 0;
        $level = $online ? max(0, min(5, (int) ($d['waterLevelStatus'] ?? 0))) : 0;
        $bank = $num($d['riverBankLevel'] ?? null); $bankMsl = $num($d['dpmRiverBankLevel'] ?? null);
        $th = $d['waterThreshold'] ?? [];
        $cams = [];
        foreach ($d['cameras'] ?? [] as $c) {
            if (!empty($c['deletedAt']) || !preg_match('/^[A-Z0-9]+-\d{2}$/', (string) ($c['name'] ?? ''))) continue;
            $cams[] = ['id' => 'ddpm-' . $c['name'], 'name' => $c['name'], 'online' => (int) ($c['status'] ?? 0) === 1];
        }
        usort($cams, fn($x, $y) => strcmp($x['name'], $y['name']));
        // กราฟ: ค่าเฉลี่ยรายชั่วโมง — ป้ายเวลาของต้นทางเป็น "HH:MM" ไล่จาก 24 ชม. ก่อนถึงตอนนี้
        $graph = [];
        $g = json_decode($res['g'] ?? '', true);
        $labels = $g['labels'] ?? []; $rows = $g['datasets'][0]['data'] ?? [];
        foreach ($rows as $i => $row) {
            $label = preg_replace('/[^0-9:]/', '', (string) ($labels[$i] ?? ''));
            if (!is_array($row) || !preg_match('/^\d{2}:\d{2}$/', $label)) continue;
            $graph[] = ['t' => $label, 'avg' => $num($row['average'] ?? $row['y'] ?? null), 'min' => $num($row['min'] ?? null), 'max' => $num($row['max'] ?? null)];
        }
        $last = $d['histories'][0] ?? [];
        // เวลาของต้นทางเป็น UTC ไม่มีเขตเวลากำกับ
        $at = isset($last['timeStamp']) && ($ts = strtotime($last['timeStamp'] . ' UTC')) ? date('c', $ts) : null;
        return ['code' => $code, 'name' => trim((string) ($d['name'] ?? '')) ?: $code, 'location' => trim((string) ($d['location'] ?? '')),
            'province' => trim((string) ($d['provName'] ?? '')), 'basin' => trim((string) ($d['basin'] ?? '')) ?: null,
            'agency' => trim((string) ($d['agency'] ?? '')) ?: null,   // เบอร์โทรผู้ดูแลสถานีของต้นทางไม่ส่งต่อ
            'lat' => $num($d['latitude'] ?? null, 5), 'lng' => $num($d['longitude'] ?? null, 5),
            'online' => $online, 'level' => $level, 'status' => DDPM_LEVELS[$level][0], 'statusTh' => DDPM_LEVELS[$level][1],
            'waterLevel' => $online ? $num($d['currentWaterLevel'] ?? null) : null,
            'bank' => $bank, 'bankMsl' => $bankMsl,
            // ส่วนต่างระหว่างค่าบนเสาวัดกับระดับน้ำทะเลปานกลาง (ม.รทก. = ค่าบนเสาวัด + mslOffset)
            'mslOffset' => $bank !== null && $bankMsl !== null ? round($bankMsl - $bank, 3) : null,
            'thresholds' => ['medium' => $num($th['mediumLevelThreshold'] ?? null), 'high' => $num($th['highLevelThreshold'] ?? null),
                'danger' => $num($th['dangerLevelThreshold'] ?? null), 'critical' => $num($th['criticalLevelThreshold'] ?? null)],
            'floodRecord' => $num($d['historyFlood'] ?? null), 't' => $at, 'cameras' => $cams, 'graph' => $graph,
            'sourceUrl' => "https://cctv.disaster.go.th/stations/$code",
            'note' => 'ระดับน้ำหน่วยเมตรเทียบเสาวัดของสถานี อ่านจากภาพกล้องทุก 5 นาที · เกณฑ์เตือนเป็นของสถานีนี้ · ไม่ใช่ประกาศเตือนภัยทางการ'] + DDPM_CREDIT;
    }, 'ดึงข้อมูลสถานีของ ปภ. ไม่สำเร็จ');
}

apiFail(400, 'ระบุ src=levels หรือ src=station&code=<รหัสสถานี>');
