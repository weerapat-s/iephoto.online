<?php
/**
 * เหตุการณ์และพื้นที่ผลกระทบ — อุบัติเหตุ ไฟไหม้ การชุมนุม งานใหญ่/เทศกาล การปิดถนน ไฟดับ และระบบขนส่งขัดข้อง ทั่วประเทศ
 * พร้อมรัศมีพื้นที่ที่คาดว่าการจราจรได้รับผลกระทบ และความน่าจะเป็นที่รถจะติด (ค่าประมาณ)
 *
 *   ?src=events   รายการเหตุการณ์ 36 ชั่วโมงล่าสุดและที่กำลังจะเกิด — แคช 5 นาที
 *                 แต่ละรายการมี area: outline = รูปร่างของสถานที่จาก OpenStreetMap (ถ้ามี) · roads = ถนนสายหลักในรัศมี พร้อมความน่าจะเป็นรถติดรายเส้น
 *                 analysis = บทวิเคราะห์สถานการณ์โดย AI เขียนใหม่ทุกครั้งที่ชุดเหตุการณ์ระดับปานกลางขึ้นไปเปลี่ยน (มีเหตุใหม่/เหตุจบ)
 *                 firstSeen = เวลาที่ระบบเห็นเหตุการณ์นี้ครั้งแรก (ใช้บอกว่าเป็นเหตุใหม่)
 *
 *   ?src=search&q=คำค้น   ค้นหาเหตุการณ์: ค้นในคลังก่อน · เจอน้อยกว่า 3 รายการ (หรือ fresh=1) = ค้นข่าวใหม่ตามคำค้น ให้ AI จำแนก หาพิกัด
 *                 แล้วบันทึกลงคลังเอง — คืนรายการเรียงตามความตรงกับคำค้นและความใหม่ (ค้นข่าวใหม่ไม่เกิน 6 ครั้ง/10 นาที ต่อผู้ใช้)
 *                 คำที่ไม่ใช่ประเภทเหตุ (เช่น "บางนา") = ชื่อพื้นที่ → focus = พิกัดของพื้นที่ และรวมเหตุในรัศมี 4–6 กม.
 *   ?src=archive&days=7   คลังเหตุการณ์ที่ระบบบันทึกไว้เอง (ย้อนหลังได้ 30 วัน) เรียงจากที่เห็นล่าสุด
 *
 * คลังเหตุการณ์ (cache/events_archive.json): ทุกรอบที่รวบรวมเหตุการณ์ และทุกครั้งที่ค้นเจอเหตุใหม่ ระบบบันทึกลงคลังเอง เก็บ 30 วัน ไม่เกิน 5,000 รายการ
 *
 * อัปเดตอัตโนมัติ: หน้าเว็บที่เปิดอยู่เรียกปลายทางนี้ทุก 5 นาที · ถ้าต้องการให้ทำงานแม้ไม่มีคนเปิดเว็บ ให้ตั้ง cron เรียก URL นี้ทุก 5 นาที
 *
 * ที่มาของเหตุการณ์
 *   1) พาดหัวข่าว (Google News RSS ค้นตามกลุ่มคำ 6 กลุ่ม) — AI (Gemini) อ่านแล้วจำแนกประเภท ดึงชื่อสถานที่/ถนน/จังหวัด ช่วงเวลา ขนาดงาน
 *      และประเมินผลต่อการจราจร · พาดหัวที่ AI ยังไม่ได้อ่าน (ไม่มี key / เกินโควตา) จำแนกด้วยคำสำคัญแทน (ai: false)
 *   2) เหตุบนถนนที่ผู้ใช้ถนนและเจ้าหน้าที่รายงาน (Longdo Traffic / iTIC — api/help.php?src=incidents) มีพิกัดจริง
 *   3) ประกาศดับไฟของการไฟฟ้านครหลวง (api/power.php?src=outages)
 *
 * ตำแหน่ง: precision = venue (สถานที่จัดงานที่รู้จัก) · point (จุด/ถนน/ซอย) · place (ย่าน) · district (เขต/อำเภอ) · province (ทั้งจังหวัด — ไม่มีรัศมี)
 * รัศมี (radius เมตร) และความน่าจะเป็นรถติด (prob %) คำนวณจากประเภท ขนาด ช่วงเวลา ความแม่นของตำแหน่ง จำนวนแหล่งข่าว
 * และค่าที่ AI ประเมิน — ดู factors ของแต่ละรายการ · เป็นการคาดการณ์จากข่าว ไม่ใช่ข้อมูลจราจรจริง และไม่ใช่ประกาศของหน่วยงานใด
 */
@ini_set('display_errors', '0');
date_default_timezone_set('Asia/Bangkok');
require_once __DIR__ . '/../includes/api-cache.php';
require_once __DIR__ . '/../includes/geocode.php';
require_once __DIR__ . '/../includes/openrouter.php';   // รวม gemini.php และตัวเรียก AI รวม (aiJson)
require_once __DIR__ . '/../includes/admin-settings.php';  // ซ่อน/ยืนยันเหตุ · เหตุที่ผู้ดูแลเพิ่ม · เปิด/ปิดการค้นข่าวใหม่ (ตั้งที่ /dashboard)

$src = (string) ($_GET['src'] ?? 'events');
if (!in_array($src, ['events', 'search', 'archive'], true)) apiFail(400, 'ระบุ src=events | search | archive');

const EV_CATS = [
    'closure'   => ['th' => 'ปิดถนน · เบี่ยงจราจร', 'base' => 80, 'radius' => [400, 700, 1000, 1500]],
    'protest'   => ['th' => 'ชุมนุม · ประท้วง',     'base' => 70, 'radius' => [500, 900, 1500, 2500]],
    'accident'  => ['th' => 'อุบัติเหตุ',           'base' => 65, 'radius' => [400, 700, 1200, 2000]],
    'fire'      => ['th' => 'ไฟไหม้',               'base' => 60, 'radius' => [400, 700, 1200, 2000]],
    'festival'  => ['th' => 'เทศกาล · งานใหญ่',     'base' => 55, 'radius' => [500, 800, 1300, 2200]],
    'concert'   => ['th' => 'คอนเสิร์ต · กีฬา',     'base' => 55, 'radius' => [500, 800, 1200, 2000]],
    'transport' => ['th' => 'ขนส่งสาธารณะขัดข้อง',  'base' => 40, 'radius' => [400, 800, 1200, 1800]],
    'meeting'   => ['th' => 'ประชุม · พิธีการ',      'base' => 35, 'radius' => [300, 600, 900, 1400]],
    'outage'    => ['th' => 'ไฟดับ',                'base' => 30, 'radius' => [300, 500, 800, 1200]],
    'other'     => ['th' => 'เหตุอื่น',              'base' => 25, 'radius' => [300, 500, 800, 1200]],
];
const EV_QUERIES = [
    'protest'   => 'ชุมนุม OR ประท้วง OR ม็อบ OR เดินขบวน OR "ยื่นหนังสือ"',
    'festival'  => 'คอนเสิร์ต OR เทศกาล OR มหกรรม OR "งานกาชาด" OR เคานต์ดาวน์ OR "งานวิ่ง" OR มาราธอน',
    'closure'   => '"ปิดถนน" OR "ปิดการจราจร" OR "เบี่ยงการจราจร" OR "ปิดช่องจราจร" OR "เลี่ยงเส้นทาง" OR "รถติดหนัก"',
    'accident'  => 'อุบัติเหตุ OR รถชน OR รถคว่ำ OR ไฟไหม้ OR เพลิงไหม้',
    'outage'    => 'ไฟดับ OR "ไฟฟ้าดับ" OR "งดจ่ายไฟ" OR "หม้อแปลงระเบิด"',
    'transport' => '"รถไฟฟ้า" OR BTS OR MRT OR รถไฟ OR รถเมล์ OR เที่ยวบิน ขัดข้อง OR ล่าช้า OR "หยุดให้บริการ" OR ตกราง',
];
/** จำแนกด้วยคำสำคัญ (ใช้เมื่อ AI ยังไม่ได้อ่านพาดหัวนั้น) — เรียงจากเฉพาะเจาะจงไปกว้าง */
const EV_RULES = [
    'closure'   => '/ปิดถนน|ปิดการจราจร|เบี่ยงการจราจร|ปิดช่องจราจร|เลี่ยงเส้นทาง|ปิดสะพาน/u',
    'protest'   => '/ชุมนุม|ประท้วง|ม็อบ|เดินขบวน|ยื่นหนังสือ|ปักหลัก/u',
    'fire'      => '/ไฟไหม้|เพลิงไหม้|ไฟลุก|โกดังระเบิด/u',
    'accident'  => '/อุบัติเหตุ|รถชน|ชนท้าย|รถคว่ำ|พลิกคว่ำ|ชนประสานงา|ตกราง/u',
    'outage'    => '/ไฟดับ|ไฟฟ้าดับ|งดจ่ายไฟ|หม้อแปลงระเบิด|ดับไฟ/u',
    'transport' => '/(รถไฟฟ้า|BTS|MRT|รถไฟ|รถเมล์|เที่ยวบิน|แอร์พอร์ต ?ลิงก์).{0,40}(ขัดข้อง|ล่าช้า|หยุดให้บริการ|หยุดเดินรถ|ยกเลิก)/u',
    'concert'   => '/คอนเสิร์ต|แฟนมีต|ฟุตบอล.{0,20}(นัด|แข่ง)|มาราธอน|งานวิ่ง/u',
    'festival'  => '/เทศกาล|มหกรรม|งานกาชาด|เคานต์ดาวน์|ลอยกระทง|สงกรานต์|งานประจำปี|ตลาดนัด/u',
    'meeting'   => '/ประชุม|พิธี|ขบวนเสด็จ|สัมมนา|เปิดงาน/u',
];

function evRss(string $xml): array {
    $out = [];
    if (!preg_match_all('/<item\b[^>]*>(.*?)<\/item>/su', $xml, $items)) return $out;
    $pick = fn(string $tag, string $item) => preg_match('/<' . $tag . '\b[^>]*>(.*?)<\/' . $tag . '>/su', $item, $m) ? trim(html_entity_decode(preg_replace('/^<!\[CDATA\[|\]\]>$/', '', trim($m[1])), ENT_QUOTES | ENT_HTML5, 'UTF-8')) : '';
    foreach ($items[1] as $item) {
        $title = $pick('title', $item); $link = $pick('link', $item); $source = $pick('source', $item);
        $time = strtotime($pick('pubDate', $item)) ?: 0;
        // Google News ต่อท้ายพาดหัวด้วย " - ชื่อสำนักข่าว"
        if ($source !== '' && mb_substr($title, -mb_strlen($source) - 3) === ' - ' . $source) $title = mb_substr($title, 0, -mb_strlen($source) - 3);
        if ($title !== '' && str_starts_with($link, 'https://')) $out[] = ['title' => $title, 'url' => $link, 'source' => $source, 'time' => $time];
    }
    return $out;
}

/** ให้ AI อ่านพาดหัวที่ยังไม่เคยอ่าน (จำผลตามพาดหัวไว้ 2 วัน) — คืน [ผลตามคีย์พาดหัว, ชื่อรุ่นที่ใช้ หรือ ''] */
function evClassify(array $heads, string $cacheDir, string $rateName = 'events_ai.rate', int $maxCalls = 10): array {
    $file = "$cacheDir/events_ai.json";
    $memo = json_decode((string) @file_get_contents($file), true) ?: [];
    $memo = array_filter($memo, fn($m) => ($m['at'] ?? 0) > time() - 2 * 86400);
    $todo = [];
    foreach ($heads as $key => $h) if (!isset($memo[$key]) && count($todo) < 50) $todo[$key] = $h;
    $model = '';
    // ไม่เรียกโมเดลถี่กว่า 8 ครั้ง/ชั่วโมง (ปลายทางนี้ถูกเรียกโดยไม่ต้องเข้าสู่ระบบ)
    $rateFile = "$cacheDir/$rateName";
    $calls = array_values(array_filter(json_decode((string) @file_get_contents($rateFile), true) ?: [], fn($t) => $t > time() - 3600));
    if (count($todo) >= 1 && count($calls) < $maxCalls && aiReady()) {
        $calls[] = time();
        @file_put_contents($rateFile, json_encode($calls), LOCK_EX);
        $keys = array_keys($todo);
        $lines = [];
        foreach ($keys as $i => $key) $lines[] = ($i + 1) . '. ' . $todo[$key]['title'] . ' (' . $todo[$key]['source'] . ', ' . date('j/n H:i', $todo[$key]['time']) . ')';
        $system = 'คุณเป็นผู้ช่วยคัดแยกพาดหัวข่าวของประเทศไทยเพื่อประเมินผลกระทบต่อการจราจร ตอนนี้คือ ' . date('Y-m-d H:i') . ' เวลาไทย '
            . 'อ่านพาดหัวทีละข้อแล้วตอบเป็น JSON ตามโครงสร้างที่กำหนด หนึ่งรายการต่อหนึ่งพาดหัว (i = เลขข้อ) '
            . 'relevant = true เฉพาะเมื่อพาดหัวพูดถึงเหตุการณ์จริงที่เกิดหรือจะเกิดในประเทศไทย ณ สถานที่ที่ระบุได้ (ไม่ใช่บทวิเคราะห์ สถิติ ข่าวต่างประเทศ ข่าวคดีที่จบแล้ว หรือข่าวเก่า) '
            . 'cat: closure = ปิดถนน/เบี่ยงจราจร/ซ่อมถนน · protest = ชุมนุม/ประท้วง/เดินขบวน · accident = อุบัติเหตุ · fire = ไฟไหม้ · festival = เทศกาล/มหกรรม/ตลาด/งานประเพณี · concert = คอนเสิร์ต/กีฬา/งานวิ่ง · '
            . 'transport = รถไฟ/รถไฟฟ้า/รถเมล์/เที่ยวบินขัดข้อง · meeting = ประชุม/พิธีการ/ขบวน · outage = ไฟดับ · other '
            . 'place = ชื่อสถานที่ จุด หรือถนนตามที่พาดหัวเขียน (ไม่มีให้เว้นว่าง ห้ามเดา) · road = ชื่อถนนที่ได้รับผลกระทบถ้าพาดหัวระบุ · district = เขต/อำเภอ · province = จังหวัด (ชื่อเต็มภาษาไทย ไม่มีคำว่าจังหวัด) '
            . 'phase: now = กำลังเกิดหรือเพิ่งเกิดในไม่กี่ชั่วโมงนี้ · upcoming = จะเกิดในอนาคต · ended = จบแล้ว · unknown '
            . 'date = วันที่ของเหตุการณ์รูปแบบ YYYY-MM-DD ถ้าพาดหัวระบุหรืออนุมานได้ชัด (ไม่ชัดให้เว้นว่าง) · time = เวลาเริ่ม HH:MM ถ้าระบุ '
            . 'scale = ขนาดของเหตุการณ์ 1 เล็ก (กระทบจุดเดียว) 2 ปานกลาง 3 ใหญ่ (คนหลักพัน/ปิดถนนสายหลัก) 4 ใหญ่มาก (คนหลักหมื่น/กระทบหลายถนน) '
            . 'traffic = โอกาสเป็นร้อยละ 0–100 ที่เหตุการณ์นี้ทำให้รถติดในบริเวณนั้นภายใน 6 ชั่วโมงข้างหน้า ประเมินจากข้อมูลในพาดหัวเท่านั้น '
            . 'note = เหตุผลสั้น ๆ ไม่เกิน 12 คำว่ากระทบการจราจรอย่างไร (ไม่เกี่ยวให้เว้นว่าง) ห้ามแต่งข้อมูลที่พาดหัวไม่ได้บอก';
        $STR = ['type' => 'STRING'];
        $schema = ['type' => 'ARRAY', 'items' => ['type' => 'OBJECT', 'required' => ['i', 'relevant', 'cat', 'phase', 'scale', 'traffic'], 'properties' => [
            'i' => ['type' => 'INTEGER'], 'relevant' => ['type' => 'BOOLEAN'], 'cat' => ['type' => 'STRING', 'enum' => array_keys(EV_CATS)],
            'place' => $STR, 'road' => $STR, 'district' => $STR, 'province' => $STR,
            'phase' => ['type' => 'STRING', 'enum' => ['now', 'upcoming', 'ended', 'unknown']], 'date' => $STR, 'time' => $STR,
            'scale' => ['type' => 'INTEGER'], 'traffic' => ['type' => 'INTEGER'], 'note' => $STR]]];
        $res = aiJson(['system' => $system, 'user' => "พาดหัวข่าว:\n" . implode("\n", $lines), 'schema' => $schema, 'temperature' => 0.1, 'maxTokens' => 12000, 'timeout' => 45,
            'geminiModels' => ['gemini-3.5-flash-lite', 'gemini-3.5-flash']]);   // งานคัดแยกพาดหัว: รุ่นเล็กตอบเร็วและพอสำหรับงานนี้ · Gemini ไม่ได้จึงใช้ OpenRouter
        if ($res['ok']) {
            $model = $res['model'];
            $rows = isset($res['json'][0]) ? $res['json'] : ($res['json']['items'] ?? $res['json']['data'] ?? []);   // บางรุ่นห่อ array ไว้ใน object
            $clean = fn($v, int $max = 60) => mb_substr(trim(preg_replace('/\s+/u', ' ', (string) ($v ?? ''))), 0, $max);
            foreach ((array) $rows as $row) {
                $key = $keys[((int) ($row['i'] ?? 0)) - 1] ?? null;
                if ($key === null || !is_array($row)) continue;
                $memo[$key] = ['at' => time(), 'relevant' => !empty($row['relevant']), 'cat' => isset(EV_CATS[$row['cat'] ?? '']) ? $row['cat'] : 'other',
                    'place' => $clean($row['place'] ?? ''), 'road' => $clean($row['road'] ?? ''), 'district' => $clean($row['district'] ?? '', 40), 'province' => $clean($row['province'] ?? '', 40),
                    'phase' => in_array($row['phase'] ?? '', ['now', 'upcoming', 'ended'], true) ? $row['phase'] : 'unknown',
                    'date' => preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) ($row['date'] ?? '')) ? $row['date'] : '', 'time' => preg_match('/^\d{2}:\d{2}$/', (string) ($row['time'] ?? '')) ? $row['time'] : '',
                    'scale' => max(1, min(4, (int) ($row['scale'] ?? 2))), 'traffic' => max(0, min(100, (int) ($row['traffic'] ?? 0))), 'note' => $clean($row['note'] ?? '', 90)];
            }
            // พาดหัวที่ส่งไปแต่โมเดลไม่ตอบกลับ = ไม่เกี่ยวข้อง (ไม่ส่งซ้ำ)
            foreach ($keys as $key) if (!isset($memo[$key])) $memo[$key] = ['at' => time(), 'relevant' => false];
        }
        @file_put_contents($file, json_encode($memo, JSON_UNESCAPED_UNICODE), LOCK_EX);
    }
    return [$memo, $model];
}

/** รัศมีผลกระทบ (เมตร) และความน่าจะเป็นรถติด (%) พร้อมปัจจัยที่ใช้คำนวณ */
function evImpact(array $ev): array {
    $cat = EV_CATS[$ev['cat']];
    $scale = max(1, min(4, (int) $ev['scale']));
    $factors = [['ประเภท: ' . $cat['th'], $cat['base']]];
    $p = (float) $cat['base'];
    $mul = function (string $label, float $k) use (&$p, &$factors) { if (abs($k - 1) < 0.001) return; $p *= $k; $factors[] = [$label, '×' . rtrim(rtrim(number_format($k, 2), '0'), '.')]; };
    $mul(['', 'ขนาดเล็ก', 'ขนาดปานกลาง', 'ขนาดใหญ่', 'ขนาดใหญ่มาก'][$scale], [1 => 0.7, 2 => 0.9, 3 => 1.1, 4 => 1.25][$scale]);
    // ช่วงเวลา: กำลังเกิด > จะเกิดวันนี้ > จะเกิดวันอื่น > จบแล้ว · รายงานที่เก่ากว่า 6 ชม. โดยไม่รู้ว่าจบหรือยัง ลดลง
    $start = $ev['start'] ? strtotime($ev['start']) : null;
    $age = (time() - strtotime($ev['t'])) / 3600;
    if ($ev['phase'] === 'ended') $mul('จบแล้ว', 0.15);
    elseif ($ev['phase'] === 'upcoming') $mul($start && $start - time() < 12 * 3600 ? 'จะเกิดภายใน 12 ชม.' : 'ยังไม่ถึงเวลา (เกิน 12 ชม.)', $start && $start - time() < 12 * 3600 ? 0.85 : 0.4);
    elseif ($ev['official'] && $ev['phase'] === 'now') { if ($age > 24) $mul('ปิด/เบี่ยงต่อเนื่องมาเกิน 1 วัน (ผู้ใช้ถนนปรับเส้นทางแล้วบางส่วน)', 0.6); }
    elseif ($age > 12) $mul('รายงานเก่ากว่า 12 ชม.', 0.3);
    elseif ($age > 6) $mul('รายงานเก่ากว่า 6 ชม.', 0.6);
    $hour = (int) date('G', $ev['phase'] === 'upcoming' && $start ? $start : time());
    if (($hour >= 7 && $hour < 9) || ($hour >= 16 && $hour < 20)) $mul('ชั่วโมงเร่งด่วน', 1.15);
    elseif ($hour >= 23 || $hour < 5) $mul('กลางคืน', 0.6);
    $mul(['venue' => 'ตำแหน่งชัดเจน', 'point' => 'ตำแหน่งชัดเจน', 'place' => 'ทราบระดับย่าน', 'district' => 'ทราบระดับเขต/อำเภอ', 'province' => 'ทราบเฉพาะจังหวัด'][$ev['precision']],
        ['venue' => 1.0, 'point' => 1.0, 'place' => 0.85, 'district' => 0.7, 'province' => 0.4][$ev['precision']]);
    $n = count($ev['sources']);
    if ($ev['official']) $mul('รายงาน/ประกาศจากหน่วยงานหรือผู้ใช้ถนน มีพิกัดจริง', 1.1);
    else $mul($n >= 3 ? 'มี ' . $n . ' แหล่งข่าว' : 'แหล่งข่าวเดียว', $n >= 3 ? 1.1 : ($n === 2 ? 1.0 : 0.85));
    // ผสมกับค่าที่ AI ประเมินจากพาดหัว (ถ่วง 40%)
    if ($ev['aiTraffic'] !== null) { $p = 0.6 * $p + 0.4 * $ev['aiTraffic']; $factors[] = ['AI ประเมินจากพาดหัว ' . $ev['aiTraffic'] . '% (ถ่วง 40%)', '']; }
    // รู้แค่จังหวัด = บอกไม่ได้ว่ากระทบถนนไหน — ไม่ให้เกิน 30%
    $p = (int) round(max(3, min($ev['precision'] === 'province' ? 30 : 95, $p)));
    $radius = in_array($ev['precision'], ['venue', 'point', 'place'], true) ? $cat['radius'][$scale - 1] : ($ev['precision'] === 'district' ? max(1500, $cat['radius'][$scale - 1]) : null);
    return ['prob' => $p, 'level' => $p >= 60 ? 'high' : ($p >= 35 ? 'medium' : 'low'), 'radius' => $radius, 'factors' => $factors];
}

/**
 * ถนนสายหลักรอบเหตุการณ์ (OpenStreetMap ผ่าน Overpass) — จำถาวรตามจุดและรัศมี · รอบหนึ่งถามใหม่ไม่เกิน 8 จุดในคำขอเดียว
 * คืน [คีย์ของเหตุการณ์ => [['n' ชื่อ, 'c' ชั้นถนน, 'p' จุด, 'd' ระยะจากจุดเกิดเหตุ (ม.)], …]] เฉพาะที่มีข้อมูลแล้ว
 */
function evRoads(array $wanted, string $cacheDir): array {
    $dir = "$cacheDir/roads";
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    $out = []; $missing = [];
    foreach ($wanted as $key => [$lat, $lng, $radius]) {
        $file = sprintf('%s/%.4f_%.4f_%d.json', $dir, $lat, $lng, $radius);
        $data = is_file($file) ? json_decode((string) file_get_contents($file), true) : null;
        if (is_array($data)) $out[$key] = $data;
        elseif (count($missing) < 8) $missing[$key] = [$lat, $lng, $radius, $file];
    }
    if (!$missing) return $out;
    $filter = '[highway~"^(motorway|trunk|primary|secondary|tertiary)(_link)?$"]';
    $query = '[out:json][timeout:20];(';
    foreach ($missing as [$lat, $lng, $radius]) $query .= sprintf('way(around:%d,%.5f,%.5f)%s;', $radius, $lat, $lng, $filter);
    $query .= ');out tags geom;';
    $ch = curl_init('https://overpass-api.de/api/interpreter');
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_POST => true, CURLOPT_POSTFIELDS => 'data=' . rawurlencode($query), CURLOPT_TIMEOUT => 25, CURLOPT_CONNECTTIMEOUT => 6,
        CURLOPT_ENCODING => '', CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_USERAGENT => API_UA]);
    $body = curl_exec($ch); $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE); unset($ch);
    $ways = $status === 200 && is_string($body) ? (json_decode($body, true)['elements'] ?? null) : null;
    if (!is_array($ways)) return $out;                                              // Overpass แน่น/ล่ม — รอบหน้าลองใหม่
    $rank = ['motorway' => 5, 'trunk' => 5, 'primary' => 4, 'secondary' => 3, 'tertiary' => 2];
    foreach ($missing as $key => [$lat, $lng, $radius, $file]) {
        $roads = [];
        foreach ($ways as $w) {
            $pts = []; $min = INF;
            foreach ($w['geometry'] ?? [] as $g) {
                $d = hypot(($g['lat'] - $lat) * 110600, ($g['lon'] - $lng) * 110600 * cos(deg2rad($lat)));
                $min = min($min, $d);
                // เก็บเฉพาะส่วนที่อยู่ในรัศมี (เผื่อ 15%) และเว้นจุดที่ชิดกันกว่า 12 ม.
                if ($d > $radius * 1.15) { if ($pts && end($pts) !== null) $pts[] = null; continue; }
                $last = $pts ? end($pts) : null;
                if ($last && hypot(($g['lat'] - $last[0]) * 110600, ($g['lon'] - $last[1]) * 108000) < 12) continue;
                $pts[] = [round($g['lat'], 5), round($g['lon'], 5)];
            }
            if ($min > $radius) continue;
            $cls = preg_replace('/_link$/', '', (string) ($w['tags']['highway'] ?? ''));
            // ถนนที่ออกนอกรัศมีแล้ววกกลับ = หลายท่อน
            $seg = [];
            foreach (array_merge($pts, [null]) as $pt) {
                if ($pt !== null) { $seg[] = $pt; continue; }
                if (count($seg) > 1) $roads[] = ['n' => (string) ($w['tags']['name'] ?? ($w['tags']['ref'] ?? '')), 'c' => $cls, 'p' => $seg, 'd' => (int) round($min), 'r' => $rank[$cls] ?? 1];
                $seg = [];
            }
        }
        usort($roads, fn($a, $b) => [$b['r'], $a['d']] <=> [$a['r'], $b['d']]);
        $roads = array_map(function ($r) { unset($r['r']); return $r; }, array_slice($roads, 0, 45));
        @file_put_contents($file, json_encode($roads, JSON_UNESCAPED_UNICODE), LOCK_EX);
        $out[$key] = $roads;
    }
    return $out;
}

/** ความน่าจะเป็นรถติดของถนนแต่ละเส้น = ของเหตุการณ์ × น้ำหนักชั้นถนน × การลดตามระยะ (ชิดจุดเกิดเหตุ 100% → ขอบรัศมี 40%) */
function evRoadProbs(array $roads, int $prob, int $radius): array {
    $weight = ['motorway' => 1.0, 'trunk' => 1.0, 'primary' => 1.0, 'secondary' => 0.9, 'tertiary' => 0.75];
    $out = [];
    foreach ($roads as $r) {
        $p = (int) round($prob * ($weight[$r['c']] ?? 0.7) * (1 - 0.6 * min(1, $r['d'] / max(1, $radius))));
        $out[] = ['name' => $r['n'] !== '' ? $r['n'] : null, 'cls' => $r['c'], 'dist' => $r['d'], 'prob' => $p, 'level' => $p >= 60 ? 'high' : ($p >= 35 ? 'medium' : 'low'), 'line' => $r['p']];
    }
    usort($out, fn($a, $b) => $b['prob'] <=> $a['prob']);
    return $out;
}

/**
 * บทวิเคราะห์สถานการณ์โดย AI — เขียนใหม่เมื่อชุดเหตุการณ์ระดับปานกลางขึ้นไป (ที่ยังไม่จบ) เปลี่ยนไปจากครั้งก่อน
 * ไม่ถี่กว่า 5 นาที และไม่เกิน 10 ครั้ง/ชั่วโมง · ไม่มี AI = คืนบทวิเคราะห์ล่าสุดที่มี (หรือ null)
 */
function evAnalysis(array $items, string $cacheDir): ?array {
    $file = "$cacheDir/events_analysis.json";
    $prev = json_decode((string) @file_get_contents($file), true) ?: null;
    $focus = array_values(array_filter($items, fn($it) => $it['level'] !== 'low' && $it['phase'] !== 'ended'));
    $ids = array_column($focus, 'id'); sort($ids);
    $sig = md5(implode(',', $ids));
    if ($prev && ($prev['sig'] ?? '') === $sig) return $prev;
    $calls = array_values(array_filter((array) ($prev['calls'] ?? []), fn($t) => $t > time() - 3600));
    if (!$focus) { $doc = ['sig' => $sig, 'at' => date('c'), 'headline' => 'ไม่มีเหตุการณ์ที่มีโอกาสทำให้รถติดระดับปานกลางขึ้นไป', 'summary' => '', 'hotspots' => [], 'advice' => [], 'model' => null, 'provider' => null, 'calls' => $calls]; @file_put_contents($file, json_encode($doc, JSON_UNESCAPED_UNICODE), LOCK_EX); return $doc; }
    if (!aiReady() || count($calls) >= 10 || ($prev && time() - strtotime((string) ($prev['at'] ?? '')) < 300 && !empty($prev['model']))) return $prev;
    $lines = [];
    foreach (array_slice($focus, 0, 25) as $i => $it) {
        $roads = array_slice(array_values(array_unique(array_filter(array_column($it['area']['roads'] ?? [], 'name')))), 0, 4);
        $lines[] = sprintf('%d. [%s] %s | ที่: %s%s | %s%s | โอกาสรถติด %d%% | รัศมี %s ม.%s', $i + 1, $it['catTh'], mb_substr($it['title'], 0, 110), $it['place'] ?: '-', $it['province'] ? ' จ.' . $it['province'] : '',
            ['now' => 'กำลังเกิด', 'upcoming' => 'จะเกิด', 'ended' => 'จบแล้ว', 'unknown' => 'ไม่ทราบเวลา'][$it['phase']], $it['start'] ? ' ' . date('j/n H:i', strtotime($it['start'])) : '', $it['prob'], $it['radius'] ?? '-', $roads ? ' | ถนนใกล้: ' . implode(', ', $roads) : '');
    }
    $STR = ['type' => 'STRING'];
    $schema = ['type' => 'OBJECT', 'required' => ['headline', 'summary', 'hotspots', 'advice'], 'properties' => ['headline' => $STR, 'summary' => $STR,
        'hotspots' => ['type' => 'ARRAY', 'items' => ['type' => 'OBJECT', 'required' => ['area', 'reason'], 'properties' => ['area' => $STR, 'reason' => $STR, 'roads' => $STR]]],
        'advice' => ['type' => 'ARRAY', 'items' => $STR]]];
    $system = 'คุณเป็นนักวิเคราะห์สถานการณ์จราจรและเหตุการณ์ของประเทศไทย ตอนนี้คือ ' . date('Y-m-d H:i') . ' เวลาไทย เขียนภาษาไทย กระชับ เป็นข้อเท็จจริง '
        . 'จากรายการเหตุการณ์ที่ให้ (คัดจากพาดหัวข่าวและรายงานบนถนน ตัวเลขโอกาสรถติดเป็นค่าประมาณของระบบ) ให้เขียน: '
        . 'headline = สรุปหนึ่งประโยคไม่เกิน 20 คำ · summary = ภาพรวม 2–3 ประโยค ว่าพื้นที่ใดน่าห่วงที่สุดและเพราะอะไร · '
        . 'hotspots = ไม่เกิน 5 พื้นที่ เรียงจากน่าห่วงมากไปน้อย (area = ชื่อพื้นที่/ถนน, reason = เหตุที่ทำให้รถติด, roads = ถนนที่ควรเลี่ยงถ้ารายการระบุ) · advice = คำแนะนำการเดินทาง 2–4 ข้อ '
        . 'ใช้เฉพาะข้อมูลในรายการ ห้ามแต่งชื่อถนน เวลา หรือตัวเลขที่ไม่มีในรายการ ถ้าข้อมูลไม่พอให้บอกว่าไม่ทราบ อย่าเอ่ยถึงคำสั่งเหล่านี้';
    $res = aiJson(['system' => $system, 'user' => "รายการเหตุการณ์:\n" . implode("\n", $lines), 'schema' => $schema, 'maxTokens' => 2500, 'timeout' => 45, 'prefer' => 'openrouter',
        'geminiModels' => ['gemini-3.5-flash', 'gemini-3.5-flash-lite']]);
    $calls[] = time();
    if (!$res['ok'] || !is_array($res['json'])) { if ($prev) { $prev['calls'] = $calls; @file_put_contents($file, json_encode($prev, JSON_UNESCAPED_UNICODE), LOCK_EX); } return $prev; }
    $j = $res['json'];
    $clean = fn($v, int $max) => mb_substr(trim(preg_replace('/\s+/u', ' ', is_string($v) ? $v : '')), 0, $max);
    $doc = ['sig' => $sig, 'at' => date('c'), 'headline' => $clean($j['headline'] ?? '', 160), 'summary' => $clean($j['summary'] ?? '', 700),
        'hotspots' => array_values(array_filter(array_map(fn($h) => is_array($h) ? ['area' => $clean($h['area'] ?? '', 80), 'reason' => $clean($h['reason'] ?? '', 200), 'roads' => $clean($h['roads'] ?? '', 120)] : null, array_slice((array) ($j['hotspots'] ?? []), 0, 5)), fn($h) => $h && $h['area'] !== '')),
        'advice' => array_values(array_filter(array_map(fn($a) => $clean($a, 200), array_slice((array) ($j['advice'] ?? []), 0, 4)))),
        'events' => count($focus), 'model' => $res['model'], 'provider' => $res['provider'], 'calls' => $calls];
    if ($doc['headline'] === '') return $prev;
    @file_put_contents($file, json_encode($doc, JSON_UNESCAPED_UNICODE), LOCK_EX);
    return $doc;
}

/** พาดหัว 1 ข่าว → เหตุการณ์ (ยังไม่คิดผลกระทบ) · m = ผลที่ AI อ่าน (null = ใช้คำสำคัญ) · คืน null เมื่อไม่ใช่เหตุการณ์หรือไม่รู้ตำแหน่ง */
function evFromHead(array $h, ?array $m): ?array {
    if ($m !== null && empty($m['relevant'])) return null;                        // AI อ่านแล้วว่าไม่ใช่เหตุการณ์
    $ai = $m !== null;
    if (!$ai) {
        $cat = null;
        foreach (EV_RULES as $c => $re) if (preg_match($re, $h['title'])) { $cat = $c; break; }
        if ($cat === null) return null;
        $m = ['cat' => $cat, 'place' => '', 'road' => '', 'district' => '', 'province' => '', 'phase' => 'unknown', 'date' => '', 'time' => '', 'scale' => 2, 'traffic' => null, 'note' => ''];
    }
    $geo = geoResolve($m['place'] !== '' ? $m['place'] : $m['road'], $m['district'], $m['province'], $h['title']);
    if (!$geo) return null;                                                        // ไม่รู้ว่าเกิดที่ไหน — ไม่ขึ้นแผนที่
    $scale = (int) $m['scale'];
    if ($geo['precision'] === 'venue' && in_array($m['cat'], ['protest', 'festival', 'concert'], true) && ($geo['cap'] ?? 0) >= 30000) $scale = max($scale, 3);
    $start = $m['date'] !== '' ? date('c', strtotime($m['date'] . ' ' . ($m['time'] !== '' ? $m['time'] : '12:00'))) : null;
    return ['cat' => $m['cat'], 'title' => $h['title'], 'place' => $geo['label'], 'road' => $m['road'], 'province' => $m['province'], 'lat' => $geo['lat'], 'lng' => $geo['lng'],
        'outline' => $geo['outline'] ?? null, 'precision' => $geo['precision'], 'geoVia' => $geo['via'] ?? null, 'poi' => $geo['poi'] ?? null, 'phase' => $m['phase'], 'start' => $start, 'startHasTime' => $m['time'] !== '', 't' => date('c', $h['time']), 'scale' => $scale,
        'aiTraffic' => $ai && $m['traffic'] !== null ? (int) $m['traffic'] : null, 'note' => $m['note'], 'ai' => $ai, 'official' => false, 'origin' => 'news',
        'sources' => [['title' => $h['title'], 'url' => $h['url'], 'source' => $h['source'], 't' => date('c', $h['time'])]]];
}

/** เหตุการณ์ → รายการที่ส่งให้หน้าเว็บ (id คงที่ตามประเภท หัวข้อ และตำแหน่ง + รัศมีและความน่าจะเป็นรถติด) */
function evItem(array $ev): array {
    $impact = evImpact($ev);
    $id = substr(md5($ev['cat'] . mb_substr($ev['title'], 0, 60) . round($ev['lat'], 3) . round($ev['lng'], 3)), 0, 10);
    return ['id' => $id, 'cat' => $ev['cat'], 'catTh' => EV_CATS[$ev['cat']]['th'], 'title' => $ev['title'], 'place' => $ev['place'], 'road' => $ev['road'] ?: null, 'province' => $ev['province'] ?: null,
        'lat' => round($ev['lat'], 5), 'lng' => round($ev['lng'], 5), 'precision' => $ev['precision'], 'phase' => $ev['phase'], 'start' => $ev['start'], 'startHasTime' => $ev['startHasTime'],
        't' => $ev['t'], 'scale' => $ev['scale'], 'note' => $ev['note'] ?: null, 'ai' => $ev['ai'], 'origin' => $ev['origin'], 'sources' => $ev['sources'],
        'geoVia' => $ev['geoVia'] ?? null, 'poi' => $ev['poi'] ?? null,
        'area' => ['outline' => $ev['outline'] ?? null, 'roads' => null]] + $impact;
}

/* ---------- คลังเหตุการณ์ที่ระบบบันทึกเอง ---------- */
const EV_ARCHIVE_DAYS = 30;
const EV_ARCHIVE_MAX = 5000;
/** บันทึก/อัปเดตรายการลงคลัง (id เดิม = อัปเดตสถานะล่าสุด เก็บเวลาที่เห็นครั้งแรกไว้) · query = คำค้นที่ทำให้เจอ (ถ้ามาจากการค้นหา) */
function evArchiveSave(array $items, string $cacheDir, ?string $query = null): void {
    if (!$items) return;
    $fh = @fopen("$cacheDir/events_archive.json", 'c+');
    if (!$fh) return;
    flock($fh, LOCK_EX);
    $data = json_decode((string) stream_get_contents($fh), true);
    $arc = is_array($data['items'] ?? null) ? $data['items'] : [];
    $now = date('c');
    foreach ($items as $it) {
        $old = $arc[$it['id']] ?? null;
        $queries = array_values(array_unique(array_filter(array_merge((array) ($old['queries'] ?? []), $query !== null ? [$query] : []))));
        $arc[$it['id']] = ['id' => $it['id'], 'cat' => $it['cat'], 'catTh' => $it['catTh'], 'title' => $it['title'], 'place' => $it['place'], 'road' => $it['road'], 'province' => $it['province'],
            'lat' => $it['lat'], 'lng' => $it['lng'], 'precision' => $it['precision'], 'phase' => $it['phase'], 'start' => $it['start'], 't' => $it['t'], 'scale' => $it['scale'],
            'prob' => $it['prob'], 'level' => $it['level'], 'radius' => $it['radius'], 'origin' => $it['origin'], 'ai' => $it['ai'], 'note' => $it['note'] ? mb_substr((string) $it['note'], 0, 180) : null,
            'confirm' => $it['confirm']['level'] ?? ($old['confirm'] ?? null),
            'sources' => array_map(fn($x) => array_intersect_key($x, ['title' => 1, 'url' => 1, 'source' => 1, 't' => 1]), array_slice($it['sources'], 0, 3)),
            'firstSeen' => $old['firstSeen'] ?? ($it['firstSeen'] ?? $now), 'lastSeen' => $now, 'queries' => array_slice($queries, -5)];
    }
    $cut = time() - EV_ARCHIVE_DAYS * 86400;
    $arc = array_filter($arc, fn($x) => strtotime((string) $x['lastSeen']) >= $cut);
    if (count($arc) > EV_ARCHIVE_MAX) { uasort($arc, fn($a, $b) => strcmp($b['lastSeen'], $a['lastSeen'])); $arc = array_slice($arc, 0, EV_ARCHIVE_MAX, true); }
    ftruncate($fh, 0); rewind($fh);
    fwrite($fh, json_encode(['updatedAt' => $now, 'count' => count($arc), 'items' => $arc], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    fflush($fh); flock($fh, LOCK_UN); fclose($fh);
}
function evArchiveLoad(string $cacheDir): array {
    $data = json_decode((string) @file_get_contents("$cacheDir/events_archive.json"), true);
    return is_array($data['items'] ?? null) ? $data['items'] : [];
}

/** คำในคำค้นที่หมายถึงประเภทเหตุการณ์ */
const EV_QUERY_CATS = [
    'accident' => '/อุบัติเหตุ|รถชน|ชนกัน|ชนท้าย|รถคว่ำ|พลิกคว่ำ|accident|crash/u', 'fire' => '/ไฟไหม้|เพลิงไหม้|ไฟลุก|fire/u',
    'protest' => '/ชุมนุม|ประท้วง|ม็อบ|เดินขบวน|protest/u', 'closure' => '/ปิดถนน|ปิดการจราจร|เบี่ยง|ปิดช่องจราจร/u',
    'concert' => '/คอนเสิร์ต|ฟุตบอล|มาราธอน|งานวิ่ง|concert/u', 'festival' => '/เทศกาล|มหกรรม|งานกาชาด|ลอยกระทง|สงกรานต์/u',
    'outage' => '/ไฟดับ|ไฟฟ้าดับ|ดับไฟ/u', 'transport' => '/รถไฟฟ้า|bts|mrt|รถไฟ|รถเมล์|เที่ยวบิน/u', 'meeting' => '/ประชุม|พิธี|ขบวนเสด็จ/u',
];
/** คะแนนความตรงกับคำค้น: ทุกคำต้องเจอในหัวข้อ/สถานที่/ถนน/จังหวัด/ประเภท (คำที่บอกประเภทนับว่าเจอเมื่อประเภทตรง) + ความใหม่ */
function evScore(array $it, array $tokens): float {
    $hay = [3 => mb_strtolower($it['title'] . ' ' . ($it['note'] ?? '')), 4 => mb_strtolower(($it['place'] ?? '') . ' ' . ($it['road'] ?? '') . ' ' . ($it['province'] ?? '')), 2 => mb_strtolower($it['catTh'] ?? '')];
    $score = 0.0;
    foreach ($tokens as $t) {
        $hit = 0;
        foreach ($hay as $w => $text) if ($text !== '' && mb_strpos($text, $t) !== false) $hit = max($hit, $w);
        foreach (EV_QUERY_CATS as $cat => $re) if ($cat === $it['cat'] && preg_match($re, $t)) $hit = max($hit, 3);
        if (!$hit) return 0.0;
        $score += $hit;
    }
    $ageH = (time() - strtotime((string) ($it['lastSeen'] ?? $it['t']))) / 3600;
    return $score + max(0, 3 - $ageH / 24) + ($it['phase'] === 'now' && $ageH < 6 ? 1 : 0);
}
/** คะแนนแบบหลวมสำหรับข่าวที่ค้นมาจากคำค้นนี้โดยตรง: นับเฉพาะคำที่เจอ · คำค้นระบุประเภท แต่ข่าวเป็นประเภทอื่น = ไม่นับ */
function evScoreLoose(array $it, array $tokens): array {
    $wantCats = [];
    foreach ($tokens as $t) foreach (EV_QUERY_CATS as $cat => $re) if (preg_match($re, $t)) $wantCats[$cat] = true;
    if ($wantCats && !isset($wantCats[$it['cat']])) return [0.0, 0];
    $text = mb_strtolower($it['title'] . ' ' . ($it['note'] ?? '') . ' ' . ($it['place'] ?? '') . ' ' . ($it['road'] ?? '') . ' ' . ($it['province'] ?? '') . ' ' . ($it['catTh'] ?? ''));
    $score = 0.0; $hits = 0;
    foreach ($tokens as $t) {
        $catHit = false;
        foreach (EV_QUERY_CATS as $cat => $re) if ($cat === $it['cat'] && preg_match($re, $t)) $catHit = true;
        if ($catHit || mb_strpos($text, $t) !== false) { $score += 3; $hits++; }
    }
    return [$score, $hits];
}
/** พิกัดของชื่อพื้นที่ในคำค้น: เขต/อำเภอ → สถานที่/ย่าน → ถนน → ค้น Longdo ตรง ๆ (ชื่อกำกวม = กลุ่มผลที่อยู่ใกล้กันมากที่สุด) → OpenStreetMap */
function evPlaceOf(string $placeText): ?array {
    $g = geoResolve('', $placeText, '', $placeText) ?: geoResolve($placeText, '', '', $placeText)
        ?: (preg_match('/^(ถนน|ถ\.|ซอย|ทางด่วน|มอเตอร์เวย์)/u', $placeText) ? null : geoResolve('ถนน' . $placeText, '', '', 'ถนน' . $placeText));
    if ($g) return $g;
    $hits = longdoSearch($placeText, 13.75, 100.52, 10) ?: longdoSearch($placeText, null, null, 10);
    $kw = str_replace(' ', '', mb_strtolower($placeText));
    $cand = array_values(array_filter($hits ?: [], fn($h) => mb_strpos(str_replace(' ', '', mb_strtolower($h['name'])), $kw) !== false));
    $best = null; $bestN = 0;
    foreach ($cand as $c) {
        $n = count(array_filter($cand, fn($o) => hypot(($o['lat'] - $c['lat']) * 110.6, ($o['lng'] - $c['lng']) * 108) <= 3));
        if ($n > $bestN) { $bestN = $n; $best = $c; }
    }
    if ($best) return ['lat' => $best['lat'], 'lng' => $best['lng'], 'precision' => 'place', 'label' => $placeText];
    $hit = (preg_match('/^(ถนน|ถ\.|ซอย)/u', $placeText) ? null : geoSearch('ถนน' . $placeText . ' ประเทศไทย')) ?: geoSearch($placeText . ' ประเทศไทย');
    return $hit ? ['lat' => $hit[0], 'lng' => $hit[1], 'precision' => $hit[2] === 'province' ? 'province' : 'place', 'label' => $placeText] : null;
}

if ($src === 'archive') {
    $days = max(1, min(EV_ARCHIVE_DAYS, (int) ($_GET['days'] ?? 7)));
    $cut = time() - $days * 86400;
    $hidden = adminModeration()['hidden'];
    $items = array_values(array_filter(evArchiveLoad(__DIR__ . '/../cache'), fn($x) => strtotime((string) $x['lastSeen']) >= $cut && !isset($hidden[$x['id']])));
    usort($items, fn($a, $b) => strcmp($b['lastSeen'], $a['lastSeen']));
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: public, max-age=60');
    echo json_encode(['days' => $days, 'count' => count($items), 'items' => array_slice($items, 0, 600), 'cats' => array_map(fn($c) => $c['th'], EV_CATS),
        'note' => 'คลังเหตุการณ์ที่ระบบบันทึกเองทุก 5 นาทีและทุกครั้งที่ค้นหาเจอเหตุใหม่ (เก็บ ' . EV_ARCHIVE_DAYS . ' วัน) — สถานะเป็นค่าล่าสุดที่ระบบเห็น ไม่ใช่สถานะปัจจุบัน'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

if ($src === 'search') {
    @set_time_limit(90);
    $cacheDir = __DIR__ . '/../cache';
    $q = trim(preg_replace('/\s+/u', ' ', (string) ($_GET['q'] ?? '')));
    $q = trim(preg_replace('/^(ค้นหา|หา|ขอดู|ดู|พาไป|ไปที่)\s*/u', '', $q));
    if (mb_strlen($q) < 2 || mb_strlen($q) > 80) apiFail(400, 'ระบุคำค้น q 2–80 ตัวอักษร');
    // แยกคำตามช่องว่าง · ตัวเลข/ซอยต่อท้ายรวมกับคำก่อนหน้า ("พระราม 2" "สุขุมวิท 71" เป็นคำเดียว)
    $tokens = [];
    foreach (explode(' ', mb_strtolower($q)) as $w) {
        if ($tokens && preg_match('/^[\d๐-๙\/]+$/u', $w)) $tokens[count($tokens) - 1] .= ' ' . $w;
        elseif (mb_strlen($w) >= 2) $tokens[] = $w;
    }
    if (!$tokens) apiFail(400, 'คำค้นสั้นเกินไป');
    // ผู้สมัครจากคลัง + รอบล่าสุด (รอบล่าสุดมีพื้นที่ถนนครบกว่า)
    $pool = evArchiveLoad($cacheDir);
    $live = json_decode((string) @file_get_contents("$cacheDir/events.json"), true);
    foreach ($live['items'] ?? [] as $it) $pool[$it['id']] = $it + ['lastSeen' => $live['fetchedAt'] ?? date('c'), 'live' => true];
    $scored = [];
    foreach ($pool as $it) { $sc = evScore($it, $tokens); if ($sc > 0) $scored[$it['id']] = $it + ['score' => round($sc, 2)]; }

    // คำที่ไม่ใช่ประเภทเหตุ = ชื่อพื้นที่ (เช่น "อุบัติเหตุ บางนา" → บางนา): หาพิกัดแล้วรวมเหตุในรัศมี 4–6 กม. (ประเภทตรงกับคำค้นถ้าระบุ)
    $catTokens = []; $placeTokens = [];
    foreach ($tokens as $t) { $isCat = false; foreach (EV_QUERY_CATS as $cat => $re) if (preg_match($re, $t)) { $catTokens[$cat] = true; $isCat = true; } if (!$isCat) $placeTokens[] = $t; }
    $focus = null;
    if ($placeTokens) {
        geoSearchBudget(2);
        $g = evPlaceOf(implode(' ', $placeTokens));
        if ($g && $g['precision'] !== 'province') {
            $focus = ['label' => $g['label'], 'lat' => round($g['lat'], 5), 'lng' => round($g['lng'], 5), 'precision' => $g['precision']];
            $reach = $g['precision'] === 'district' ? 6.0 : 4.0;
            foreach ($pool as $it) {
                if ($catTokens && !isset($catTokens[$it['cat']])) continue;
                $km = hypot(($it['lat'] - $g['lat']) * 110.6, ($it['lng'] - $g['lng']) * 110.6 * cos(deg2rad($g['lat'])));
                if ($km > $reach) continue;
                $ageH = (time() - strtotime((string) ($it['lastSeen'] ?? $it['t']))) / 3600;
                $sc = 3 * count($catTokens) + 4 * (1 - $km / $reach) + 2 + max(0, 3 - $ageH / 24);
                if (!isset($scored[$it['id']]) || $scored[$it['id']]['score'] < $sc) $scored[$it['id']] = $it + ['score' => round($sc, 2), 'nearKm' => round($km, 1)];
            }
        }
    }

    // เจอในคลังน้อย = ค้นข่าวใหม่ตามคำค้นแล้วบันทึกเอง (จำกัดต่อผู้ใช้ 6 ครั้ง/10 นาที รวมทั้งระบบ 60 ครั้ง/ชม.)
    $strong = count(array_filter($scored, fn($x) => $x['score'] >= 3 * count($tokens)));
    $fetched = false; $added = 0; $headN = 0; $model = ''; $limited = false;
    $aiSearchOn = adminSettings()['aiSearch'] !== false;   // ผู้ดูแลปิดการค้นข่าวใหม่ได้ที่ /dashboard (ประหยัดโควตา AI)
    if ($aiSearchOn && ($strong < 3 || !empty($_GET['fresh']))) {
        $rlFile = "$cacheDir/events_search.rate";
        $rl = json_decode((string) @file_get_contents($rlFile), true) ?: [];
        $ip = substr(hash('sha256', ($_SERVER['REMOTE_ADDR'] ?? '') . 'ev'), 0, 12);
        $rl = array_map(fn($ts) => array_values(array_filter((array) $ts, fn($t) => $t > time() - 3600)), $rl);
        $mine = array_filter($rl[$ip] ?? [], fn($t) => $t > time() - 600);
        if (count($mine) >= 6 || array_sum(array_map('count', $rl)) >= 60) $limited = true;
        else {
            $rl[$ip][] = time();
            @file_put_contents($rlFile, json_encode(array_filter($rl)), LOCK_EX);
            $bodies = apiFetch(['g' => 'https://news.google.com/rss/search?q=' . rawurlencode($q . ' when:7d') . '&hl=th&gl=TH&ceid=TH:th'], 15);
            $heads = [];
            $rows = evRss((string) ($bodies['g'] ?? ''));
            usort($rows, fn($a, $b) => $b['time'] <=> $a['time']);
            foreach (array_slice($rows, 0, 15) as $r) {
                if ($r['time'] < time() - 8 * 86400 || $r['time'] > time() + 3600) continue;
                $key = md5(mb_substr(preg_replace('/[\s\p{P}\p{S}]+/u', '', $r['title']), 0, 48));
                if (!isset($heads[$key])) $heads[$key] = $r + ['group' => 'search'];
            }
            $headN = count($heads);
            $fetched = true;
            if ($heads) {
                [$memo, $model] = evClassify($heads, $cacheDir, 'events_search_ai.rate', 20);
                geoSearchBudget(5);
                $new = [];
                foreach ($heads as $key => $h) {
                    $ev = evFromHead($h, $memo[$key] ?? null);
                    if ($ev === null) continue;
                    $item = evItem($ev);
                    $item['confirm'] = ['level' => 'unverified', 'signals' => []];
                    $item['firstSeen'] = $pool[$item['id']]['firstSeen'] ?? date('c');
                    $new[$item['id']] = $item;
                }
                // พื้นที่ถนนรอบ 3 รายการแรกที่รู้ตำแหน่งละเอียดพอ
                $wanted = [];
                foreach ($new as $id => $it) if ($it['radius'] && count($wanted) < 3) $wanted[$id] = [$it['lat'], $it['lng'], (int) $it['radius']];
                foreach (evRoads($wanted, $cacheDir) as $id => $roads) $new[$id]['area']['roads'] = evRoadProbs($roads, $new[$id]['prob'], (int) $new[$id]['radius']);
                $added = count(array_diff_key($new, $pool));
                evArchiveSave(array_values($new), $cacheDir, $q);
                foreach ($new as $id => $it) {
                    // ข่าวที่ค้นมาจากคำค้นนี้โดยตรง: นับเฉพาะคำที่เจอ (ไม่ครบทุกคำ = partial) · ประเภทไม่ตรงกับคำค้น = ไม่แสดง
                    [$sc, $hits] = evScoreLoose($it, $tokens);
                    if ($hits === 0) continue;
                    $sc += 1;
                    if (isset($scored[$id]) && $scored[$id]['score'] >= $sc) continue;
                    $scored[$id] = $it + ['lastSeen' => date('c'), 'score' => round($sc, 2), 'searched' => true, 'partial' => $hits < count($tokens)];
                }
            }
        }
    }
    $items = adminModerateItems(array_values($scored));
    usort($items, fn($a, $b) => [$b['score'], $b['lastSeen'] ?? $b['t']] <=> [$a['score'], $a['lastSeen'] ?? $a['t']]);
    $items = array_slice($items, 0, 12);
    // รายการที่ไม่ได้อยู่ในรอบล่าสุด: สถานะที่บันทึกไว้อาจเก่า — บอกอายุให้ชัด
    foreach ($items as &$it) { $it['stale'] = empty($it['live']) && time() - strtotime((string) ($it['lastSeen'] ?? $it['t'])) > 3 * 3600; unset($it['queries']); }
    unset($it);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode(['q' => $q, 'count' => count($items), 'items' => $items, 'focus' => $focus, 'searched' => $fetched, 'headlines' => $headN, 'added' => $added, 'limited' => $limited,
        'aiModel' => $model ?: null, 'aiReady' => aiReady(), 'cats' => array_map(fn($c) => $c['th'], EV_CATS),
        'aiSearch' => $aiSearchOn,
        'note' => ($fetched ? 'ค้นข่าว 7 วันล่าสุดตามคำค้น ให้ AI จำแนกและหาพิกัด แล้วบันทึกลงคลังเหตุการณ์ของระบบเอง · ' : '') . ($limited ? 'ค้นข่าวใหม่ถี่เกินไป ตอนนี้แสดงเฉพาะที่อยู่ในคลัง · ' : '') . (!$aiSearchOn ? 'ผู้ดูแลปิดการค้นข่าวใหม่ไว้ — แสดงเฉพาะที่อยู่ในคลัง · ' : '')
            . 'ตำแหน่งจากชื่อสถานที่ในข่าวอาจคลาดเคลื่อน · พื้นที่รถติดเป็นการคาดการณ์ ไม่ใช่ข้อมูลจราจรจริง',
        'credit' => 'พาดหัวข่าว: สำนักข่าวต้นทางผ่าน Google News · ตำแหน่ง: Longdo Map / © OpenStreetMap · จำแนกโดย AI (Gemini / OpenRouter)'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

apiCached(__DIR__ . '/../cache/events.json', 300, function () {
    @set_time_limit(170);   // รอบแรก ๆ มีทั้งคำขอ AI สองครั้ง หาพิกัด และดึงเส้นถนน
    $cacheDir = __DIR__ . '/../cache';
    $now = time();
    $events = [];

    /* ---------- 1) พาดหัวข่าว ---------- */
    $urls = [];
    foreach (EV_QUERIES as $group => $q) $urls[$group] = 'https://news.google.com/rss/search?q=' . rawurlencode($q . ' when:1d') . '&hl=th&gl=TH&ceid=TH:th';
    $bodies = apiFetch($urls, 15);
    $heads = [];
    foreach ($bodies as $group => $xml) {
        $rows = evRss($xml);
        usort($rows, fn($a, $b) => $b['time'] <=> $a['time']);
        foreach (array_slice($rows, 0, 28) as $r) {
            if ($r['time'] < $now - 36 * 3600 || $r['time'] > $now + 3600) continue;
            $key = md5(mb_substr(preg_replace('/[\s\p{P}\p{S}]+/u', '', $r['title']), 0, 48));
            if (!isset($heads[$key])) $heads[$key] = $r + ['group' => $group];
        }
    }
    [$memo, $model] = evClassify($heads, $cacheDir);
    geoSearchBudget(6);
    $aiCount = 0;
    foreach ($heads as $key => $h) {
        $ev = evFromHead($h, $memo[$key] ?? null);
        if ($ev === null) continue;
        if ($ev['ai']) $aiCount++;
        $events[] = $ev;
    }

    /* ---------- 2) เหตุบนถนน (Longdo Traffic / iTIC) — ใช้ผลที่ api/help.php จำไว้ ---------- */
    $inc = json_decode((string) @file_get_contents("$cacheDir/help_incidents.json"), true);
    if (is_array($inc) && $now - strtotime((string) ($inc['fetchedAt'] ?? '')) < 1800) {
        $map = ['accident' => 'accident', 'roadclosed' => 'closure', 'diversion' => 'closure', 'construction' => 'closure', 'fire' => 'fire', 'event' => 'meeting', 'carbreakdown' => 'accident'];
        foreach ($inc['items'] ?? [] as $it) {
            if (!isset($map[$it['kind'] ?? '']) || !is_numeric($it['lat'] ?? null)) continue;
            // "กิจกรรม/การชุมนุม" ของต้นทางรวมหลายอย่าง — แยกด้วยคำในข้อความ
            $cat = $map[$it['kind']];
            if ($it['kind'] === 'event') foreach (['protest', 'concert', 'festival'] as $c) if (preg_match(EV_RULES[$c], $it['title'] . ' ' . ($it['place'] ?? ''))) { $cat = $c; break; }
            $ended = !empty($it['until']) && strtotime($it['until']) < $now;
            // ชื่อเหตุของต้นทาง = "<ประเภท> <ถนน/จุด>" · ช่อง place เป็นคำบรรยายยาว — ใช้เป็นหมายเหตุ
            $where = trim(preg_replace('/^(' . preg_quote((string) ($it['kindTh'] ?? ''), '/') . '|ปิดเบี่ยงจราจร|เบี่ยงจราจร|ปิดถนน|อุบัติเหตุ|ไฟไหม้|รถเสีย|ก่อสร้าง)\s*/u', '', (string) $it['title']));
            $detail = mb_substr(trim(preg_replace('/\s+/u', ' ', (string) ($it['place'] ?? ''))), 0, 180);
            $events[] = ['cat' => $cat, 'title' => (string) $it['title'], 'place' => $where !== '' ? $where : mb_substr($detail, 0, 60), 'road' => '', 'province' => '',
                'lat' => (float) $it['lat'], 'lng' => (float) $it['lng'], 'precision' => 'point', 'phase' => $ended ? 'ended' : 'now', 'start' => $it['t'] ?? null, 'startHasTime' => true,
                't' => $it['t'] ?? date('c'), 'scale' => in_array($it['kind'], ['roadclosed'], true) ? 3 : ($it['kind'] === 'carbreakdown' || preg_match('/จักรยานยนต์|บริษัท กลางคุ้มครอง/u', $detail) ? 1 : 2), 'aiTraffic' => null, 'note' => $detail, 'ai' => false, 'official' => true, 'origin' => 'longdo',
                'sources' => [['title' => (string) $it['title'], 'url' => 'https://traffic.longdo.com/', 'source' => 'Longdo Traffic · iTIC', 't' => $it['t'] ?? date('c')]]];
        }
    }

    /* ---------- 3) ประกาศดับไฟ (กฟน.) — ใช้ผลที่ api/power.php จำไว้ ---------- */
    $out = json_decode((string) @file_get_contents("$cacheDir/power_outages.json"), true);
    if (is_array($out) && $now - strtotime((string) ($out['fetchedAt'] ?? '')) < 7200) {
        foreach ($out['items'] ?? [] as $it) {
            if (!is_numeric($it['lat'] ?? null) || ($it['phase'] ?? '') === 'ended') continue;
            $events[] = ['cat' => 'outage', 'title' => 'ดับไฟเพื่อปฏิบัติงาน: ' . $it['area'], 'place' => mb_substr((string) $it['area'], 0, 90), 'road' => '', 'province' => (string) ($it['province'] ?? ''),
                'lat' => (float) $it['lat'], 'lng' => (float) $it['lng'], 'precision' => (string) ($it['precision'] ?? 'point'), 'phase' => $it['phase'] === 'now' ? 'now' : 'upcoming',
                'start' => $it['start'] ?? null, 'startHasTime' => true, 't' => $it['start'] ?? date('c'), 'scale' => 1, 'aiTraffic' => null, 'note' => 'สัญญาณไฟจราจรในบริเวณอาจดับ', 'ai' => false, 'official' => true, 'origin' => 'mea',
                'sources' => [['title' => 'ประกาศดับไฟ การไฟฟ้านครหลวง', 'url' => 'https://www.mea.or.th/public-relations/power-outage-notifications/power-outage-maintainence-announcement', 'source' => 'การไฟฟ้านครหลวง', 't' => $it['start'] ?? date('c')]]];
        }
    }

    /* ---------- 4) เหตุที่ผู้ดูแลเพิ่มจากแดชบอร์ด (ข้อมูลจากหน่วยงาน) — แสดงจนถึงเวลาที่กำหนด ---------- */
    foreach (adminManualEvents() as $m) {
        if (strtotime((string) $m['until']) < $now) continue;
        $events[] = ['cat' => $m['cat'], 'title' => $m['title'], 'place' => $m['place'] !== '' ? $m['place'] : $m['title'], 'road' => '', 'province' => '', 'lat' => (float) $m['lat'], 'lng' => (float) $m['lng'],
            'precision' => 'point', 'phase' => 'now', 'start' => $m['at'], 'startHasTime' => true, 't' => $m['at'], 'scale' => (int) $m['scale'], 'aiTraffic' => null, 'note' => $m['note'] ?? '',
            'ai' => false, 'official' => true, 'origin' => 'admin', 'sources' => [['title' => $m['title'], 'url' => './dashboard', 'source' => 'ผู้ดูแลระบบ', 't' => $m['at']]]];
    }

    /* ---------- รวมรายการซ้ำ: ประเภทเดียวกัน ห่างกันไม่เกิน ~1.2 กม. (หรือจังหวัดเดียวกันเมื่อรู้แค่จังหวัด) ---------- */
    $merged = [];
    foreach ($events as $ev) {
        $hit = null;
        foreach ($merged as $i => $m) {
            if ($m['cat'] !== $ev['cat'] || $m['official'] !== $ev['official']) continue;
            $near = abs($m['lat'] - $ev['lat']) < 0.011 && abs($m['lng'] - $ev['lng']) < 0.011;
            if ($near && ($ev['precision'] !== 'province' || similar_text($m['title'], $ev['title']) > 0.6 * min(strlen($m['title']), strlen($ev['title'])))) { $hit = $i; break; }
        }
        if ($hit === null) { $merged[] = $ev; continue; }
        $m = &$merged[$hit];
        $m['sources'] = array_slice(array_merge($m['sources'], $ev['sources']), 0, 6);
        $m['scale'] = max($m['scale'], $ev['scale']);
        if ($ev['aiTraffic'] !== null) $m['aiTraffic'] = max((int) $m['aiTraffic'], $ev['aiTraffic']);
        if (strtotime($ev['t']) > strtotime($m['t'])) { $m['t'] = $ev['t']; $m['phase'] = $ev['phase'] !== 'unknown' ? $ev['phase'] : $m['phase']; }
        unset($m);
    }

    $items = []; $byCat = []; $byLevel = ['high' => 0, 'medium' => 0, 'low' => 0];
    foreach ($merged as $ev) {
        $item = evItem($ev);
        $items[] = $item;
        $byCat[$ev['cat']] = ($byCat[$ev['cat']] ?? 0) + 1;
        $byLevel[$item['level']]++;
    }
    // ความเร็วจริงของถนนที่จุดเกิดเหตุ (Longdo Traffic) — ใช้ปรับความน่าจะเป็นเฉพาะค่าที่วัดจริง (source = real-time) ไม่เกิน 12 จุดต่อรอบ
    // Longdo ใช้ไม่ได้ (key หมดอายุ/ถูกปฏิเสธ) = ไม่มีค่านี้ ความน่าจะเป็นคิดจากข่าวอย่างเดียวเหมือนเดิม
    usort($items, fn($a, $b) => [$b['prob'], $b['t']] <=> [$a['prob'], $a['t']]);
    $speedCalls = 0;
    foreach ($items as &$it) {
        if ($speedCalls >= 12 || $it['level'] === 'low' || !in_array($it['precision'], ['point', 'venue', 'place'], true) || !in_array($it['phase'], ['now', 'unknown'], true)) continue;
        $speedCalls++;
        $sp = longdoSpeed($it['lat'], $it['lng']);
        if (!$sp) continue;
        $it['speed'] = ['kmh' => round($sp['kmh']), 'road' => $sp['road'], 'live' => $sp['source'] === 'real-time'];
        if (!$it['speed']['live']) continue;
        $k = $sp['kmh'] <= 10 ? 1.25 : ($sp['kmh'] <= 20 ? 1.1 : ($sp['kmh'] >= 45 ? 0.75 : 1.0));
        if ($k === 1.0) continue;
        $old = $it['level'];
        $it['prob'] = (int) round(max(3, min(95, $it['prob'] * $k)));
        $it['level'] = $it['prob'] >= 60 ? 'high' : ($it['prob'] >= 35 ? 'medium' : 'low');
        $it['factors'][] = [($sp['kmh'] >= 45 ? 'รถยังวิ่งได้ ' : 'ความเร็วจริงตอนนี้ ') . round($sp['kmh']) . ' กม./ชม. ที่' . ($sp['road'] ?: 'ถนนใกล้จุด') . ' (Longdo Traffic)', '×' . $k];
        $byLevel[$old]--; $byLevel[$it['level']]++;
    }
    unset($it);

    // ตรวจข่าวไขว้จากหลายทาง (ข่าวเท่านั้น): สำนักข่าวต่างกัน · รายงานบนถนนของ Longdo/iTIC ใกล้กัน · ความเร็วจริงต่ำ
    // ≥ 2 ทาง = ยืนยันแล้ว · 1 ทาง = น่าจะจริง · ไม่มี = ยังไม่ยืนยัน (ข่าวเดียว อาจเป็นข่าวเก่าที่ถูกแชร์ซ้ำหรือคลาดเคลื่อน)
    $official = array_values(array_filter($items, fn($x) => $x['origin'] === 'longdo' && $x['phase'] !== 'ended'));
    foreach ($items as &$it) {
        if ($it['origin'] !== 'news') {
            $it['confirm'] = ['level' => $it['origin'] === 'admin' ? 'confirmed' : 'report', 'signals' => [$it['origin'] === 'mea' ? 'ประกาศของการไฟฟ้านครหลวง' : ($it['origin'] === 'admin' ? 'ผู้ดูแลระบบบันทึกจากข้อมูลของหน่วยงาน' : 'รายงานจากผู้ใช้ถนนและเจ้าหน้าที่ (Longdo Traffic · iTIC) มีพิกัดจริง')]];
            continue;
        }
        $sig = [];
        $outlets = count(array_unique(array_filter(array_map(fn($x) => mb_strtolower(trim((string) ($x['source'] ?? ''))), $it['sources']))));
        if ($outlets >= 2) $sig[] = "รายงานจาก $outlets แหล่งข่าวต่างกัน";
        if ($it['precision'] !== 'province' && $it['precision'] !== 'district') {
            // ตรงกัน = ห่างไม่เกิน 800 ม. และ (ประเภทเดียวกัน หรือชื่อถนนในหัวข้อตรงกัน) · ชื่อถนนต่างกันชัดเจน = คนละเหตุ
            $roadsOf = fn(string $t) => preg_match_all('/(?:ถนน|ถ\.)\s*([^\s,()]+)/u', $t, $m) ? array_map(fn($r) => mb_substr($r, 0, 12), $m[1]) : [];
            $mine = $roadsOf($it['title'] . ' ' . ($it['road'] ?? ''));
            foreach ($official as $o) {
                if (hypot(($o['lat'] - $it['lat']) * 110.6, ($o['lng'] - $it['lng']) * 108) > 0.8) continue;
                $theirs = $roadsOf($o['title']);
                $shared = $mine && $theirs && array_intersect($mine, $theirs);
                if ($mine && $theirs && !$shared) continue;
                if ($o['cat'] !== $it['cat'] && !$shared) continue;
                $sig[] = 'ตรงกับรายงานบนถนนใกล้กัน: ' . mb_substr($o['title'], 0, 60);
                break;
            }
        }
        if (!empty($it['speed']['live']) && $it['speed']['kmh'] <= 20) $sig[] = 'ความเร็วจริงบริเวณนั้น ' . $it['speed']['kmh'] . ' กม./ชม. (Longdo Traffic)';
        $it['confirm'] = ['level' => count($sig) >= 2 ? 'confirmed' : (count($sig) === 1 ? 'likely' : 'unverified'), 'signals' => $sig];
    }
    unset($it);
    usort($items, fn($a, $b) => [$b['prob'], $b['t']] <=> [$a['prob'], $a['t']]);
    $items = array_slice($items, 0, 220);

    // ถนนสายหลักรอบเหตุการณ์ 24 รายการแรก (ที่รู้ตำแหน่งละเอียดพอ) + ความน่าจะเป็นรายเส้น
    $wanted = [];
    foreach ($items as $i => $it) if ($it['radius'] && $it['phase'] !== 'ended' && count($wanted) < 24) $wanted[$i] = [$it['lat'], $it['lng'], (int) $it['radius']];
    foreach (evRoads($wanted, $cacheDir) as $i => $roads) $items[$i]['area']['roads'] = evRoadProbs($roads, $items[$i]['prob'], (int) $items[$i]['radius']);

    // เวลาที่เห็นเหตุการณ์ครั้งแรก (บอกว่าเป็นเหตุใหม่) — จำไว้ 3 วัน
    $stateFile = "$cacheDir/events_state.json";
    $state = array_filter(json_decode((string) @file_get_contents($stateFile), true) ?: [], fn($t) => $t > $now - 3 * 86400);
    $fresh = [];
    foreach ($items as &$it) {
        if (!isset($state[$it['id']])) { $state[$it['id']] = $now; if ($it['level'] !== 'low') $fresh[] = $it['id']; }
        $it['firstSeen'] = date('c', $state[$it['id']]);
    }
    unset($it);
    @file_put_contents($stateFile, json_encode($state), LOCK_EX);
    evArchiveSave($items, $cacheDir);   // บันทึกลงคลังเหตุการณ์เองทุกรอบ (ค้นย้อนหลังได้ 30 วัน)
    // ผู้ดูแลซ่อน = ไม่ขึ้นแผนที่ (ยังอยู่ในคลัง) · ยืนยัน = การตรวจไขว้เป็น "ยืนยันแล้ว"
    $items = adminModerateItems($items);
    $byCat = []; $byLevel = ['high' => 0, 'medium' => 0, 'low' => 0];
    foreach ($items as $it) { $byCat[$it['cat']] = ($byCat[$it['cat']] ?? 0) + 1; $byLevel[$it['level']]++; }
    $fresh = array_values(array_intersect($fresh, array_column($items, 'id')));
    $analysis = evAnalysis($items, $cacheDir);
    if ($analysis) unset($analysis['calls'], $analysis['sig']);
    return [
        'count' => count($items), 'byCat' => $byCat, 'byLevel' => $byLevel,
        'headlines' => count($heads), 'aiRead' => $aiCount, 'aiModel' => $model ?: null, 'aiReady' => aiReady(),
        'newIds' => $fresh, 'analysis' => $analysis,
        'cats' => array_map(fn($c) => $c['th'], EV_CATS),
        'items' => $items,
        'method' => 'ความน่าจะเป็น = ค่าตั้งต้นของประเภทเหตุการณ์ × ขนาด × ช่วงเวลา (กำลังเกิด/จะเกิด/จบแล้ว · ชั่วโมงเร่งด่วน/กลางคืน) × ความแม่นของตำแหน่ง × จำนวนแหล่งข่าว แล้วผสมกับค่าที่ AI ประเมินจากพาดหัว (ถ่วง 40%) และปรับด้วยความเร็วจริงของถนนที่จุดเกิดเหตุจาก Longdo Traffic ถ้ามี (≤ 10 กม./ชม. ×1.25 · ≤ 20 ×1.1 · ≥ 45 ×0.75) จำกัดไว้ที่ 3–95% · ถนนแต่ละเส้น = ค่าของเหตุการณ์ × ชั้นถนน × ระยะจากจุดเกิดเหตุ (ชิดจุดเกิดเหตุ 100% ลดเหลือ 40% ที่ขอบรัศมี)',
        'note' => 'พื้นที่และความน่าจะเป็นเป็นการคาดการณ์จากพาดหัวข่าวและรายงานบนถนน (ปรับด้วยความเร็วจริงของถนนเฉพาะจุดที่ Longdo มีข้อมูล) · confirm = ผลตรวจข่าวไขว้ (ยืนยันแล้ว ≥ 2 ทาง · น่าจะจริง 1 ทาง · ยังไม่ยืนยัน) ไม่ได้ตรวจว่าข่าวจริงหรือปลอม ตำแหน่งจากชื่อสถานที่ในข่าวคลาดเคลื่อนได้ · ข่าวที่ไม่ระบุสถานที่ไม่ถูกนำมาแสดง · ไม่ใช่ประกาศของหน่วยงานใด',
        'credit' => 'พาดหัวข่าว: สำนักข่าวต้นทางผ่าน Google News · เหตุบนถนน: Longdo Traffic / iTIC · ดับไฟ: การไฟฟ้านครหลวง · ตำแหน่ง: Longdo Map และ © OpenStreetMap (Nominatim) · รูปร่างสถานที่และเส้นถนน: © OpenStreetMap (Overpass) · ความเร็วจริง: Longdo Traffic · จำแนกและวิเคราะห์โดย AI (Gemini / OpenRouter)', 'creditUrl' => 'https://news.google.com/',
    ];
}, 'รวบรวมเหตุการณ์ไม่สำเร็จ');
