<?php
/**
 * สร้างไฟล์ตั้งต้นของชั้นข้อมูลภูมิภาค (CLMTV) จาก OpenStreetMap ผ่าน Overpass API — รันจากบรรทัดคำสั่งเท่านั้น
 *
 *   php tools/build-region.php all          ทุกไฟล์ (ใช้เวลาหลายนาที)
 *   php tools/build-region.php countries    config/region-countries.json       ขอบเขตห้าประเทศ (ต้องมีก่อนขั้นอื่น · ไม่อยู่ใน all)
 *   php tools/build-region.php infra        assets/data/region-infra.json      โรงไฟฟ้า เขื่อน ด่านพรมแดน โรงผลิตน้ำประปา
 *   php tools/build-region.php lines        assets/data/region-lines.json      สายส่ง ≥ 100 kV แยกประเทศ
 *   php tools/build-region.php corridors    assets/data/region-corridors.json  แนวทางหลวงเอเชีย (ระเบียงเศรษฐกิจ)
 *   php tools/build-region.php checkpoints  assets/data/region-checkpoints.json  การค้ารายด่านจากชุดข้อมูลของจังหวัด (ไม่อยู่ใน all)
 *   php tools/build-region.php settle       assets/data/region-settle.json     จำนวนเมือง/หมู่บ้านต่อช่องกริด 0.25°
 *
 * infra และ lines ถูกดึงใหม่เองบนเซิร์ฟเวอร์ทุก 30 วัน (api/region.php) — ไฟล์ที่สร้างตรงนี้คือค่าเริ่มต้นก่อนดึงสำเร็จครั้งแรก
 * corridors และ settle ไม่ดึงเองบนเซิร์ฟเวอร์ (ผลใหญ่และเปลี่ยนช้า) — รันสคริปต์นี้ใหม่เมื่อต้องการปรับให้ทันสมัย
 */
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
ini_set('memory_limit', '2G');
date_default_timezone_set('Asia/Bangkok');
require_once __DIR__ . '/../includes/api-cache.php';
require_once __DIR__ . '/../includes/region.php';
regionTries(4);

$what = $argv[1] ?? 'all';
$dir = __DIR__ . '/../assets/data';
$save = function (string $name, ?array $data) use ($dir): bool {
    if (!$data) { fwrite(STDERR, "$name: ดึงไม่สำเร็จ — ไฟล์เดิมไม่ถูกแตะ\n"); return false; }
    file_put_contents("$dir/$name", json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    printf("%s: %s KB\n", $name, number_format(filesize("$dir/$name") / 1024, 1));
    return true;
};

if ($what === 'countries') {
    $d = regionBuildCountries();
    if (!$d) { fwrite(STDERR, "countries: ดึงไม่สำเร็จ\n"); exit(1); }
    file_put_contents(__DIR__ . '/../config/region-countries.json', json_encode($d, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    foreach ($d['countries'] as $cc => $c) printf("%s %s: %d รูป %d จุด bbox %s\n", $cc, $c['osm'], count($c['polys']), array_sum(array_map('count', $c['polys'])) / 2, implode(',', $c['bbox']));
    exit;
}
if (!regionCountries()) { fwrite(STDERR, "ยังไม่มี config/region-countries.json — รัน php tools/build-region.php countries ก่อน\n"); exit(1); }
if (in_array($what, ['infra', 'all'], true)) {
    $d = regionInfra();
    if ($d) $d = ['fetchedAt' => date('c')] + $d;
    $save('region-infra.json', $d);
    sleep(5);
}
if (in_array($what, ['lines', 'all'], true)) {
    $file = "$dir/region-lines.json";
    $have = json_decode((string) @file_get_contents($file), true) ?: [];
    $out = ['fetchedAt' => date('c'), 'countries' => $have['countries'] ?? [],
        'classes' => [5 => '≥ 400 kV', 2 => '200–399 kV', 1 => '100–199 kV'],
        'note' => 'แต่ละเส้น = [ชั้นแรงดัน, lat, lng, lat, lng, ...] ลดจุดด้วย Douglas–Peucker ~330 ม. · ตามที่บันทึกใน OpenStreetMap — ความครบถ้วนต่างกันตามประเทศ',
        'credit' => 'สายส่งไฟฟ้า: ' . REGION_OSM_CREDIT, 'creditUrl' => 'https://www.openstreetmap.org/copyright'];
    foreach (array_keys(REGION_COUNTRIES) as $cc) {
        $lines = regionLinesCountry($cc);
        if ($lines) { $out['countries'][$cc] = ['at' => date('c'), 'lines' => $lines]; printf("  %s: %d เส้น\n", $cc, count($lines)); }
        else fwrite(STDERR, "  $cc: ดึงไม่สำเร็จ — ใช้ของเดิม\n");
        sleep(5);
    }
    $save('region-lines.json', count($out['countries']) === count(REGION_COUNTRIES) ? $out : null);
}
if (in_array($what, ['corridors', 'all'], true)) {
    $save('region-corridors.json', regionCorridors());
    sleep(5);
}
if ($what === 'checkpoints') {
    // ทยอยดึงทีละแหล่งตาม Crawl-delay 10 วินาทีของต้นทาง จนครบทุกแหล่ง (ไม่อยู่ใน all — ใช้เวลาหลายนาที)
    $cache = __DIR__ . '/../cache/region';
    $out = null;
    for ($i = 0; $i < 80; $i++) {
        $d = regionCheckpoints($cache, $out);
        if ($d) $out = $d;
        printf("รอบ %d: %d จุด เหลือ %d แหล่ง\n", $i + 1, $d['count'] ?? 0, $d['pending'] ?? -1);
        if ($d && !$d['pending']) break;
        sleep(11);
    }
    if ($out) $out = ['fetchedAt' => date('c')] + $out;
    $save('region-checkpoints.json', $out);
    exit;
}
if (in_array($what, ['settle', 'all'], true)) {
    $save('region-settle.json', regionSettlements());
}
