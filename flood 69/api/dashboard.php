<?php
/**
 * แดชบอร์ดศูนย์ควบคุม (/dashboard) — ข้อมูลรวมจากแคชของระบบ (ไม่เรียกต้นทางเอง) และงานจัดการของผู้ดูแล
 *
 *   GET  ?src=summary        ตัวเลขสำคัญของทุกชั้นข้อมูล + สุขภาพแหล่งข้อมูล (อายุของแคชเทียบรอบอัปเดตที่ควรเป็น)
 *   GET  ?src=events&days=7  คลังเหตุการณ์ที่ระบบบันทึกเอง + สถานะการจัดการ (ซ่อน/ยืนยัน) + เหตุที่ผู้ดูแลเพิ่ม + จำนวนรายชั่วโมง 48 ชม.
 *   GET  ?src=settings       ค่าที่ผู้ดูแลตั้งไว้ (ประกาศบนแผนที่ · ชุดชั้นข้อมูลตั้งต้น · การค้นข่าวใหม่ของ AI)
 *   POST JSON { action, … }  ผู้ดูแลเท่านั้น (เข้าสู่ระบบผ่าน api/admin-auth.php · X-CSRF-Token · เว็บเดียวกัน)
 *        event-hide { id, hidden }        ซ่อน/แสดงเหตุการณ์บนแผนที่และผลค้นหา (ข้อมูลในคลังยังอยู่)
 *        event-verify { id, verified }    ผู้ดูแลยืนยันว่าเหตุจริง → การตรวจไขว้เป็น "ยืนยันแล้ว"
 *        event-add { cat, title, place, lat, lng, scale, hours, note }   เพิ่มเหตุการณ์ที่ทราบจากหน่วยงาน (ขึ้นแผนที่ในรอบอัปเดตถัดไป ≤ 5 นาที)
 *        event-remove { id }              เอาเหตุที่ผู้ดูแลเพิ่มออก
 *        settings { announcement: { text, level, hours }, defaultPreset, aiSearch }
 *        cache-refresh { source }         ลบแคชของแหล่งนั้น — คำขอถัดไปดึงจากต้นทางใหม่ (เฉพาะแคชที่สร้างใหม่ได้ ไม่แตะรายงานของผู้ใช้)
 * ไฟล์ของผู้ดูแลอยู่ที่ cache/admin/ (เว็บเปิดตรงไม่ได้) — ต้องเก็บไว้เมื่อย้ายโฮสต์ เช่นเดียวกับ cache/site_reports.json
 */
@ini_set('display_errors', '0');
date_default_timezone_set('Asia/Bangkok');
require_once __DIR__ . '/../includes/api-cache.php';
require_once __DIR__ . '/../includes/admin-settings.php';

$cacheDir = __DIR__ . '/../cache';
$read = fn(string $f) => is_file("$cacheDir/$f") ? json_decode((string) file_get_contents("$cacheDir/$f"), true) : null;
$age = fn(string $f) => is_file("$cacheDir/$f") ? time() - filemtime("$cacheDir/$f") : null;
$out = function (array $data, int $maxAge = 0): void {
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: ' . ($maxAge ? 'public, max-age=' . $maxAge : 'no-store'));
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
};

/**
 * แหล่งข้อมูล: key => [ชื่อ, ไฟล์แคช (ตัวแรก = ใช้ดูอายุ), รอบอัปเดตที่ควรเป็น (วินาที), ปลายทางที่สร้างแคช, ลบเพื่อดึงใหม่ได้]
 * อายุเกิน 3 เท่าของรอบ = ไม่สด · ไม่มีไฟล์ = ยังไม่เคยมีคนเปิดชั้นนั้น (แคชสร้างเมื่อมีคำขอ)
 */
const DASH_SOURCES = [
    'events'    => ['เหตุการณ์ (ข่าว + AI + เหตุบนถนน)', ['events.json'], 300, 'api/events.php?src=events', true],
    'incidents' => ['เหตุบนถนน (Longdo · iTIC)', ['help_incidents.json'], 120, 'api/help.php?src=incidents', true],
    'rainNow'   => ['ฝนกำลังตก (สถานี + เรดาร์)', ['rain_now.json', 'rain_stations.json'], 300, 'api/rain.php', true],
    'nowcast'   => ['คาดการณ์ฝน 3 ชม. (สทนช.)', ['nowcast_provinces.json'], 600, 'api/nowcast.php', true],
    'ddpm'      => ['ระดับน้ำ ปภ.', ['ddpm_levels.json'], 300, 'api/ddpm.php', true],
    'klong'     => ['คลอง กทม. (สำนักการระบายน้ำ)', ['bma_klong.json'], 300, 'api/klong.php', true],
    'canals'    => ['คลอง กทม. (POPNIX)', ['popnix_canals.json'], 120, 'api/popnix.php', true],
    'sensors'   => ['เซนเซอร์น้ำท่วมถนน กทม.', ['bma_flood_sensors.json'], 120, 'api/floodlayers.php?src=sensors', true],
    'crowd'     => ['รายงานระดับน้ำจากประชาชน', ['flood_crowd.json'], 120, 'api/floodlayers.php?src=crowd', true],
    'traffy'    => ['Traffy Fondue', ['traffy_flood_24h.json'], 300, 'api/floodlayers.php?src=traffy', true],
    'news'      => ['ข่าวน้ำท่วม', ['flood_news.json'], 300, 'api/floodlayers.php?src=news', true],
    'air'       => ['คุณภาพอากาศ (Air4Thai)', ['air_stations.json'], 3600, 'api/air.php', true],
    'quakes'    => ['แผ่นดินไหว (กรมอุตุฯ · USGS)', ['hazard_quakes.json'], 300, 'api/hazards.php?src=quakes', true],
    'dams'      => ['เขื่อนและอ่างเก็บน้ำ', ['hazard_dams.json'], 21600, 'api/hazards.php?src=dams', true],
    'cyclones'  => ['พายุหมุนเขตร้อน', ['storm_cyclones.json'], 3600, 'api/storm.php', true],
    'power'     => ['กำลังผลิตไฟฟ้า กฟผ.', ['power_generation.json'], 300, 'api/power.php?src=generation', true],
    'outages'   => ['ประกาศดับไฟ กฟน.', ['power_outages.json'], 1800, 'api/power.php?src=outages', true],
    'flights'   => ['เครื่องบิน (ADS-B)', ['flights_live.json'], 60, 'api/flights.php?src=live', true],
    'mekong'    => ['แม่น้ำโขง (MRC)', ['region_mekong.json'], 10800, 'api/region.php?src=mekong', true],
    'fires'     => ['จุดความร้อน (NASA FIRMS)', ['region_fires.json'], 3600, 'api/region.php?src=fires', true],
    'aq'        => ['ฝุ่นเมืองเพื่อนบ้าน (CAMS)', ['region_aq.json'], 3600, 'api/region.php?src=aq', true],
    'reports'   => ['รายงานจากผู้ใช้เว็บนี้', ['site_reports.json'], 0, 'api/report.php', false],
    'archive'   => ['คลังเหตุการณ์ของระบบ', ['events_archive.json'], 300, 'api/events.php (บันทึกเอง)', false],
];

function dashHealth(string $cacheDir): array {
    $rows = [];
    foreach (DASH_SOURCES as $key => [$name, $files, $every, $api, $refreshable]) {
        $f = "$cacheDir/{$files[0]}";
        $ageS = is_file($f) ? time() - filemtime($f) : null;
        $state = $ageS === null ? 'missing' : ($every && $ageS > max(900, $every * 3) ? 'stale' : 'ok');
        $rows[] = ['key' => $key, 'name' => $name, 'file' => $files[0], 'every' => $every, 'age' => $ageS, 'state' => $state, 'api' => $api, 'refreshable' => $refreshable,
            'updatedAt' => $ageS === null ? null : date('c', filemtime($f)), 'kb' => is_file($f) ? (int) round(filesize($f) / 1024) : null];
    }
    return $rows;
}

$src = (string) ($_GET['src'] ?? '');
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET' && $src === 'summary') {
    $k = [];
    if ($d = $read('events.json')) {
        $new = count(array_filter($d['items'] ?? [], fn($it) => time() - strtotime((string) ($it['firstSeen'] ?? $it['t'])) < 1800 && $it['level'] !== 'low'));
        $k['events'] = ['high' => $d['byLevel']['high'] ?? 0, 'medium' => $d['byLevel']['medium'] ?? 0, 'low' => $d['byLevel']['low'] ?? 0, 'count' => $d['count'] ?? 0, 'new30' => $new,
            'byCat' => $d['byCat'] ?? [], 'cats' => $d['cats'] ?? [], 'aiModel' => $d['aiModel'] ?? null, 'headline' => $d['analysis']['headline'] ?? null, 'at' => $d['fetchedAt'] ?? null,
            'top' => array_map(fn($it) => array_intersect_key($it, ['id' => 1, 'cat' => 1, 'catTh' => 1, 'title' => 1, 'place' => 1, 'prob' => 1, 'level' => 1, 'lat' => 1, 'lng' => 1, 't' => 1]), array_slice($d['items'] ?? [], 0, 8))];
    }
    if ($d = $read('help_incidents.json')) $k['incidents'] = ['count' => $d['count'] ?? 0, 'byKind' => $d['byKind'] ?? [], 'kinds' => $d['kinds'] ?? [], 'at' => $d['fetchedAt'] ?? null];
    if ($d = $read('rain_now.json')) $k['rain'] = ['raining' => !empty($d['raining']), 'provinces' => count($d['provinces'] ?? []), 'level' => $d['levelTh'] ?? null, 'summary' => $d['summary'] ?? null, 'at' => $d['fetchedAt'] ?? null];
    if ($d = $read('nowcast_provinces.json')) $k['nowcast'] = ['rainNext' => $d['rainNext'] ?? null, 'heavyNext' => count($d['heavyNext'] ?? []), 'at' => $d['fetchedAt'] ?? null];
    if ($d = $read('ddpm_levels.json')) $k['ddpm'] = ['count' => $d['count'] ?? 0, 'byStatus' => $d['byStatus'] ?? [], 'statuses' => $d['statuses'] ?? [], 'offline' => $d['offline'] ?? 0, 'at' => $d['fetchedAt'] ?? null];
    if ($d = $read('bma_klong.json')) {
        $crit = 0; $warn = 0;
        foreach ($d['stations'] ?? [] as $s) { if (!is_numeric($s['wl'] ?? null)) continue; if (is_numeric($s['crit'] ?? null) && $s['wl'] >= $s['crit']) $crit++; elseif (is_numeric($s['warn'] ?? null) && $s['wl'] >= $s['warn']) $warn++; }
        $k['klong'] = ['count' => $d['count'] ?? 0, 'crit' => $crit, 'warn' => $warn, 'at' => $d['fetchedAt'] ?? null];
    }
    if ($d = $read('bma_flood_sensors.json')) { $wet = array_filter($d['items'] ?? [], fn($s) => ($s['cm'] ?? 0) > 0); $k['sensors'] = ['count' => count($d['items'] ?? []), 'wet' => count($wet), 'maxCm' => $wet ? max(array_column($wet, 'cm')) : 0, 'at' => $d['fetchedAt'] ?? null]; }
    if ($d = $read('flood_crowd.json')) $k['crowd'] = ['count' => $d['total'] ?? count($d['items'] ?? []), 'at' => $d['fetchedAt'] ?? null];
    if ($d = $read('air_stations.json')) $k['air'] = ['count' => $d['count'] ?? 0, 'over' => count($d['overLimit'] ?? []), 'avgPm25' => $d['avgPm25'] ?? null, 'byClass' => $d['byClass'] ?? [], 'worst' => array_slice($d['worst'] ?? [], 0, 3), 'at' => $d['fetchedAt'] ?? null];
    if ($d = $read('hazard_quakes.json')) $k['quakes'] = ['count' => $d['count'] ?? 0, 'strongest' => $d['strongest24h'] ?? null, 'at' => $d['fetchedAt'] ?? null];
    if ($d = $read('hazard_dams.json')) $k['dams'] = ['large' => $d['large'] ?? 0, 'pct' => !empty($d['largeCapacity']) ? round($d['largeStorage'] / $d['largeCapacity'] * 100, 1) : null, 'byStatus' => $d['byStatus'] ?? [], 'statuses' => $d['statuses'] ?? [], 'at' => $d['fetchedAt'] ?? null];
    if ($d = $read('storm_cyclones.json')) $k['cyclones'] = ['total' => $d['total'] ?? 0, 'near' => count($d['nearThailand'] ?? []), 'summary' => $d['summary'] ?? null];
    if ($d = $read('power_generation.json')) $k['power'] = ['mw' => $d['mw'] ?? null, 'vsPlan' => $d['vsPlan'] ?? null, 'ofAllTime' => $d['ofAllTime'] ?? null, 'series' => $d['series'] ?? [], 'at' => $d['fetchedAt'] ?? null];
    if ($d = $read('power_outages.json')) $k['outages'] = ['byPhase' => $d['byPhase'] ?? [], 'at' => $d['fetchedAt'] ?? null];
    if ($d = $read('flights_live.json')) $k['flights'] = ['count' => $d['count'] ?? 0, 'airborne' => $d['airborne'] ?? 0, 'emergencies' => count($d['emergencies'] ?? []), 'at' => $d['fetchedAt'] ?? null];
    if ($d = $read('region_mekong.json')) $k['mekong'] = ['count' => $d['count'] ?? 0, 'byStatus' => $d['byStatus'] ?? [], 'statuses' => $d['statuses'] ?? [], 'at' => $d['fetchedAt'] ?? null];
    if ($d = $read('region_fires.json')) $k['fires'] = ['count' => $d['count'] ?? 0, 'byCountry' => $d['byCountry'] ?? [], 'countries' => $d['countries'] ?? [], 'at' => $d['fetchedAt'] ?? null];
    if ($d = $read('region_aq.json')) $k['aq'] = ['over' => count(array_filter($d['items'] ?? [], fn($c) => $c['pm25'] > 37.5)), 'count' => $d['count'] ?? 0, 'top' => array_slice($d['items'] ?? [], 0, 5), 'at' => $d['fetchedAt'] ?? null];
    if ($d = $read('site_reports.json')) {
        $now = time();
        $active = array_filter($d['items'] ?? [], fn($it) => empty($it['cleared']) && $now - (int) ($it['time'] ?? 0) < 86400);
        $k['reports'] = ['active' => count($active), 'shelters' => count(array_filter($d['shelters'] ?? [], fn($s) => empty($s['hidden'])))];
    }
    $arc = $read('events_archive.json');
    $k['archive'] = ['count' => $arc['count'] ?? 0, 'at' => $arc['updatedAt'] ?? null];
    require_once __DIR__ . '/../includes/longdo.php';
    require_once __DIR__ . '/../includes/openrouter.php';
    $ld = longdoStatus();
    $out(['at' => date('c'), 'kpi' => $k, 'health' => dashHealth($cacheDir),
        'services' => ['longdo' => ['active' => $ld['active'], 'reason' => $ld['reason'], 'expires' => $ld['expires'], 'daysLeft' => $ld['daysLeft']], 'ai' => ['ready' => aiReady()]],
        'settings' => adminSettings()], 30);
}

if ($method === 'GET' && $src === 'events') {
    $days = max(1, min(30, (int) ($_GET['days'] ?? 7)));
    $arc = $read('events_archive.json');
    $mod = adminModeration();
    $items = array_values(array_filter((array) ($arc['items'] ?? []), fn($x) => time() - strtotime((string) $x['lastSeen']) < $days * 86400));
    usort($items, fn($a, $b) => strcmp($b['firstSeen'] ?? '', $a['firstSeen'] ?? ''));
    foreach ($items as &$it) { $it['hidden'] = isset($mod['hidden'][$it['id']]); $it['verified'] = isset($mod['verified'][$it['id']]); unset($it['queries']); }
    unset($it);
    // จำนวนเหตุที่ระบบเห็นใหม่ต่อชั่วโมง 48 ชม. ล่าสุด แยกประเภท
    $hours = [];
    $start = (int) (floor(time() / 3600) * 3600) - 47 * 3600;
    foreach ($items as $it) {
        $t = strtotime((string) ($it['firstSeen'] ?? ''));
        if ($t < $start) continue;
        $h = (int) floor(($t - $start) / 3600);
        $hours[$h][$it['cat']] = ($hours[$h][$it['cat']] ?? 0) + 1;
    }
    $series = [];
    for ($h = 0; $h < 48; $h++) $series[] = ['t' => date('c', $start + $h * 3600), 'byCat' => (object) ($hours[$h] ?? [])];
    $out(['days' => $days, 'count' => count($items), 'items' => array_slice($items, 0, 800), 'manual' => adminManualEvents(), 'hourly' => $series,
        'note' => 'คลังเหตุการณ์ที่ระบบบันทึกเอง — ซ่อน = ไม่แสดงบนแผนที่และผลค้นหา (ข้อมูลยังอยู่ในคลัง) · ยืนยัน = ผู้ดูแลตรวจแล้วว่าเหตุจริง'], 0);
}

if ($method === 'GET' && $src === 'settings') $out(['settings' => adminSettings()], 30);

if ($method !== 'POST') apiFail(400, 'ระบุ src=summary | events | settings หรือส่ง POST สำหรับงานของผู้ดูแล');

/* ---------------- งานของผู้ดูแล ---------------- */
require_once __DIR__ . '/../includes/admin-auth.php';
adminRequireWrite();
$in = json_decode((string) file_get_contents('php://input'), true);
if (!is_array($in)) apiFail(400, 'ส่งข้อมูลเป็น JSON');
$action = (string) ($in['action'] ?? '');
$text = fn($v, int $max) => mb_substr(trim(preg_replace('/\s+/u', ' ', strip_tags((string) ($v ?? '')))), 0, $max);

if ($action === 'event-hide' || $action === 'event-verify') {
    $id = (string) ($in['id'] ?? '');
    if (!preg_match('/^[a-f0-9]{10}$/', $id)) apiFail(400, 'รหัสเหตุการณ์ไม่ถูกต้อง');
    $field = $action === 'event-hide' ? 'hidden' : 'verified';
    $on = !empty($in[$field]);
    adminModerationUpdate(function (array &$m) use ($field, $id, $on) { if ($on) $m[$field][$id] = date('c'); else unset($m[$field][$id]); });
    // ซ่อน/ยืนยัน: ใช้ผลทันทีกับรอบล่าสุดที่หน้าเว็บกำลังอ่าน · เลิกซ่อน: ให้รอบถัดไปรวบรวมใหม่ (เหตุที่ตัดออกจะกลับมา)
    if ($field === 'hidden' && !$on) @touch("$cacheDir/events.json", time() - 3600);
    else adminApplyToEventsCache($cacheDir);
    $out(['ok' => true, 'id' => $id, $field => $on]);
}

if ($action === 'event-add') {
    $cats = ['closure', 'protest', 'accident', 'fire', 'festival', 'concert', 'transport', 'meeting', 'outage', 'other'];
    $cat = in_array($in['cat'] ?? '', $cats, true) ? $in['cat'] : 'other';
    $lat = is_numeric($in['lat'] ?? null) ? round((float) $in['lat'], 5) : null; $lng = is_numeric($in['lng'] ?? null) ? round((float) $in['lng'], 5) : null;
    if ($lat === null || $lng === null || $lat < 5 || $lat > 21 || $lng < 97 || $lng > 106) apiFail(400, 'ตำแหน่งต้องอยู่ในประเทศไทย');
    $title = $text($in['title'] ?? '', 160);
    if (mb_strlen($title) < 4) apiFail(400, 'ระบุหัวข้อเหตุการณ์');
    $ev = ['id' => substr(bin2hex(random_bytes(5)), 0, 10), 'cat' => $cat, 'title' => $title, 'place' => $text($in['place'] ?? '', 80), 'lat' => $lat, 'lng' => $lng,
        'scale' => max(1, min(4, (int) ($in['scale'] ?? 2))), 'note' => $text($in['note'] ?? '', 200), 'at' => date('c'),
        'until' => date('c', time() + 3600 * max(1, min(168, (int) ($in['hours'] ?? 6))))];
    adminManualUpdate(function (array &$list) use ($ev) { $list[] = $ev; });
    @touch("$cacheDir/events.json", time() - 3600);   // รอบถัดไปของหน้าเว็บรวมเหตุนี้ทันที
    $out(['ok' => true, 'event' => $ev]);
}

if ($action === 'event-remove') {
    $id = (string) ($in['id'] ?? '');
    adminManualUpdate(function (array &$list) use ($id) { $list = array_values(array_filter($list, fn($e) => $e['id'] !== $id)); });
    @touch("$cacheDir/events.json", time() - 3600);
    $out(['ok' => true, 'id' => $id]);
}

if ($action === 'settings') {
    $presets = ['now', 'hazard', 'reports', 'cameras', 'travel', 'help', 'river', 'region', 'rain', 'news', 'risk', 'safe'];
    $s = adminSettingsUpdate(function (array &$s) use ($in, $text, $presets) {
        if (isset($in['announcement']) && is_array($in['announcement'])) {
            $a = $in['announcement'];
            $msg = $text($a['text'] ?? '', 280);
            $s['announcement'] = $msg === '' ? null : ['text' => $msg, 'level' => in_array($a['level'] ?? '', ['info', 'warn', 'danger'], true) ? $a['level'] : 'info',
                'until' => date('c', time() + 3600 * max(1, min(720, (int) ($a['hours'] ?? 24)))), 'at' => date('c')];
        }
        if (array_key_exists('defaultPreset', $in)) $s['defaultPreset'] = in_array($in['defaultPreset'], $presets, true) ? $in['defaultPreset'] : null;
        if (array_key_exists('aiSearch', $in)) $s['aiSearch'] = (bool) $in['aiSearch'];
    });
    $out(['ok' => true, 'settings' => $s]);
}

if ($action === 'cache-refresh') {
    $key = (string) ($in['source'] ?? '');
    $def = DASH_SOURCES[$key] ?? null;
    if (!$def || !$def[4]) apiFail(400, 'แหล่งนี้ล้างแคชจากหน้านี้ไม่ได้');
    $done = [];
    foreach ($def[1] as $f) if (is_file("$cacheDir/$f") && @unlink("$cacheDir/$f")) $done[] = $f;
    $out(['ok' => true, 'source' => $key, 'removed' => $done, 'note' => 'คำขอถัดไปของชั้นนี้จะดึงจากต้นทางใหม่']);
}

apiFail(400, 'ไม่รู้จักคำสั่งนี้');
