<?php
/**
 * ภูมิภาคลุ่มน้ำโขง / อาเซียนแผ่นดินใหญ่ (กัมพูชา ลาว เมียนมา ไทย เวียดนาม) — ข้อมูลข้ามพรมแดนที่อัปเดตเองตามรอบของต้นทาง
 *
 *   ?src=mekong   ระดับน้ำแม่น้ำโขงสายหลัก 24 สถานี (จีน → เวียดนาม) เทียบระดับเตือน/ระดับท่วม ย้อนหลัง 7 วัน + พยากรณ์ 5 วัน — ต้นทางวัดวันละครั้ง · แคช 3 ชม.
 *   ?src=trade    การค้าชายแดนไทยรายเดือนแยกประเทศ (ล้านบาท) และการค้ารวมรายคู่ประเทศ (ล้านดอลลาร์) — แคช 6 ชม. · ระหว่างทยอยดึงย้อนหลัง 1 นาที
 *   ?src=checkpoints  การค้ารายด่าน/รายจังหวัดจากชุดข้อมูลเปิดของจังหวัดชายแดน (config/border-trade-sources.json) — ตรวจแหล่งละครั้งทุก 7 วัน · แคช 6 ชม.
 *   ?src=corridors    โปรไฟล์ระเบียงเศรษฐกิจ: แสงไฟตามแนว (แยกประเทศ) การค้าของด่านบนแนว โรงไฟฟ้า และสถานีแม่น้ำโขงใกล้แนว — ประกอบจากชั้นอื่น · แคช 1 ชม.
 *   ?src=infra    โรงไฟฟ้า เขื่อน ด่านพรมแดน โรงผลิตน้ำประปา จาก OpenStreetMap — ดึงใหม่ทุก 30 วัน
 *   ?src=lines    สายส่งไฟฟ้าแรงสูง ≥ 100 kV จาก OpenStreetMap — ทยอยดึงใหม่ทีละประเทศ (ครบทุกประเทศใน 30 วัน)
 *   ?src=night    แสงไฟกลางคืนรายวันต่อช่องกริด 0.25° และช่องที่แสงลด/ไม่นิ่ง/ชุมชนที่มืด — ต้นทางออกภาพวันละครั้ง · แคช 6 ชม.
 *   ?src=fires    จุดความร้อน (ไฟป่า/เผาในที่โล่ง) 24 ชม. ล่าสุดจาก NASA FIRMS VIIRS 3 ดาวเทียม + จำนวนต่อช่องกริด 0.25° และต่อประเทศ — แคช 1 ชม.
 *   ?src=aq       PM2.5 ของ 42 เมืองในประเทศเพื่อนบ้าน (แบบจำลอง CAMS ผ่าน Open-Meteo) ย้อน 24 ชม. + พยากรณ์ 24 ชม. — แคช 1 ชม.
 *
 * ชั้นที่ต้นทางช้าหรือต้องดึงหลายรอบ (infra, lines, night, trade) ตอบผลเดิมก่อนแล้วดึงใหม่ทีหลัง · ยังไม่เคยดึงสำเร็จ = ใช้ไฟล์ตั้งต้นใน assets/data/region-*.json
 * (สร้างด้วย php tools/build-region.php) · แนวระเบียงเศรษฐกิจเป็นไฟล์คงที่ assets/data/region-corridors.json
 */
@ini_set('display_errors', '0');
date_default_timezone_set('Asia/Bangkok');
require_once __DIR__ . '/../includes/api-cache.php';
require_once __DIR__ . '/../includes/region.php';

$src = (string) ($_GET['src'] ?? '');
$cacheDir = __DIR__ . '/../cache';
$dataDir = __DIR__ . '/../assets/data';
$readJson = fn(string $file) => json_decode((string) @file_get_contents($file), true);

if ($src === 'mekong') {
    apiSwr("$cacheDir/region_mekong.json", 3 * 3600, 'regionMekong', 'ดึงระดับน้ำแม่น้ำโขงจาก MRC ไม่สำเร็จ');
}

if ($src === 'trade') {
    $file = "$cacheDir/region_trade.json";
    $pending = (int) ($readJson($file)['pending'] ?? 0);
    apiSwr($file, $pending > 0 ? 60 : 6 * 3600, fn() => regionTrade("$cacheDir/region"), 'ดึงสถิติการค้าไม่สำเร็จ');
}

if ($src === 'infra') {
    apiSwr("$cacheDir/region_infra.json", 30 * 86400, 'regionInfra', 'ดึงโครงสร้างพื้นฐานจาก OpenStreetMap ไม่สำเร็จ', "$dataDir/region-infra.json");
}

if ($src === 'lines') {
    $file = "$cacheDir/region_lines.json";
    // รอบละ 6 วัน ดึงใหม่ทีละประเทศ (ประเทศที่เก่าที่สุดก่อน) — ผล Overpass ของทั้งภูมิภาคในครั้งเดียวใหญ่เกินหน่วยความจำของโฮสต์ทั่วไป
    apiSwr($file, 6 * 86400, function () use ($file, $readJson) {
        $have = $readJson($file);
        if (!is_array($have['countries'] ?? null)) return null;
        $oldest = null;
        foreach (array_keys(REGION_COUNTRIES) as $cc) {
            $at = (string) ($have['countries'][$cc]['at'] ?? '');
            if ($oldest === null || $at < $oldest[1]) $oldest = [$cc, $at];
        }
        $lines = regionLinesCountry($oldest[0]);
        if (!$lines) return null;
        // ป้องกันผลที่ขาดหาย: จำนวนเส้นลดเกินครึ่งจากรอบก่อน = ไม่รับ
        if (count($lines) < count($have['countries'][$oldest[0]]['lines'] ?? []) * 0.5) return null;
        $have['countries'][$oldest[0]] = ['at' => date('c'), 'lines' => $lines];
        unset($have['fetchedAt'], $have['stale']);
        return $have;
    }, 'ยังไม่มีข้อมูลสายส่ง', "$dataDir/region-lines.json");
}

if ($src === 'night') {
    $file = "$cacheDir/region_night.json";
    $pending = (int) ($readJson($file)['pending'] ?? 0);
    apiSwr($file, $pending > 0 ? 120 : 6 * 3600, function () use ($cacheDir, $dataDir, $readJson) {
        $lines = [];
        $src = $readJson("$cacheDir/region_lines.json") ?: $readJson("$dataDir/region-lines.json");
        foreach ($src['countries'] ?? [] as $c) foreach ($c['lines'] ?? [] as $l) $lines[] = $l;
        return regionNight("$cacheDir/nightlights", $readJson("$dataDir/region-settle.json"), $lines);
    }, 'ประมวลผลแสงไฟกลางคืนไม่สำเร็จ');
}

if ($src === 'checkpoints') {
    $file = "$cacheDir/region_checkpoints.json";
    $pending = (int) ($readJson($file)['pending'] ?? 0);
    apiSwr($file, $pending > 0 ? 60 : 6 * 3600, fn() => regionCheckpoints("$cacheDir/region", $readJson($file)), 'ดึงข้อมูลการค้ารายด่านไม่สำเร็จ', "$dataDir/region-checkpoints.json");
}

if ($src === 'corridors') {
    // ไม่เรียกต้นทาง: ประกอบจากผลที่ชั้นอื่นจำไว้ (ยังไม่มี = ใช้ไฟล์ตั้งต้น) — คำนวณใหม่ทุกชั่วโมง
    apiCached("$cacheDir/region_corridors.json", 3600, function () use ($cacheDir, $dataDir, $readJson) {
        $pick = fn(string $name) => $readJson("$cacheDir/region_$name.json") ?: $readJson("$dataDir/region-$name.json");
        return regionCorridorProfiles($readJson("$dataDir/region-corridors.json"), $readJson("$cacheDir/nightlights/cells.json"), $pick('checkpoints'), $pick('infra'), $readJson("$cacheDir/region_mekong.json"));
    }, 'ยังไม่มีไฟล์แนวระเบียงเศรษฐกิจ');
}

if ($src === 'fires') {
    apiSwr("$cacheDir/region_fires.json", 3600, 'regionFires', 'ดึงจุดความร้อนจาก NASA FIRMS ไม่สำเร็จ');
}

if ($src === 'aq') {
    apiSwr("$cacheDir/region_aq.json", 3600, 'regionAq', 'ดึงค่าฝุ่นของเมืองในประเทศเพื่อนบ้านไม่สำเร็จ');
}

apiFail(400, 'ระบุ src=mekong | trade | checkpoints | corridors | infra | lines | night | fires | aq');
