<?php
/**
 * ค่าที่ผู้ดูแลตั้งจากแดชบอร์ด (/dashboard) — ใช้ร่วมกันโดย api/dashboard.php · api/events.php · map.php
 *
 *   cache/admin/settings.json     ประกาศบนหน้าแผนที่ · ชุดชั้นข้อมูลตั้งต้นของผู้เข้าชมใหม่ · เปิด/ปิดการค้นข่าวใหม่ของ AI
 *   cache/admin/moderation.json   เหตุการณ์ที่ซ่อน (hidden) และที่ผู้ดูแลยืนยัน (verified) — id => เวลา
 *   cache/admin/manual-events.json เหตุการณ์ที่ผู้ดูแลเพิ่มเอง (มีวันหมดอายุ)
 * ไฟล์อยู่ใต้ cache/ ซึ่งเว็บเปิดตรงไม่ได้ (cache/.htaccess) — ไม่ใช่แคชที่ลบทิ้งได้ ต้องเก็บไว้เมื่อย้ายโฮสต์
 */
function adminDataFile(string $name): string {
    $dir = __DIR__ . '/../cache/admin';
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    return "$dir/$name";
}
function adminJsonRead(string $name, array $default): array {
    $d = json_decode((string) @file_get_contents(adminDataFile($name)), true);
    return is_array($d) ? $d + $default : $default;
}
/** อ่าน-แก้-เขียนแบบล็อกไฟล์ · คืนค่าหลังแก้ */
function adminJsonUpdate(string $name, array $default, callable $change): array {
    $fh = @fopen(adminDataFile($name), 'c+');
    if (!$fh) throw new RuntimeException('เขียนไฟล์ของผู้ดูแลไม่ได้ (ตรวจสิทธิ์ของโฟลเดอร์ cache/admin)');
    flock($fh, LOCK_EX);
    $d = json_decode((string) stream_get_contents($fh), true);
    $d = is_array($d) ? $d + $default : $default;
    $change($d);
    ftruncate($fh, 0); rewind($fh);
    fwrite($fh, json_encode($d, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT));
    fflush($fh); flock($fh, LOCK_UN); fclose($fh);
    return $d;
}

const ADMIN_SETTINGS_DEFAULT = ['announcement' => null, 'defaultPreset' => null, 'aiSearch' => true];
/** ค่าที่ตั้งไว้ (ประกาศที่หมดอายุแล้ว = ไม่มีประกาศ) */
function adminSettings(): array {
    $s = adminJsonRead('settings.json', ADMIN_SETTINGS_DEFAULT);
    if (!empty($s['announcement']['until']) && strtotime((string) $s['announcement']['until']) < time()) $s['announcement'] = null;
    return $s;
}
function adminSettingsUpdate(callable $change): array { return adminJsonUpdate('settings.json', ADMIN_SETTINGS_DEFAULT, $change); }

function adminModeration(): array { return adminJsonRead('moderation.json', ['hidden' => [], 'verified' => []]); }
function adminModerationUpdate(callable $change): array { return adminJsonUpdate('moderation.json', ['hidden' => [], 'verified' => []], $change); }

/** เหตุการณ์ที่ผู้ดูแลเพิ่ม (ตัดที่หมดอายุเกิน 7 วันออก) */
function adminManualEvents(): array {
    $d = adminJsonRead('manual-events.json', ['items' => []]);
    return array_values(array_filter((array) $d['items'], fn($e) => strtotime((string) ($e['until'] ?? '')) > time() - 7 * 86400));
}
function adminManualUpdate(callable $change): array {
    return adminJsonUpdate('manual-events.json', ['items' => []], function (array &$d) use ($change) { $list = (array) $d['items']; $change($list); $d['items'] = array_values($list); })['items'];
}

/**
 * ใช้ผลการซ่อน/ยืนยันกับรายการเหตุการณ์ (ทั้งตอนรวบรวมรอบใหม่ใน api/events.php และแก้แคชรอบล่าสุดทันทีจากแดชบอร์ด)
 * ซ่อน = ตัดออก · ยืนยัน = confirm.level เป็น confirmed พร้อมสัญญาณ "ผู้ดูแลระบบยืนยัน"
 */
function adminModerateItems(array $items, ?array $mod = null): array {
    $mod = $mod ?? adminModeration();
    $out = [];
    foreach ($items as $it) {
        if (isset($mod['hidden'][$it['id'] ?? ''])) continue;
        if (isset($mod['verified'][$it['id'] ?? ''])) {
            $sig = array_values(array_filter((array) ($it['confirm']['signals'] ?? []), fn($x) => $x !== 'ผู้ดูแลระบบยืนยันแล้ว'));
            $it['confirm'] = ['level' => 'confirmed', 'signals' => array_merge(['ผู้ดูแลระบบยืนยันแล้ว'], $sig)];
        }
        $out[] = $it;
    }
    return $out;
}
/** แก้ cache/events.json ให้ตรงกับการซ่อน/ยืนยันล่าสุด (นับใหม่ count/byLevel/byCat) */
function adminApplyToEventsCache(string $cacheDir): void {
    $file = "$cacheDir/events.json";
    $fh = @fopen($file, 'c+');
    if (!$fh) return;
    flock($fh, LOCK_EX);
    $d = json_decode((string) stream_get_contents($fh), true);
    if (is_array($d) && isset($d['items'])) {
        $mtime = filemtime($file);
        $d['items'] = adminModerateItems($d['items']);
        $d['count'] = count($d['items']);
        $d['byLevel'] = ['high' => 0, 'medium' => 0, 'low' => 0]; $d['byCat'] = [];
        foreach ($d['items'] as $it) { $d['byLevel'][$it['level']]++; $d['byCat'][$it['cat']] = ($d['byCat'][$it['cat']] ?? 0) + 1; }
        ftruncate($fh, 0); rewind($fh);
        fwrite($fh, json_encode($d, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        fflush($fh);
        @touch($file, $mtime);   // ไม่เลื่อนรอบรวบรวมถัดไป
    }
    flock($fh, LOCK_UN); fclose($fh);
}
