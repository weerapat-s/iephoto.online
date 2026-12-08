<?php
/**
 * ไฟฟ้า — กำลังผลิตของระบบ และประกาศดับไฟ
 *
 *   ?src=generation   กำลังผลิตไฟฟ้าของระบบ กฟผ. ขณะนี้ (เมกะวัตต์) เทียบแผนของวัน ค่าสูงสุดของวัน ของปี และสูงสุดตลอดกาล
 *                     + เส้นกราฟของวันทุก 15 นาที — แคช 2 นาที · ต้นทาง: EGAT System Generation (ศูนย์ควบคุมระบบกำลังไฟฟ้าแห่งชาติ)
 *   ?src=outages      ประกาศดับไฟเพื่อปฏิบัติงานของการไฟฟ้านครหลวง (กรุงเทพฯ นนทบุรี สมุทรปราการ): ที่ใกล้จะถึง กำลังดำเนินการ และที่เพิ่งเสร็จ
 *                     พร้อมพิกัดโดยประมาณจากชื่อถนน/ซอยในประกาศ (หาได้ครั้งละไม่กี่รายการ ที่เหลือมีเฉพาะข้อความ) — แคช 15 นาที
 *
 * ไฟดับของการไฟฟ้าส่วนภูมิภาค (ต่างจังหวัด) ดูที่ https://eservice.pea.co.th/PowerOutage/ — ระบบนี้ไม่ได้ดึง (เว็บนั้นมีระบบกันโปรแกรมอัตโนมัติ)
 */
@ini_set('display_errors', '0');
date_default_timezone_set('Asia/Bangkok');
require_once __DIR__ . '/../includes/api-cache.php';
require_once __DIR__ . '/../includes/geocode.php';

$src = (string) ($_GET['src'] ?? '');
$cacheDir = __DIR__ . '/../cache';

if ($src === 'generation') {
    apiCached("$cacheDir/power_generation.json", 120, function () {
        $base = 'https://www.sothailand.com/sysgen/api';
        $day = date('d-m-Y');
        $res = apiFetch(['a' => "$base/hist/actual?timestamp=$day", 'p' => "$base/control/plan?day=$day", 'k' => "$base/control/peak"], 25);
        $actual = json_decode($res['a'] ?? '', true)['list'] ?? null;
        if (!is_array($actual) || count($actual) < 2) return null;
        $plan = json_decode($res['p'] ?? '', true)['list'] ?? [];
        $peak = json_decode($res['k'] ?? '', true) ?: [];
        // แต่ละแถว = [วินาทีของวัน, เมกะวัตต์, อุณหภูมิ °C]
        $rows = array_values(array_filter($actual, fn($r) => is_array($r) && is_numeric($r[0] ?? null) && is_numeric($r[1] ?? null) && $r[1] > 0));
        if (!$rows) return null;
        $last = $rows[count($rows) - 1];
        $max = $last;
        foreach ($rows as $r) if ($r[1] > $max[1]) $max = $r;
        $clock = fn($sec) => sprintf('%02d:%02d', intdiv((int) $sec, 3600), intdiv((int) $sec % 3600, 60));
        $planAt = null;
        foreach ($plan as $r) if (is_array($r) && (int) $r[0] <= (int) $last[0]) $planAt = (float) $r[1];
        $series = [];
        foreach ($rows as $r) if ((int) $r[0] % 900 === 0) $series[] = [intdiv((int) $r[0], 60), round((float) $r[1])];
        $planSeries = [];
        foreach ($plan as $r) if (is_array($r) && (int) $r[0] % 3600 === 0) $planSeries[] = [intdiv((int) $r[0], 60), round((float) $r[1])];
        $pk = fn($key) => is_numeric($peak[$key]['value'] ?? null) ? ['mw' => round((float) $peak[$key]['value'], 1), 'date' => (string) ($peak[$key]['date'] ?? ''), 'time' => (string) ($peak[$key]['time'] ?? ''), 'temp' => $peak[$key]['temperature'] ?? null] : null;
        $all = $pk('allTime');
        return [
            'mw' => round((float) $last[1], 1), 'time' => $clock($last[0]), 't' => date('c', strtotime('today') + (int) $last[0]), 'temp' => is_numeric($last[2] ?? null) ? round((float) $last[2], 1) : null,
            'plan' => $planAt !== null ? round($planAt, 1) : null, 'vsPlan' => $planAt ? round(($last[1] - $planAt) / $planAt * 100, 1) : null,
            'todayMax' => ['mw' => round((float) $max[1], 1), 'time' => $clock($max[0])],
            'peakYear' => $pk('thisYear'), 'peakLastYear' => $pk('lastYear'), 'peakAllTime' => $all,
            'ofAllTime' => $all && $all['mw'] > 0 ? round($last[1] / $all['mw'] * 100, 1) : null,
            'series' => $series, 'planSeries' => $planSeries,
            'note' => 'กำลังผลิตรวมที่ระบบของ กฟผ. จ่ายอยู่ขณะนี้ (เท่ากับความต้องการใช้ไฟฟ้าของระบบ) ไม่รวมไฟฟ้าที่ผลิตใช้เองนอกระบบ · ค่าเบื้องต้นจากศูนย์ควบคุมระบบกำลังไฟฟ้าแห่งชาติ',
            'credit' => 'กำลังผลิตไฟฟ้า: EGAT System Generation การไฟฟ้าฝ่ายผลิตแห่งประเทศไทย', 'creditUrl' => 'https://www.sothailand.com/sysgen/egat/',
        ];
    }, 'ดึงกำลังผลิตไฟฟ้าไม่สำเร็จ');
}

if ($src === 'outages') {
    apiCached("$cacheDir/power_outages.json", 900, function () {
        $base = 'https://www.mea.or.th/public-relations/power-outage-notifications/';
        $pages = apiFetch(['upcoming' => $base . 'power-outage-maintainence-announcement', 'now' => $base . 'power-outage-maintainence', 'ended' => $base . 'completed-maintenance-fixed-issues'], 25);
        if (!$pages) return null;
        $months = ['ม.ค.' => 1, 'ก.พ.' => 2, 'มี.ค.' => 3, 'เม.ย.' => 4, 'พ.ค.' => 5, 'มิ.ย.' => 6, 'ก.ค.' => 7, 'ส.ค.' => 8, 'ก.ย.' => 9, 'ต.ค.' => 10, 'พ.ย.' => 11, 'ธ.ค.' => 12];
        $date = function (string $text) use ($months): ?string {                   // "26 ก.ย. 2569" → 2026-09-26
            if (!preg_match('/(\d{1,2})\s*([ก-๙.]+)\s*(\d{4})/u', $text, $m) || !isset($months[$m[2]])) return null;
            return sprintf('%04d-%02d-%02d', (int) $m[3] - 543, $months[$m[2]], (int) $m[1]);
        };
        $tidy = fn(string $html) => trim(preg_replace('/\s+/u', ' ', html_entity_decode(strip_tags($html), ENT_QUOTES | ENT_HTML5, 'UTF-8')));
        $items = []; $now = time();
        geoSearchBudget(6);
        foreach ($pages as $list => $html) {
            $html = preg_replace('/<!--.*?-->/su', '', $html);                    // แถวของต้นทางมีช่องที่ถูกคอมเมนต์ไว้
            if (!preg_match_all('/<tr class="pwot_date-list">(.*?)<\/tr>/su', $html, $rows)) continue;
            foreach (array_slice($rows[1], 0, $list === 'ended' ? 12 : 60) as $row) {
                if (!preg_match_all('/<td[^>]*>(.*?)<\/td>/su', $row, $cells) || count($cells[1]) < 2) continue;
                [$when, $where] = array_slice($cells[1], -2);
                $parts = preg_split('/<div class="small">/u', $when);
                $dates = explode(' - ', $tidy($parts[0] ?? ''));
                $d1 = $date($dates[0] ?? ''); $d2 = $date($dates[1] ?? ($dates[0] ?? ''));
                if (!$d1 || !preg_match('/(\d{1,2}:\d{2})\s*น\.\s*-\s*(\d{1,2}:\d{2})/u', $tidy($parts[1] ?? ''), $tm)) continue;
                $start = strtotime("$d1 {$tm[1]}"); $end = strtotime(($d2 ?: $d1) . " {$tm[2]}");
                if (!$start || !$end || $end < $now - 86400) continue;             // ที่เสร็จไปเกิน 1 วันไม่เก็บ
                $wparts = preg_split('/<div class="small">/u', $where);
                $area = mb_substr($tidy($wparts[0] ?? ''), 0, 220); $province = $tidy($wparts[1] ?? '');
                if ($area === '') continue;
                // ชื่อที่ใช้ค้นตำแหน่ง: ซอย (ถ้ามี) ไม่งั้นใช้ถนน
                $query = preg_match('/(ซอย\s*[^\s,()]+(?:\s*\d+(?:\/\d+)?)?)/u', $area, $q) ? $q[1] : (preg_match('/(ถนน\s*[^\s,()]+)/u', $area, $q) ? $q[1] : '');
                $geo = $query !== '' ? geoSearch(trim($query . ' ' . $province)) : null;
                $items[] = ['id' => substr(md5($area . $start), 0, 10), 'area' => $area, 'province' => $province, 'start' => date('c', $start), 'end' => date('c', $end),
                    'phase' => $end < $now ? 'ended' : ($start <= $now ? 'now' : 'upcoming'),
                    'lat' => $geo[0] ?? null, 'lng' => $geo[1] ?? null, 'precision' => $geo ? $geo[2] : null];
            }
        }
        usort($items, fn($a, $b) => [['now' => 0, 'upcoming' => 1, 'ended' => 2][$a['phase']], $a['start']] <=> [['now' => 0, 'upcoming' => 1, 'ended' => 2][$b['phase']], $b['start']]);
        $count = ['now' => 0, 'upcoming' => 0, 'ended' => 0];
        foreach ($items as $it) $count[$it['phase']]++;
        return ['count' => count($items), 'byPhase' => $count, 'located' => count(array_filter($items, fn($it) => $it['lat'] !== null)), 'items' => $items,
            'note' => 'ประกาศดับไฟเพื่อปฏิบัติงานตามแผนของการไฟฟ้านครหลวง (กรุงเทพฯ นนทบุรี สมุทรปราการ) ไม่รวมไฟดับฉุกเฉิน · ตำแหน่งบนแผนที่ประมาณจากชื่อซอย/ถนนในประกาศ · ต่างจังหวัดดูประกาศของการไฟฟ้าส่วนภูมิภาค',
            'credit' => 'ประกาศดับไฟ: การไฟฟ้านครหลวง (กฟน.)', 'creditUrl' => 'https://www.mea.or.th/public-relations/power-outage-notifications/power-outage-maintainence-announcement',
            'peaUrl' => 'https://eservice.pea.co.th/PowerOutage/'];
    }, 'ดึงประกาศดับไฟไม่สำเร็จ');
}

apiFail(400, 'ระบุ src=generation หรือ src=outages');
