<?php
/**
 * เอกสาร API และแหล่งข้อมูลทั้งหมดของเว็บ (ชื่อจาก config/site.json) — รวบรวมโดย wasurat dev
 *
 *   /api-docs           หน้าเอกสาร (HTML)
 *   /api-docs.json      รายการเดียวกันแบบ JSON (หรือ api-docs.php?format=json)
 *
 * รายการปลายทางอยู่ในตัวแปร $groups ด้านล่าง — เพิ่มปลายทางใหม่ที่นี่ที่เดียว ทั้งหน้า HTML และ JSON จะตามกัน
 * เอกสารนี้ครอบคลุมปลายทางแบบอ่านอย่างเดียว (GET) · งานของผู้ดูแลระบบ (บันทึกค่าสอบเทียบ ตั้งค่า) ไม่อยู่ในเอกสารสาธารณะ
 */
@ini_set('display_errors', '0');

$COMPILER = 'wasurat dev';
require_once __DIR__ . '/includes/site.php';
$SITE = siteConfig()['name'];
$scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https' ? 'https' : 'http';
$host = preg_replace('/[^a-zA-Z0-9.\-:\[\]]/', '', (string) ($_SERVER['HTTP_HOST'] ?? 'localhost'));
$dir = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/')), '/');
$base = "$scheme://$host$dir/";
$updated = date('Y-m-d', max(array_map(fn($f) => (int) @filemtime(__DIR__ . '/' . $f), ['api-docs.php', 'api/floodlayers.php', 'api/popnix.php', 'api/gistda.php', 'api/waterwatch.php', 'api/ai.php'])));

/** [method, path, สรุป, [พารามิเตอร์ => คำอธิบาย], แคช, ต้นทาง, ตัวอย่าง (path ที่กดลองได้ หรือ '' ถ้าไม่มีลิงก์ลอง), หมายเหตุแทนลิงก์ลอง (ไม่บังคับ)] */
$groups = [
    [
        'id' => 'own', 'title' => 'สถานีวัดระดับน้ำของระบบ (เทศบาลเมืองปทุมธานี)',
        'intro' => 'สถานีที่ระบบนี้วัดเองจากกล้อง 4 จุด: pathumthani, rangsit, pathumbridge1, pathumbridge2',
        'items' => [
            ['GET', 'api/stations', 'รายชื่อสถานีทั้งหมด พร้อมค่าล่าสุดของแต่ละสถานี', [], 'ตามค่าล่าสุดของสถานี', 'ระบบวัดระดับน้ำเทศบาลเมืองปทุมธานี', 'api/stations'],
            ['GET', 'api/{station}/recent', 'ค่าระดับน้ำล่าสุดและชุดค่าย้อนหลังช่วงสั้นของสถานี', ['{station}' => 'รหัสสถานี เช่น pathumthani'], '~1 นาที', 'pathum-water.iaunn.com', 'api/pathumthani/recent'],
            ['GET', 'api/{station}/history', 'ระดับน้ำย้อนหลังตามช่วงเวลา (กรองค่าผิดปกติแล้ว)', ['from' => 'เวลาเริ่ม (Unix วินาที) ค่าเริ่มต้น 24 ชม.ก่อน', 'to' => 'เวลาสิ้นสุด (Unix วินาที) ค่าเริ่มต้นตอนนี้'], '5 นาทีต่อช่วง', 'pathum-water.iaunn.com', 'api/pathumthani/history'],
            ['GET', 'api/{station}/reading', 'ค่าที่วัดได้ใกล้เวลาที่ระบุที่สุด', ['at' => 'เวลา (Unix วินาที) ค่าเริ่มต้นตอนนี้', 'window' => 'ช่วงค้นหา ± วินาที (ค่าเริ่มต้น 600)'], '–', 'pathum-water.iaunn.com', '', 'ตอบ 404 {"error": …} เมื่อไม่มีภาพที่วัดได้ใกล้เวลาที่ระบุ'],
            ['GET', 'api/{station}/markers', 'เหตุการณ์/หมุดเวลาบนกราฟของสถานี', [], '–', 'pathum-water.iaunn.com', 'api/pathumthani/markers'],
            ['GET', 'api/{station}/calibration', 'จุดสอบเทียบระดับน้ำกับตำแหน่งบนภาพ (อ่านอย่างเดียว)', [], '–', 'ระบบนี้', 'api/pathumthani/calibration'],
            ['GET', 'status', 'สถานะรวมของระบบและระดับน้ำปัจจุบัน (เข้ากันได้กับ API ชุดเดิม)', ['station' => 'รหัสสถานี (ค่าเริ่มต้น pathumthani)'], '–', 'ระบบนี้', 'status'],
            ['GET', 'Runoff', 'ข้อมูลน้ำท่า/ระดับน้ำตามมาตรฐานข้อมูลน้ำแห่งชาติ (สสน. A002.1)', ['interval' => 'ช่วงเวลาของข้อมูล เช่น C-15', 'stationCode' => 'รหัสสถานี', 'startDatetime, endDatetime' => 'ช่วงเวลา', 'latest' => 'true = เฉพาะค่าล่าสุด', 'provinceCode, amphoeCode, tambonCode, basinCode, subBasinCode, agencyCode' => 'ตัวกรองตามมาตรฐาน', 'include_regional' => 'รวมสถานีภูมิภาค'], '–', 'ระบบนี้ (รูปแบบ ThaiWater)', 'Runoff?latest=true'],
            ['GET', 'api/config.php', 'ค่าตั้งค่าสาธารณะของระบบ (ชื่อระบบ กล้องเริ่มต้น เกณฑ์เตือน)', [], '–', 'ระบบนี้', 'api/config.php'],
            ['GET', 'api/weather.php', 'สภาพอากาศปัจจุบันและพยากรณ์ ณ พิกัด', ['lat, lng' => 'พิกัด (ค่าเริ่มต้นคือที่ตั้งสถานี)', 'refresh' => 'true = ข้ามแคช'], 'ตามค่าตั้งของระบบ', 'Open-Meteo', 'api/weather.php'],
            ['GET', 'api/kmitl.php', 'ระดับน้ำจากแดชบอร์ดของ สจล. (KMITL)', [], 'ไม่มี', 'services.opre.kmitl.ac.th', 'api/kmitl.php'],
        ],
    ],
    [
        'id' => 'cctv', 'title' => 'กล้อง CCTV',
        'intro' => 'ทะเบียนกล้องเป็น JSON · ปลายทางภาพ/วิดีโอตอบเป็น image/jpeg, multipart MJPEG หรือ HLS และรับเฉพาะกล้องที่อยู่ในทะเบียน',
        'items' => [
            ['GET', 'api/waterwatch.php?endpoint=dwr_cctv', 'ทะเบียนกล้องที่สถานีโทรมาตรของกรมทรัพยากรน้ำ พร้อมข้อมูลสถานี', ['refresh' => 'true = ข้ามแคช'], '3 นาที', 'กรมทรัพยากรน้ำ (telemetry.dwr.go.th)', 'api/waterwatch.php?endpoint=dwr_cctv'],
            ['GET', 'api/waterwatch.php?endpoint=highway_cctv', 'ทะเบียนกล้องจราจร (กรมทางหลวง, iTIC) รวมรายการเสริมใน config/extra-cctv.json', ['org' => 'กรองตามหน่วยงาน', 'route' => 'กรองตามหมายเลขทางหลวง'], '3 นาที', 'Longdo Traffic / กรมทางหลวง / iTIC', 'api/waterwatch.php?endpoint=highway_cctv'],
            ['GET', 'api/metropolitan-cctv.php', 'ทะเบียนกล้องพร้อมพิกัดจาก 16 แหล่ง: กทม. (Flood Bangkok) · กล้องจราจร กทม. (bmatraffic) · ปากเกร็ด · รังสิต · คลังข้อมูลน้ำแห่งชาติ (thaiwater) · ปภ. เฝ้าระวังลุ่มน้ำ (ddpm) · หาดใหญ่ (hatyai) · เขื่อน กฟผ. (egat) · เรดาร์ชายฝั่ง GISTDA (gistda) · นครศรีธรรมราช (nst) · อุดรธานี (udon) · เกาะสมุย (samui) · กรมทางหลวง (dohsite) · Zoodio · YouTube · ศูนย์รวมกล้อง (portal) — แต่ละกล้องมี snapshotUrl / snapshotDirect / hlsUrl / embedUrl เท่าที่ต้นทางให้ ไม่มีเลย = เปิดที่ sourceUrl · ทะเบียนเก่ากว่า 6 ชม. ดึงใหม่เอง · sources = ระบบกล้องภายนอกที่เปิดดูที่เว็บต้นทาง', ['provider' => 'ชื่อแหล่งเดียว (เช่น nst, udon, dohsite)', 'refresh' => 'true = ดึงทะเบียนของ provider นั้นใหม่', 'enrich' => 'dohsite = เติมชื่อจุดและที่อยู่สตรีมของกล้องกรมทางหลวงอีก 8 จุด'], 'ตามผู้ให้บริการ', 'กทม. · ทน.ปากเกร็ด · ทน.รังสิต', 'api/metropolitan-cctv.php?provider=rangsit'],
            ['GET', 'api/metropolitan-media.php', 'ภาพนิ่ง (หรือวิดีโอ) ของกล้องในทะเบียนข้างต้น — หัวตอบ X-Snapshot-Time-Kind, X-Snapshot-Stale บอกชนิดเวลาและความสดของภาพ', ['id' => 'รหัสกล้องจากทะเบียน เช่น rangsit-151, ddpm-PTN07-01, bmatraffic-603', 'mode' => 'video = สตรีม (บางผู้ให้บริการ)', 'refresh' => 'true = ไม่ใช้ภาพที่จำไว้'], 'ภาพนิ่ง ~1 นาที', 'ผู้ให้บริการของกล้อง', ''],
            ['GET', 'api/cctv-proxy.php?action=snapshot', 'ภาพนิ่งล่าสุดของกล้องกรมทรัพยากรน้ำ — หัวตอบ X-Snapshot-At คือเวลาที่กล้องถ่าย', ['code' => 'รหัสสถานี เช่น TA100219', 'refresh' => 'true = ข้ามแคช'], '60 วินาที', 'กรมทรัพยากรน้ำ', ''],
            ['GET', 'api/cctv-proxy.php?action=stream', 'วิดีโอ MJPEG ของกล้องกรมทรัพยากรน้ำ', ['code' => 'รหัสสถานี'], 'ไม่แคช', 'กรมทรัพยากรน้ำ', ''],
            ['GET', 'api/cctv-proxy.php?action=list', 'ทะเบียนกล้องกรมทรัพยากรน้ำแบบย่อ', [], '3 นาที', 'กรมทรัพยากรน้ำ', 'api/cctv-proxy.php?action=list'],
            ['GET', 'api/cctv-proxy.php?action=highway_snap', 'ภาพนิ่งของกล้องจราจรในทะเบียน highway_cctv (highway_stream = วิดีโอ)', ['id' => 'รหัสกล้องจากทะเบียน'], 'ไม่แคช', 'กรมทางหลวง / iTIC', ''],
            ['GET', 'api/hls-proxy.php', 'ตัวกลาง HLS (.m3u8/.ts) สำหรับกล้องของระบบ แก้ Mixed-Content และ CORS — รับเฉพาะโฮสต์ที่อนุญาต', ['url' => 'URL ของ playlist หรือ segment'], 'ไม่แคช', 'กล้องของระบบ', ''],
        ],
    ],
    [
        'id' => 'water', 'title' => 'ระดับน้ำ เขื่อน และฝน (ทั่วประเทศ)',
        'intro' => 'ปลายทางเดียว api/waterwatch.php เลือกชุดข้อมูลด้วย endpoint= · ทุกชุดรับ refresh=true เพื่อข้ามแคช',
        'items' => [
            ['GET', 'api/waterwatch.php?endpoint=summary', 'สรุปสถานการณ์น้ำ: เขื่อนหลัก อัตราการไหลเจ้าพระยา สถานีที่ต้องเฝ้าระวัง', [], '3 นาที', 'Thailand Water Watch (รวม กฟผ. กรมชลประทาน สสน. กทม.)', 'api/waterwatch.php?endpoint=summary'],
            ['GET', 'api/waterwatch.php?endpoint=stations', 'ค้นสถานีโทรมาตรทุกเครือข่าย', ['q' => 'คำค้นชื่อสถานี', 'province, district' => 'กรองตามพื้นที่', 'status' => 'กรองตามสถานะ', 'limit' => 'จำนวนสูงสุด'], '3 นาที', 'Thailand Water Watch', 'api/waterwatch.php?endpoint=stations&province=ปทุมธานี&limit=20'],
            ['GET', 'api/waterwatch.php?endpoint=bangkok', 'สถานีระดับน้ำคลองในกรุงเทพฯ (nonthaburi, regional = นนทบุรี และภูมิภาค)', [], '3 นาที', 'สำนักการระบายน้ำ กทม. ผ่าน Thailand Water Watch', 'api/waterwatch.php?endpoint=bangkok'],
            ['GET', 'api/waterwatch.php?endpoint=dams', 'เขื่อนหลัก 4 แห่ง (ภูมิพล สิริกิติ์ แควน้อยฯ ป่าสักฯ)', [], '3 นาที', 'กฟผ. / กรมชลประทาน', 'api/waterwatch.php?endpoint=dams'],
            ['GET', 'api/waterwatch.php?endpoint=flow', 'อัตราการไหลแม่น้ำเจ้าพระยา (C.2 นครสวรรค์, C.13 ท้ายเขื่อนเจ้าพระยา)', [], '3 นาที', 'กรมชลประทาน', 'api/waterwatch.php?endpoint=flow'],
            ['GET', 'api/waterwatch.php?endpoint=rain', 'ฝนสะสม 24 ชม. รายสถานี', [], '3 นาที', 'สสน.', 'api/waterwatch.php?endpoint=rain'],
            ['GET', 'api/waterwatch.php?endpoint=dwr_stations', 'สถานีโทรมาตรกรมทรัพยากรน้ำ: ระดับน้ำ % ความจุลำน้ำ ฝน อัตราการไหล', ['basin' => 'กรองตามลุ่มน้ำ', 'cctv' => '1 = เฉพาะสถานีที่มีกล้อง', 'limit' => 'จำนวนสูงสุด'], '3 นาที', 'กรมทรัพยากรน้ำ', 'api/waterwatch.php?endpoint=dwr_stations&limit=20'],
            ['GET', 'api/waterwatch.php?endpoint=dwr_top30', '30 สถานีที่ระดับน้ำสูงสุดเทียบความจุลำน้ำ', [], '3 นาที', 'กรมทรัพยากรน้ำ', 'api/waterwatch.php?endpoint=dwr_top30'],
            ['GET', 'api/waterwatch.php?endpoint=dwr_summary', 'จำนวนสถานีตามสถานะ (ล้นตลิ่ง/น้ำมาก/ปกติ/น้ำน้อย)', [], '3 นาที', 'กรมทรัพยากรน้ำ', 'api/waterwatch.php?endpoint=dwr_summary'],
            ['GET', 'api/waterwatch.php?endpoint=rid_dams', 'เขื่อนขนาดใหญ่ของกรมชลประทาน (rid_reservoirs = อ่างขนาดกลาง)', [], '3 นาที', 'กรมชลประทาน', 'api/waterwatch.php?endpoint=rid_dams'],
            ['GET', 'api/waterwatch.php?endpoint=rainviewer', 'รายการเฟรมเรดาร์ฝนย้อนหลัง ~2 ชม. พร้อม URL ของ tile', [], '3 นาที', 'RainViewer', 'api/waterwatch.php?endpoint=rainviewer'],
            ['GET', 'api/waterwatch.php?endpoint=gistda_flood', 'สรุปพื้นที่น้ำท่วมจากดาวเทียมรอบ 3 วัน (สำหรับแดชบอร์ด)', [], '30 นาที', 'GISTDA', 'api/waterwatch.php?endpoint=gistda_flood'],
            ['GET', 'api/floodlayers.php?src=thaiwater', 'ระดับน้ำ + อัตราการไหลของสถานีโทรมาตรทั่วประเทศ (~800 สถานี) พร้อมสถานะ 1–5 ตามเกณฑ์ สสน.', [], '5 นาที', 'คลังข้อมูลน้ำแห่งชาติ ThaiWater (สสน.)', 'api/floodlayers.php?src=thaiwater'],
        ],
    ],
    [
        'id' => 'realtime', 'title' => 'กรุงเทพฯ แบบเรียลไทม์ (คลอง ถนน ฝน แม่น้ำ)',
        'intro' => 'ข้อมูลเปิดของ POPNIX Flood ดึงผ่านแคชของเซิร์ฟเวอร์นี้ตามเงื่อนไขของต้นทาง · เวลาในผลลัพธ์เป็นเวลาไทย "YYYY-MM-DD HH:MM:SS" · null = ไม่มีค่า (ไม่ใช่ 0) · stale: true = ต้นทางดึงไม่ได้ในรอบล่าสุด',
        'items' => [
            ['GET', 'api/popnix.php?src=canals', 'ระดับน้ำคลอง ~200 จุดวัด: ค่า เกณฑ์เฝ้าระวัง/วิกฤต ตลิ่ง แนวโน้มเทียบ 1 ชม.ก่อน กราฟ 6 ชม. และน้ำขึ้นลงวันนี้', [], '60 วินาที', 'สำนักการระบายน้ำ กทม. ผ่าน POPNIX Flood', 'api/popnix.php?src=canals'],
            ['GET', 'api/popnix.php?src=history', 'ระดับน้ำย้อนหลังของจุดวัดคลองหนึ่งจุด', ['id' => 'รหัสจุดวัด (stations[].id จาก canals)', 'h' => '24 (ค่าเริ่มต้น), 72 หรือ 168 ชั่วโมง'], '5 นาที', 'POPNIX Flood', 'api/popnix.php?src=history&id=125&h=24'],
            ['GET', 'api/klong.php?src=stations', 'แผนผังคลองของ กทม. (ต้นทางทางการ): จุดวัด ~200 จุด ระดับน้ำด้านใน/ด้านนอก เกณฑ์ ตลิ่ง จำนวนเครื่องสูบและประตูน้ำ · flows = อัตราการไหลในคลอง · pumps = สถานะเครื่องสูบ · tide = น้ำขึ้นลงวันนี้ — ใช้เติมชั้นคลองและเป็นทางสำรองเมื่อ POPNIX ดึงไม่ได้', [], '2 นาที', 'สำนักการระบายน้ำ กทม. (weather.bangkok.go.th/KlongMap)', 'api/klong.php?src=stations'],
            ['GET', 'api/popnix.php?src=roads', 'ความลึกน้ำบนถนนและอุโมงค์ ~247 จุดวัด (ซม.) พร้อมเวลาที่เริ่มท่วม', [], '60 วินาที', 'สำนักการระบายน้ำ กทม. ผ่าน POPNIX Flood', 'api/popnix.php?src=roads'],
            ['GET', 'api/popnix.php?src=rain', 'ฝนสะสม 1/3/24 ชม. ~168 สถานีรอบกรุงเทพฯ (กทม. 122 สถานี สสน. กรมอุตุฯ กรมทรัพยากรน้ำ) — ทั่วประเทศใช้ api/rain.php?src=stations', [], '2 นาที', 'กทม. · สสน. ผ่าน POPNIX Flood', 'api/popnix.php?src=rain'],
            ['GET', 'api/popnix.php?src=river', 'แม่น้ำเจ้าพระยาจากนครสวรรค์ถึงกรุงเทพฯ เทียบตลิ่ง อัตราการไหลที่สะพานพระราม 8 และการระบายท้ายเขื่อนเจ้าพระยา', [], '2 นาที', 'สสน. · กทม. ผ่าน POPNIX Flood', 'api/popnix.php?src=river'],
            ['GET', 'api/popnix.php?src=reports', 'รายงานน้ำท่วมจากผู้ใช้ รวมเป็นช่องพื้นที่ (ยังไม่ได้ตรวจสอบ)', [], '60 วินาที', 'ผู้ใช้ POPNIX Flood', 'api/popnix.php?src=reports'],
            ['GET', 'api/floodlayers.php?src=bma_sensors', 'เซนเซอร์น้ำท่วมถนน/อุโมงค์ กทม.: สถานะ ระดับน้ำ (ซม.) สูงสุดรอบนี้ เวลาเริ่มท่วม — ต้นทางของ กทม. ล่มจะใช้ชุดเดียวกันจาก POPNIX Flood (via: "popnix")', [], '60 วินาที', 'สำนักการระบายน้ำ กทม. (floodbangkok.bangkok.go.th)', 'api/floodlayers.php?src=bma_sensors'],
        ],
    ],
    [
        'id' => 'hazards', 'title' => 'ภัยพิบัติ: แผ่นดินไหว สภาพอากาศ ระดับน้ำ ปภ. คุณภาพอากาศ น้ำในเขื่อน',
        'intro' => 'ครอบคลุมประเทศไทยและประเทศรอบข้าง · ทุกผลลัพธ์มี fetchedAt, note และ credit · ไม่ใช่ประกาศเตือนภัยทางการ — แผ่นดินไหวและสึนามิให้ยึดประกาศของกรมอุตุนิยมวิทยาและศูนย์เตือนภัยพิบัติแห่งชาติ',
        'items' => [
            ['GET', 'api/hazards.php?src=quakes', 'แผ่นดินไหว 7 วันล่าสุด: ขนาด ความลึก พิกัด เวลา ชื่อสถานที่ ระยะจากกรุงเทพฯ ธงสึนามิ · region = th (ในไทย) / near (ประเทศรอบข้าง) / world · เหตุเดียวกันจากสองหน่วยงานรวมเป็นรายการเดียว', [], '3 นาที', 'กองเฝ้าระวังแผ่นดินไหว กรมอุตุนิยมวิทยา · USGS', 'api/hazards.php?src=quakes'],
            ['GET', 'api/hazards.php?src=temps', 'สภาพอากาศของ 77 จังหวัดและ 18 เมืองในประเทศรอบข้าง: อุณหภูมิ อุณหภูมิที่รู้สึก ลม ลมกระโชก เมฆ (cloud %) ฝนชั่วโมงล่าสุดและฝนรวมวันนี้/พรุ่งนี้ (rain, rainToday, rainTomorrow มม.) ความกดอากาศ (pressure hPa) ความชื้น และต่ำสุด/สูงสุดวันนี้–พรุ่งนี้ · cooling: true = พรุ่งนี้อุณหภูมิต่ำสุดลดลง 3 °C ขึ้นไป (ลมหนาว) · ค่าจากแบบจำลอง ไม่ใช่สถานี', [], '30 นาที', 'Open-Meteo (CC BY 4.0)', 'api/hazards.php?src=temps'],
            ['GET', 'api/hazards.php?src=dams', 'น้ำในเขื่อนขนาดใหญ่ ~50 แห่ง และอ่างขนาดกลาง ~450 แห่ง: % ของความจุ ปริมาณน้ำ น้ำไหลเข้า ระบาย · status = over / high / ok / low', [], '1 ชั่วโมง', 'กรมชลประทาน · กฟผ. ผ่าน ThaiWater', 'api/hazards.php?src=dams'],
            ['GET', 'api/ddpm.php?src=levels', 'ระดับเตือนของสถานีกล้องวัดระดับน้ำของ ปภ. ~180 สถานีทั่วประเทศ: พิกัด จังหวัด ลุ่มน้ำ สถานะออนไลน์ และ level 0–5 (0 ไม่มีค่า · 1 ติดตาม · 2 เฝ้าระวัง · 3 เตรียมพร้อม · 4 ให้อพยพ · 5 ต้องอพยพ) ที่ ปภ. ประเมินจากเกณฑ์ของสถานี', [], '5 นาที', 'กรมป้องกันและบรรเทาสาธารณภัย (ปภ.)', 'api/ddpm.php?src=levels'],
            ['GET', 'api/ddpm.php?src=station', 'สถานี ปภ. สถานีเดียว: ระดับน้ำล่าสุด (ม. เทียบเสาวัด + ส่วนต่างเป็น ม.รทก.) ระดับตลิ่ง เกณฑ์เตือน 4 ขั้น (thresholds) กล้องของสถานี และระดับน้ำเฉลี่ยรายชั่วโมง 24 ชม. (graph)', ['code' => 'รหัสสถานี เช่น PTN07'], '5 นาที', 'กรมป้องกันและบรรเทาสาธารณภัย (ปภ.)', 'api/ddpm.php?src=station&code=PTN07'],
            ['GET', 'api/air.php?src=stations', 'คุณภาพอากาศ: AQI (ดัชนีของกรมควบคุมมลพิษ) PM2.5 PM10 O3 CO NO2 SO2 ของสถานี ~170 แห่งทั่วประเทศ (ค่าที่วัดได้ รายชั่วโมง) + 18 เมืองในประเทศรอบข้างจากแบบจำลอง (model: true) · cls 1 ดีมาก – 5 มีผลกระทบต่อสุขภาพ · worst / overLimit / avgPm25 = สรุป', [], '15 นาที', 'Air4Thai กรมควบคุมมลพิษ · กทม. · CAMS ผ่าน Open-Meteo', 'api/air.php?src=stations'],
        ],
    ],
    [
        'id' => 'events', 'title' => 'เหตุการณ์ ผลกระทบการจราจร และไฟฟ้า',
        'intro' => 'เหตุการณ์ที่อาจทำให้รถติด คัดจากพาดหัวข่าวด้วย AI รวมกับเหตุบนถนนที่มีผู้รายงาน · รัศมีและความน่าจะเป็นเป็นค่าคาดการณ์ (ดู method และ factors ในผลลัพธ์) ไม่ใช่ข้อมูลจราจรจริง · ไม่ใช่ประกาศของหน่วยงานใด',
        'items' => [
            ['GET', 'api/events.php?src=events', 'เหตุการณ์ 36 ชม. ล่าสุดและที่กำลังจะเกิด (speed = ความเร็วจริงของถนนที่จุดเกิดเหตุจาก Longdo Traffic ถ้ามี · geoVia = longdo เมื่อปักหมุดจากสถานที่ใน Longdo · confirm = ผลตรวจข่าวไขว้ level: confirmed ≥ 2 ทาง / likely 1 ทาง / unverified / report = รายงานจากต้นทาง พร้อม signals): ประเภท (cat: closure protest accident fire festival concert transport meeting outage other) ตำแหน่งและความแม่น (precision) ช่วงเวลา (phase) รัศมีพื้นที่ผลกระทบ (radius เมตร) ความน่าจะเป็นรถติด (prob % · level high/medium/low) ปัจจัยที่ใช้คำนวณ (factors) และแหล่งข่าว (sources) · area.outline = รูปร่างของสถานที่ · area.roads = ถนนสายหลักในรัศมีพร้อมความน่าจะเป็นรายเส้น (line = [lat, lng]) · analysis = บทวิเคราะห์โดย AI เขียนใหม่เมื่อชุดเหตุการณ์เปลี่ยน · firstSeen / newIds = เหตุใหม่ · ai: true = AI จำแนกจากพาดหัว', [], '5 นาที', 'สำนักข่าวผ่าน Google News · Longdo Traffic / iTIC · กฟน. · OpenStreetMap (Nominatim, Overpass) · Gemini / OpenRouter', 'api/events.php?src=events'],
            ['GET', 'api/events.php?src=search', 'ค้นหาเหตุการณ์: ค้นในคลังเหตุการณ์ที่ระบบบันทึกเองก่อน · เจอน้อยกว่า 3 รายการ = ค้นข่าว 7 วันตามคำค้นจาก Google News ให้ AI จำแนก หาพิกัด แล้วบันทึกลงคลังเอง (searched · headlines · added) · คำที่ไม่ใช่ประเภทเหตุ = ชื่อพื้นที่ → focus (พิกัด) และรวมเหตุในรัศมี 4–6 กม. (nearKm) · items[] รูปแบบเดียวกับ src=events + score · stale (ไม่อยู่ในรอบล่าสุดเกิน 3 ชม.) · partial (ตรงบางคำ)', ['q' => 'คำค้น 2–80 ตัวอักษร เช่น อุบัติเหตุ บางนา', 'fresh' => '1 = ค้นข่าวใหม่แม้ในคลังมีพอ'], 'ไม่แคช · ค้นข่าวใหม่ไม่เกิน 6 ครั้ง/10 นาทีต่อผู้ใช้ และ 60 ครั้ง/ชม. ทั้งระบบ', 'คลังเหตุการณ์ของระบบ · Google News · AI (Gemini / OpenRouter) · Longdo Map / OpenStreetMap', ''],
            ['GET', 'api/events.php?src=archive', 'คลังเหตุการณ์ที่ระบบบันทึกเองทุกรอบรวบรวม (5 นาที) และทุกครั้งที่ค้นเจอเหตุใหม่ เก็บ 30 วัน ไม่เกิน 5,000 รายการ: firstSeen · lastSeen · สถานะ/ความน่าจะเป็นล่าสุดที่ระบบเห็น · queries (คำค้นที่ทำให้เจอ) · เรียงจากที่เห็นล่าสุด (ไม่เกิน 600 รายการต่อคำขอ)', ['days' => '1–30 วัน (ตั้งต้น 7)'], '1 นาที', 'api/events.php (บันทึกเอง)', ''],
            ['GET', 'api/cascade.php', 'คาดการณ์รถติดลามจากจุดเกิดเหตุใน 15 / 30 / 60 นาทีตามโครงข่ายถนนสายหลักจริง (ย้อนทิศเดินรถ · ถนนทางเดียวลามทางเดียว): segments = [ช่วงนาที, ระยะจากจุดเกิดเหตุ กม., lat, lng, lat, lng] · stages[] = ถนนที่ติดเพิ่มในแต่ละช่วง (roadKm · roads · reachKm ไกลสุด) · speedKmh = ความเร็วการลามของแถวรถ และ factors ที่มาของค่า · แบบจำลองอย่างง่ายที่ยังไม่ได้สอบเทียบ — ดูทิศทางและลำดับถนน ไม่ใช่เวลาที่แม่นยำ', ['id' => 'รหัสเหตุการณ์จาก api/events.php'], '5 นาที (ถนนรอบจุดจำ 1 วัน)', 'OpenStreetMap (Overpass) · Longdo Traffic (ความเร็วจริงที่จุดเกิดเหตุ)', ''],
            ['GET', 'api/flights.php?src=live', 'เครื่องบินที่กำลังบินเหนือไทยและประเทศรอบข้าง (สัญญาณ ADS-B): hex ชื่อเรียกขาน ทะเบียน แบบเครื่อง พิกัด ความสูง (ฟุต) ความเร็ว (กม./ชม.) ทิศ อัตราไต่/ลด squawk · emergency: true = แจ้งเหตุฉุกเฉิน (7500/7600/7700) · ไม่มีต้นทาง/ปลายทาง · ห้ามใช้เพื่อการเดินอากาศ', [], '20 วินาที', 'adsb.lol (ODbL) · สำรอง adsb.fi · OpenSky Network', 'api/flights.php?src=live'],
            ['GET', 'api/flights.php?src=detail', 'เที่ยวบินเดียว: สนามบินต้นทาง–ปลายทางและสายการบิน (จากชื่อเรียกขาน) เส้นทางที่บินมาจริงของเที่ยวนี้ (track = [lat, lng, ฟุต]) ระยะที่บินมา/ที่เหลือ/ทั้งหมด (กม.) ความคืบหน้า (%) และข้อมูล/ภาพของเครื่องลำนั้นถ้ามี · routeUncertain = ตำแหน่งอยู่ห่างแนวเส้นทางมาก', ['hex' => 'รหัส ICAO 6 หลักของเครื่อง', 'callsign' => 'ชื่อเรียกขาน เช่น THA352 (ไม่ใส่ = ไม่มีต้นทาง–ปลายทาง)'], '60 วินาที', 'adsbdb.com · adsb.lol (ODbL) · OpenSky Network', ''],
            ['GET', 'api/power.php?src=generation', 'กำลังผลิตไฟฟ้าของระบบ กฟผ. ขณะนี้ (mw) เทียบแผน (plan, vsPlan %) ค่าสูงสุดของวัน ของปี และตลอดกาล + เส้นกราฟของวันทุก 15 นาที (series = [นาทีของวัน, MW])', [], '2 นาที', 'EGAT System Generation (กฟผ.)', 'api/power.php?src=generation'],
            ['GET', 'api/power.php?src=outages', 'ประกาศดับไฟเพื่อปฏิบัติงานของการไฟฟ้านครหลวง: พื้นที่ เวลาเริ่ม–สิ้นสุด phase (now / upcoming / ended) และพิกัดโดยประมาณจากชื่อซอย/ถนน (null = ยังหาไม่ได้)', [], '15 นาที', 'การไฟฟ้านครหลวง (กฟน.) · OpenStreetMap Nominatim', 'api/power.php?src=outages'],
        ],
    ],
    [
        'id' => 'region', 'title' => 'ภูมิภาคลุ่มน้ำโขง (กัมพูชา ลาว เมียนมา ไทย เวียดนาม)',
        'intro' => 'ข้อมูลข้ามพรมแดนที่ดึงเองตามรอบของต้นทาง · ชั้นที่ต้นทางช้าตอบผลเดิมก่อนแล้วดึงใหม่ทีหลัง (ดู fetchedAt) · pending > 0 = กำลังทยอยดึงย้อนหลัง · ดัชนีแสงไฟและการจัดชั้นทั้งหมดเป็นค่าเริ่มต้นที่ยังไม่ได้สอบเทียบ ไม่ใช่ประกาศของหน่วยงานใด',
        'items' => [
            ['GET', 'api/region.php?src=mekong', 'ระดับน้ำแม่น้ำโขงสายหลัก 24 สถานี เรียงจากต้นน้ำ (order): level (ม. เทียบเสาวัดของสถานี · สถานีในจีนเป็น ม.รทก.) alarm / flood (ระดับเตือน / ระดับท่วมของสถานี) toAlarm hazard (0 = ระดับเตือน · 1 = ระดับท่วม) status (flood / alarm / near / normal / none) avg และ vsAvg (ค่าเฉลี่ยระยะยาวของวันนี้) change (เทียบวันก่อน) obs (7 วัน) forecast (พยากรณ์ 5 วัน) peak', [], '3 ชม. (ต้นทางวัดวันละครั้ง 07:00 น.)', 'Mekong River Commission — Regional Flood and Drought Management Centre', 'api/region.php?src=mekong'],
            ['GET', 'api/region.php?src=trade', 'border.months = การค้าชายแดนไทยรายเดือนแยกประเทศ (MY LA MM KH ALL · ล้านบาท: total export import) + yoy (% เทียบเดือนเดียวกันปีก่อน) · bilateral.months = การค้าทั้งหมดของไทยกับ KH LA MM VN MY CN (ล้านดอลลาร์ · ส่งออก FOB นำเข้า CIF)', [], '6 ชม. (ต้นทางรายเดือน)', 'กรมการค้าต่างประเทศ ผ่าน data.go.th · UN Comtrade', 'api/region.php?src=trade'],
            ['GET', 'api/region.php?src=checkpoints', 'มูลค่าการค้ารายด่านและรายจังหวัดชายแดน จากชุดข้อมูลเปิดของจังหวัด (ล้านบาท): places[] = name province neighbor (ประเทศคู่ค้า) scope (checkpoint = รายด่าน · province = ยอดทั้งจังหวัด) kind (border / transit = การค้าผ่านแดนเท่านั้น) lat lng approx coord (ที่มาของพิกัด · null = ไม่ปักหมุด) freq (month / year) fiscal · latest (ช่วงล่าสุด: total export import · partial = ยังไม่ครบปี) yoy (%) · size / sizeYear = มูลค่าของปีเต็มล่าสุด · annual[] (n = จำนวนเดือนที่มี) · monthly[] 24 เดือนล่าสุด · dropped = แถวที่ส่งออก + นำเข้าไม่เท่ากับยอดรวม · source = หน่วยงานและลิงก์ชุดข้อมูล · แต่ละจังหวัดจัดตารางต่างกันและปรับปรุงไม่พร้อมกัน เทียบข้ามจังหวัดได้เพียงคร่าว ๆ', [], '6 ชม. (ตรวจแหล่งละครั้งทุก 7 วัน)', 'สำนักงานพาณิชย์จังหวัด · ด่านศุลกากร ผ่าน gdcatalog.go.th / data.go.th · พิกัด: จังหวัดและ OpenStreetMap', 'api/region.php?src=checkpoints'],
            ['GET', 'api/region.php?src=corridors', 'โปรไฟล์ระเบียงเศรษฐกิจ 7 แนว (ทางหลวงเอเชีย) เชื่อมข้ามชั้นข้อมูลตามแนวเส้นทาง: light (ช่องกริด 0.25° ที่เส้นทางผ่านและมีชุมชน: cells · litShare % ที่เห็นแหล่งแสง · meanRad · chg % เทียบค่าฐาน · byCountry แยกประเทศ) · trade (ด่านที่มีข้อมูลการค้าในระยะ 15 กม.: total = ผลรวมมูลค่าปีเต็มล่าสุดของแต่ละด่าน เป็นขั้นต่ำ ไม่ใช่ยอดรวมของระเบียง) · bordersNoData (ด่านบนแนวที่ไม่มีข้อมูลการค้า) · plants (โรงไฟฟ้าในระยะ 25 กม.) · gauges (สถานีแม่น้ำโขงในระยะ 30 กม.) · ไม่รวมเป็นคะแนนเดียวเพราะข้อมูลการค้าไม่ครบทุกด่านและไม่มีข้อมูลรถบรรทุก', [], '1 ชม. (ประกอบจากชั้นอื่น ไม่เรียกต้นทาง)', 'OpenStreetMap · NASA Black Marble · ชุดข้อมูลของจังหวัด · MRC', 'api/region.php?src=corridors'],
            ['GET', 'api/region.php?src=infra', 'จุดโครงสร้างพื้นฐานในห้าประเทศ: k = plant (โรงไฟฟ้า: src เชื้อเพลิง · mw กำลังผลิตติดตั้งถ้าระบุ · op ผู้ดำเนินการ) dam (เขื่อนที่มีชื่อ) water (โรงผลิตน้ำประปา) border (ด่านพรมแดน) · c = รหัสประเทศ · id = รหัสใน OpenStreetMap · mwBySource = MW รวมต่อประเทศต่อเชื้อเพลิง (เฉพาะโรงที่ระบุ)', [], '30 วัน', 'OpenStreetMap (ODbL) ผ่าน Overpass API', 'api/region.php?src=infra'],
            ['GET', 'api/region.php?src=lines', 'สายส่งไฟฟ้าแรงสูงแยกประเทศ: countries.<รหัส>.lines = [[ชั้นแรงดัน, lat, lng, lat, lng, ...], ...] · ชั้น 5 = ≥ 400 kV · 2 = 200–399 kV · 1 = 100–199 kV · at = เวลาที่ดึงของประเทศนั้น', [], 'ทีละประเทศทุก 6 วัน (ครบรอบ 30 วัน)', 'OpenStreetMap (ODbL) ผ่าน Overpass API', ''],
            ['GET', 'api/region.php?src=night', 'แสงไฟกลางคืนต่อช่องกริด 0.25°: byCountry (sum = แสงรวมคืนล่าสุด · base = ค่าฐาน · chg % · จำนวนช่อง lit / dark / darkNear / darkFar / drop / unstable) · items = ช่องที่เข้าเกณฑ์ (cls · rad · base · chg % · local = ส่วนต่างจากช่องรอบข้าง · cv · v/t = จำนวนหมู่บ้าน/เมืองใน OSM · grid = บิต 1: มีสาย 100–199 kV · บิต 2: ≥ 200 kV ในระยะ ~40 กม.) · rules = เกณฑ์ที่ใช้ · tiles = แม่แบบ URL ของภาพวันล่าสุด', [], '6 ชม. (ต้นทางรายวัน ช้ากว่าปัจจุบัน 1–2 วัน)', 'NASA Black Marble (VIIRS NOAA-20) ผ่าน NASA GIBS · OpenStreetMap', 'api/region.php?src=night'],
            ['GET', 'api/region.php?src=fires', 'จุดความร้อน (ไฟป่า/เผาในที่โล่ง) 24 ชม. ล่าสุดจาก VIIRS 375 ม. 3 ดาวเทียม (NOAA-20 · NOAA-21 · Suomi NPP) ในกรอบภูมิภาค: items[] = [lat, lng, frp MW, confidence l/n/h, เวลาที่ดาวเทียมผ่าน (ไทย), ดาวเทียม, ประเทศ, D/N] เรียง FRP มากก่อน (ไม่เกิน 8,000) · cells[] = [lat, lng, จำนวน, FRP รวม] ต่อช่อง 0.25° · byCountry · จุดความร้อนไม่ได้ยืนยันว่าเป็นไฟป่า', [], '1 ชม. (ต้นทางอัปเดตทุก ~3 ชม.)', 'NASA FIRMS (LANCE) ข้อมูลเปิด', ''],
            ['GET', 'api/region.php?src=aq', 'ฝุ่น PM2.5 ของ 42 เมืองในลาว กัมพูชา เมียนมา เวียดนาม มาเลเซีย และจีนตอนใต้: pm25 pm10 aqi (US) ตอนนี้ · series = PM2.5 รายชั่วโมงย้อน 24 ชม. + พยากรณ์ 24 ชม. · max24 = สูงสุดที่พยากรณ์ — ค่าจากแบบจำลอง CAMS ไม่ใช่สถานีวัด (ไทยใช้ Air4Thai ใน api/air.php)', [], '1 ชม.', 'Open-Meteo Air Quality (CC BY 4.0) · Copernicus CAMS', ''],
        ],
    ],
    [
        'id' => 'longdo', 'title' => 'บริการแผนที่ Longdo Map (ผ่านเซิร์ฟเวอร์ พร้อมทางสำรอง)',
        'intro' => 'key ของ Longdo อยู่ฝั่งเซิร์ฟเวอร์เท่านั้น · key หมดอายุ (ตั้งไว้ใน includes/ai-secret.php) หรือ Longdo ตอบว่าใช้ไม่ได้ = สลับไปทางสำรองเองและลองใหม่ทุก 6 ชม. · ผลลัพธ์บอกผู้ให้บริการที่ใช้จริงใน provider และเหตุผลใน fallback',
        'items' => [
            ['GET', 'api/longdo.php?src=status', 'สถานะ: active · reason (nokey / expired / rejected) · expires · daysLeft · expiresSoon (≤ 7 วัน) · services = ผู้ให้บริการที่ใช้อยู่ของแต่ละบริการ', [], '2 นาที', 'ระบบนี้', 'api/longdo.php?src=status'],
            ['GET', 'api/longdo.php?src=reverse', 'ที่อยู่จากพิกัด: label road aoi (อาคาร/ย่าน) subdistrict district province postcode', ['lat' => 'ละติจูด', 'lng' => 'ลองจิจูด'], '30 วัน', 'Longdo Map · สำรอง: OpenStreetMap Nominatim', 'api/longdo.php?src=reverse&lat=13.7466&lng=100.5341'],
            ['GET', 'api/longdo.php?src=search', 'ค้นหาสถานที่ในไทย (POI ซอย จุดสังเกต): items[] = name lat lng address type', ['q' => 'คำค้น 3–80 ตัวอักษร', 'lat / lng' => 'จุดอ้างอิง (ไม่บังคับ) จัดลำดับผลที่ใกล้ก่อน'], '14 วัน', 'Longdo Map · สำรอง: OpenStreetMap Nominatim (ผลเดียว)', ''],
            ['GET', 'api/longdo.php?src=route', 'เส้นทางรถยนต์: line = [lat, lng] · km · min · traffic (true = เวลาคิดสภาพจราจรขณะนั้น) · steps (ถนนที่ผ่าน)', ['from' => 'lat,lng', 'to' => 'lat,lng'], '5 นาที', 'Longdo Map (หลีกเลี่ยงรถติด) · สำรอง: OSRM ไม่รู้สภาพจราจร', 'api/longdo.php?src=route&from=13.8167,100.5612&to=13.7466,100.5341'],
            ['GET', 'api/longdo.php?src=emergency', 'เส้นทางรถฉุกเฉิน: โรงพยาบาล (ที่ระบุว่ามีห้องฉุกเฉินก่อน) และสถานีดับเพลิงที่ใกล้ที่สุดในรัศมี 15 กม. → จุดที่ระบุ พร้อมเส้นทางและเวลา · ไม่ใช่หน่วยที่จะถูกสั่งการจริง', ['lat' => 'ละติจูดของจุดเกิดเหตุ', 'lng' => 'ลองจิจูด'], '2 นาที (หน่วยฉุกเฉินจำ 7 วัน)', 'OpenStreetMap (Overpass) · Longdo Map / OSRM', ''],
            ['GET', 'api/longdo.php?src=traffic', 'ภาพสีสภาพจราจร PNG 256 พิกเซลของแผ่นแผนที่ z/x/y (ซูม 8–18 · ประเทศไทย) วาดจาก vector tile ของ Longdo Traffic · ใช้ Longdo ไม่ได้หรือนอกประเทศ = 204', ['z' => '8–18', 'x / y' => 'เลขแผ่นแบบ XYZ'], '2 นาที', 'Longdo Traffic', ''],
            ['GET', 'api/longdo.php?src=flow', 'เส้นถนนของแผ่นซูม 12 พร้อมระดับจราจรจริงแต่ละทิศ (JSON): lines[] = [rank, ขาไป, ขากลับ, lat, lng, lat, lng, …] · ระดับ g คล่อง / y หนาแน่น / r ติด / ว่าง = ไม่มีข้อมูล · rank 1–4 ถนนสายหลัก (detail=1 รวมถนนรอง rank 5) — ใช้ทำภาพรถเคลื่อนไหว · ใช้ Longdo ไม่ได้ = 204', ['x / y' => 'แผ่นซูม 12', 'detail' => '1 = รวมถนนรอง'], '2 นาที', 'Longdo Traffic', ''],
        ],
    ],
    [
        'id' => 'city', 'title' => 'เมืองเคลื่อนไหวและหน่วยฉุกเฉิน',
        'intro' => 'ข้อมูลจริงที่ใช้ประกอบภาพเมืองเคลื่อนไหว — ตำแหน่งรถสายตรวจ/รถพยาบาลบนแผนที่เป็นการจำลองฝั่งหน้าเว็บ ไม่ได้มาจากปลายทางนี้ · ถามต้นทางใหม่ไม่เกิน 30 แผ่น/ชม. ทั้งระบบ',
        'items' => [
            ['GET', 'api/city.php?src=units', 'สถานีตำรวจ โรงพยาบาล (ที่ไม่ได้ระบุว่าไม่มีห้องฉุกเฉิน · er = ระบุว่ามี) และสถานีดับเพลิงในแผ่นซูม 10 (~38 กม.): items[] = kind (police / hospital / fire) name lat lng er', ['x / y' => 'แผ่นซูม 10 ในกรอบไทยและประเทศรอบข้าง'], '30 วัน', 'OpenStreetMap (Overpass)', ''],
            ['GET', 'api/city.php?src=roads', 'ถนนสายหลัก (motorway–secondary) ของแผ่นซูม 12 รูปแบบเดียวกับ api/longdo.php?src=flow แต่ระดับเป็น n (ไม่มีข้อมูลความเร็ว) — ใช้แทนเมื่อ Longdo ใช้ไม่ได้', ['x / y' => 'แผ่นซูม 12'], '14 วัน', 'OpenStreetMap (Overpass)', ''],
            ['GET', 'api/city.php?src=net', 'โครงข่ายถนนจริงสำหรับเมืองจำลอง: ways[] = [ชั้นถนน 1–8, ทางเดียว (1 / -1 / 0), ชื่อ, รหัสเส้น OSM, [รหัสจุด OSM…], lat, lng, …] — รหัสจุดใช้ร่วมกันที่ทางแยก หน้าเว็บต่อเป็นโครงข่ายเดียว · level=main (แผ่นซูม 12: motorway–tertiary + rails[] ทางรถไฟ/รถไฟฟ้า + rivers[] แม่น้ำ) · level=minor (แผ่นซูม 14: ถนนซอย/ในชุมชน) · บีบอัด gzip', ['level' => 'main | minor', 'x / y' => 'แผ่นซูม 12 (main) หรือ 14 (minor)'], '14 วัน', 'OpenStreetMap (Overpass)', ''],
        ],
    ],
    [
        'id' => 'dashboard', 'title' => 'แดชบอร์ดศูนย์ควบคุม (/dashboard)',
        'intro' => 'สรุปจากแคชของระบบ (ไม่เรียกต้นทางเอง) · งานจัดการต้องเข้าสู่ระบบผู้ดูแลผ่าน api/admin-auth.php และส่ง X-CSRF-Token จากหน้าเว็บเดียวกัน — ตั้งรหัสผ่านด้วย php tools/set-admin-password.php บนเซิร์ฟเวอร์',
        'items' => [
            ['GET', 'api/dashboard.php?src=summary', 'ตัวเลขสำคัญทุกชั้น (kpi: events incidents rain nowcast ddpm klong sensors crowd air quakes dams cyclones power outages flights mekong fires aq reports archive) · health[] = อายุแคชของแต่ละแหล่งเทียบรอบที่ควรเป็น (ok / stale / missing) · services (Longdo · AI) · settings', [], '30 วินาที', 'แคชของระบบ', ''],
            ['GET', 'api/dashboard.php?src=events', 'คลังเหตุการณ์พร้อม hidden / verified · manual[] เหตุที่ผู้ดูแลเพิ่ม · hourly[] จำนวนเหตุใหม่ต่อชั่วโมง 48 ชม. แยกประเภท', ['days' => '1–30 (ตั้งต้น 7)'], 'ไม่แคช', 'cache/events_archive.json · cache/admin/', ''],
            ['GET', 'api/dashboard.php?src=settings', 'ค่าที่ผู้ดูแลตั้ง: announcement (text level until) · defaultPreset · aiSearch', [], '30 วินาที', 'cache/admin/settings.json', ''],
            ['POST', 'api/dashboard.php', 'งานของผู้ดูแล (JSON action): event-hide {id, hidden} · event-verify {id, verified} · event-add {cat title place lat lng scale hours note} · event-remove {id} · settings {announcement, defaultPreset, aiSearch} · cache-refresh {source}', ['action' => 'ดูรายการในคำอธิบาย'], '–', 'ผู้ดูแลระบบ', ''],
        ],
    ],
    [
        'id' => 'rain', 'title' => 'ฝนทั่วประเทศ และฝนที่กำลังตกขณะนี้',
        'intro' => 'สถานีวัดฝนอัตโนมัติทั่วประเทศรวมกับภาพเรดาร์ · ระดับความแรง (level) 1 ฝนเบา < 2.5 · 2 ปานกลาง 2.5–10 · 3 หนัก 10–50 · 4 หนักมาก > 50 มม./ชม. · สถานีรายงานเป็นรอบจึงช้ากว่าฝนจริงได้ถึง 1 ชม. · เรดาร์เป็นภาพประมาณ · ไม่ใช่ประกาศเตือนภัยของกรมอุตุนิยมวิทยา',
        'items' => [
            ['GET', 'api/rain.php?src=now', 'ฝนที่กำลังตกขณะนี้: จังหวัดที่มีฝนเรียงจากหนักไปเบา (provinces) · สถานีที่วัดฝนได้ในชั่วโมงล่าสุด (gauges.top) · ช่องพื้นที่ 0.1° ที่เรดาร์พบฝน (radar.cells = [ละติจูด×10, ลองจิจูด×10, level] ของมุมล่างซ้าย)', [], '2 นาที', 'ThaiWater (สสน.) · กทม. ผ่าน POPNIX Flood · RainViewer', 'api/rain.php?src=now'],
            ['GET', 'api/rain.php?src=stations', 'ฝนสะสม 1 ชม. และ 24 ชม. ของสถานีโทรมาตรทั่วประเทศ ~4,700 สถานี (ทน. สสน. ปภ. ชป. อต. กฟผ. และ กทม. ซึ่งมีค่า 3 ชม. ด้วย) — ตารางแบบย่อ: fields = ชื่อคอลัมน์, rows = ค่าตามลำดับ · คอลัมน์ t / prov / ag เป็นเลขลำดับในอาร์เรย์ times / provinces / agencies', [], '5 นาที', 'คลังข้อมูลน้ำแห่งชาติ ThaiWater (สสน.) · กทม. ผ่าน POPNIX Flood', 'api/rain.php?src=stations'],
            ['GET', 'api/nowcast.php?src=provinces', 'คาดการณ์ฝน 3 ชม. จากเรดาร์รวม: ความแรงฝนสูงสุดในแต่ละจังหวัด ตอนนี้ (now) และใน 1/2/3 ชม. (h1 h2 h3 มม./ชม.) ฝนสะสมที่คาด (accum) เวลาที่ฝนจะเริ่ม (startIn นาที) + frames และ bounds ของภาพเรดาร์ (frames[].t = เวลา unix ของภาพ) · now และ h1–h3 นับจากเวลาจริง ไม่ใช่จากรอบข้อมูลของต้นทาง: ต้นทางล่าช้า = ช่วงปลายเป็น null · radarAt / lagMin = เวลาและอายุ (นาที) ของภาพเรดาร์จริงล่าสุด · horizonMin = ผลคาดการณ์ที่ยังเป็นอนาคตเหลือกี่นาที · asOf = เวลาของภาพที่ใช้เป็น now', [], '5 นาที', 'สทนช. · กรมอุตุนิยมวิทยา', 'api/nowcast.php?src=provinces'],
            ['GET', 'api/nowcast.php?src=point', 'ความแรงฝนที่จุดเดียว รายช่วง 15 นาที (timeline[].t = เวลา unix ของช่วง · offset = ลำดับตามรอบข้อมูลของต้นทาง) · now / next / startIn นับจากเวลาจริง · radarAt lagMin horizonMin ความหมายเดียวกับ src=provinces', ['lat' => 'ละติจูด', 'lng' => 'ลองจิจูด (ปัดเป็น 0.02°)'], '5 นาที', 'สทนช. · กรมอุตุนิยมวิทยา', 'api/nowcast.php?src=point&lat=13.75&lng=100.5'],
            ['GET', 'api/nowcast.php?frame=', 'ภาพเรดาร์ของรอบเวลาใน frames[].t (PNG โปร่งใส) ย่อเหลือกว้าง w พิกเซล — วางบนแผนที่ด้วย bounds จาก src=provinces', ['frame' => 'เวลา unix ของภาพ (จาก frames[].t)', 'w' => '512–1536 (ปกติ 1024)'], 'ตามรอบข้อมูล', 'สทนช. · กรมอุตุนิยมวิทยา', ''],
        ],
    ],
    [
        'id' => 'help', 'title' => 'ช่วยเหลือและเดินทาง: ศูนย์พักพิง ที่จอดรถ เหตุบนถนน รูปน้ำท่วม',
        'intro' => 'ศูนย์พักพิงและที่จอดรถเป็นรายชื่อสถานที่จากฐานข้อมูลของ กทม. — ไม่ได้ยืนยันว่าเปิดรับ/จอดฟรีอยู่ขณะนี้ · รายการที่เทศบาลยืนยันเอง (config/help-places.json) มี curated: true · ไม่ส่งชื่อบุคคล (ผู้ประสานงาน ผู้รายงานเหตุ) ออกไป',
        'items' => [
            ['GET', 'api/help.php?src=shelters', 'สถานที่ที่ กทม. กำหนดเป็นศูนย์พักพิงชั่วคราว ~260 แห่ง: ชื่อ เขต ความจุ เบอร์ติดต่อ สิ่งอำนวยความสะดวก พิกัด', [], '1 วัน', 'แผนที่ความเสี่ยงกรุงเทพมหานคร (BKK Risk Map)', 'api/help.php?src=shelters'],
            ['GET', 'api/help.php?src=parking', 'ที่ตั้งอาคารและลานจอดรถในกรุงเทพฯ ~590 แห่ง (building: true = อาคารจอดรถ)', [], '7 วัน', 'แผนที่ความเสี่ยงกรุงเทพมหานคร (BKK Risk Map)', 'api/help.php?src=parking'],
            ['GET', 'api/help.php?src=trafficcams', 'ทะเบียนกล้องจราจรตามทางแยกของ กทม. ~580 ตัว: ชื่อแยก ทิศ พิกัด จากฐานข้อมูล BKK Risk Map (ทะเบียนที่มีภาพอยู่ใน api/metropolitan-cctv.php?provider=bmatraffic)', [], '7 วัน', 'สำนักการจราจรและขนส่ง กทม. (BKK Risk Map)', 'api/help.php?src=trafficcams'],
            ['GET', 'api/help.php?src=incidents', 'เหตุบนถนนที่ยังไม่สิ้นสุดทั่วประเทศ: น้ำท่วม อุบัติเหตุ ปิดถนน เบี่ยงจราจร ฝนตก รถเสีย พร้อมเวลาแจ้งและเวลาที่คาดว่าสิ้นสุด', [], '2 นาที', 'Longdo Traffic · มูลนิธิ iTIC', 'api/help.php?src=incidents'],
            ['GET', 'api/thumb.php', 'ภาพย่อ (JPEG) ของรูปที่แนบมากับเรื่องร้องเรียน Traffy Fondue — รับเฉพาะ URL ของที่เก็บรูปสาธารณะของ Traffy', ['u' => 'URL ของรูป (items[].photo จาก floodlayers.php?src=traffy)', 'w' => '96, 320 (ค่าเริ่มต้น) หรือ 640 พิกเซล'], '3 วัน', 'Traffy Fondue (รูปเป็นของกรุงเทพมหานครและผู้แจ้ง)', ''],
        ],
    ],
    [
        'id' => 'flood', 'title' => 'น้ำท่วม: รายงาน เรื่องร้องเรียน ข่าว และพื้นที่เสี่ยง',
        'intro' => 'ปลายทาง api/floodlayers.php ย่อข้อมูลต้นทางให้เล็กลงและแคชที่เซิร์ฟเวอร์ · ทุกผลลัพธ์มี fetchedAt และ source',
        'items' => [
            ['GET', 'api/floodlayers.php?src=crowd', 'รายงานระดับน้ำจากประชาชน/ผู้ใช้ถนน: พิกัด ความลึก (ซม.) น้ำลดแล้วหรือยัง เขต/อำเภอ · src: crowd/longdo (Floodboard) · popnix · site (ผู้ใช้เว็บนี้)', [], '60 วินาที', 'Floodboard (CC BY 4.0) · POPNIX Flood · ผู้ใช้เว็บนี้', 'api/floodlayers.php?src=crowd'],
            ['POST', 'api/report.php', 'แจ้งน้ำท่วมจากหน้าเว็บนี้ — ส่ง JSON {"lat", "lng", "depth": ankle|shin|knee|waist|chest, "pass"?: all|big|none, "note"?} · ขึ้นแผนที่ทันที และถ้าจุดอยู่ห่างถนนไม่เกิน 120 ม. จะบันทึกเป็นช่วงถนนน้ำท่วม (~400 ม. รอบจุด รูปถนนจาก OpenStreetMap) · แจ้งจุดเดิมซ้ำ = แก้/ยืนยันรายงานเดิม · ?action=clear กับ {"id"} = แจ้งว่าน้ำลดแล้ว', ['(ใน body)' => 'lat, lng, depth, pass, note'], '3 ครั้ง/10 นาที · 12 ครั้ง/วัน ต่อ IP', 'ผู้ใช้เว็บนี้ · รูปถนน: OpenStreetMap ผ่าน Nominatim / Valhalla', '', 'เรียกด้วย POST และ Content-Type: application/json จากหน้าเว็บนี้เท่านั้น (ไม่รับคำขอข้ามเว็บ)'],
            ['POST', 'api/report.php?action=shelter', 'เพิ่มศูนย์พักพิงเอง — ส่ง JSON {"lat", "lng", "name", "capacity"?, "tel"?, "note"?} · อยู่บนแผนที่ 14 วัน · ?action=shelter-gone กับ {"id"} = แจ้งว่าปิดแล้ว/ไม่ถูกต้อง (ผู้เพิ่มหรือผู้ดูแลลบได้ทันที คนอื่นต้องแจ้งตรงกัน 2 คน) · ผู้ดูแลที่เข้าสู่ระบบเพิ่ม = มีป้ายยืนยันแล้ว', ['(ใน body)' => 'lat, lng, name, capacity, tel, note'], 'นับรวมกับโควตารายงาน', 'ผู้ใช้เว็บนี้', '', 'เรียกด้วย POST และ Content-Type: application/json จากหน้าเว็บนี้เท่านั้น (ไม่รับคำขอข้ามเว็บ)'],
            ['GET', 'api/report.php', 'รายงานน้ำท่วมจากผู้ใช้เว็บนี้ที่ยังไม่หมดอายุ (24 ชม.): พิกัด ระดับน้ำ รถผ่านได้ไหม หมายเหตุ จำนวนผู้ยืนยัน ชื่อถนนที่จับได้ — ไม่มีข้อมูลผู้แจ้ง', [], 'ไม่แคช', 'ผู้ใช้เว็บนี้', 'api/report.php'],
            ['GET', 'api/report.php?format=roads', 'ช่วงถนนน้ำท่วมจากรายงานของผู้ใช้เว็บนี้ เป็น GeoJSON LineString — คุณสมบัติแบบเดียวกับถนนน้ำท่วมของ Floodboard (name, depthCm, verdict รายชนิดรถ, cleared, updated) และ site: true', [], 'ไม่แคช', 'ผู้ใช้เว็บนี้ · © ผู้ร่วมสร้าง OpenStreetMap (ODbL)', 'api/report.php?format=roads'],
            ['GET', 'api/report.php?format=shelters', 'ศูนย์พักพิงที่ผู้ใช้เว็บนี้เพิ่มเอง (14 วัน) — ชุดเดียวกันรวมอยู่ใน api/help.php?src=shelters (user: true)', [], 'ไม่แคช', 'ผู้ใช้เว็บนี้', 'api/report.php?format=shelters'],
            ['GET', 'api/floodlayers.php?src=traffy', 'เรื่องร้องเรียน "น้ำท่วม" ใน กทม. ล่าสุดไม่เกิน 3,000 เรื่อง พร้อมรูปและสถานะ', ['hours' => '24 (ค่าเริ่มต้น) หรือ 72'], '3 นาที', 'Traffy Fondue (API สาธารณะ)', 'api/floodlayers.php?src=traffy&hours=24'],
            ['GET', 'api/floodlayers.php?src=news', 'ข่าวและโพสต์ภัยพิบัติ 2 วันล่าสุด (น้ำท่วม พายุ ลูกเห็บ แผ่นดินไหว ดินถล่ม ไฟไหม้/ไฟป่า หนาว/ร้อนจัด ภัยแล้ง อุบัติเหตุ): พาดหัว แหล่ง ลิงก์ ประเภทภัย (kind, kinds) แพลตฟอร์ม (via: news | facebook | instagram | tiktok | youtube | pantip | linetoday | x) ตำแหน่งโดยประมาณ และ URL ภาพตัวอย่าง · โพสต์จากเว็บสังคมมาจากดัชนีของ Google News (ไม่มีภาพ ยังไม่ได้ตรวจสอบ) · ค้นใหม่ทุก 3 นาที และเพิ่มคำค้นตามสถานการณ์เอง (จังหวัดที่ฝนหนัก · แผ่นดินไหวล่าสุด — ดู autoQueries)', ['since' => 'เวลา ISO 8601 — ตอบเฉพาะรายการที่ใหม่กว่านั้น (ไม่เกิน 40) พร้อม newCount'], '3 นาที', 'RSS สำนักข่าว · Bing News · Google News · Floodboard', 'api/floodlayers.php?src=news'],
            ['GET', 'api/floodlayers.php?src=bma_risk', 'พื้นที่เสี่ยงน้ำท่วม กทม. คาบอุบัติ 10/25/100 ปี (GeoJSON)', [], '7 วัน', 'สำนักการวางผังและพัฒนาเมือง กทม.', 'api/floodlayers.php?src=bma_risk'],
            ['GET', 'api/floodlayers.php?src=bma_infra', 'สถานีสูบน้ำ ประตูระบายน้ำ คันป้องกันน้ำท่วม อุโมงค์ระบายน้ำของ กทม. (ตำแหน่งอ้างอิง)', [], '7 วัน', 'สำนักการวางผังและพัฒนาเมือง กทม.', 'api/floodlayers.php?src=bma_infra'],
        ],
    ],
    [
        'id' => 'ai', 'title' => 'ผู้ช่วย AI (Gemini)',
        'intro' => 'สรุป วิเคราะห์ ตอบคำถาม และค้นข่าว จากข้อมูลในระบบ แล้วบันทึกผลไว้ (ไฟล์บนเซิร์ฟเวอร์ + Firestore collection ai_reports) · API key อยู่ฝั่งเซิร์ฟเวอร์ · จำกัดความถี่ต่อ IP · ผลลัพธ์เป็นการสรุปโดย AI ไม่ใช่ประกาศทางการ',
        'items' => [
            ['GET', 'api/ai.php?action=brief', 'สรุปและวิเคราะห์สถานการณ์ล่าสุด: พาดหัว ระดับสถานการณ์ ข้อเท็จจริง พื้นที่น่าห่วง ปทุมธานี แนวโน้ม ข้อแนะนำ ข้อจำกัด และชุดข้อมูลที่ใช้', ['refresh' => '1 = ขอสร้างใหม่ (ได้เมื่อฉบับเดิมเก่ากว่า 3 นาที)'], '10 นาที (ทุกคนได้ฉบับเดียวกัน)', 'Google Gemini + ข้อมูลของระบบ', 'api/ai.php?action=brief'],
            ['POST', 'api/ai.php?action=ask', 'ตอบคำถามจากข้อมูลในระบบ ณ ขณะนั้น ถ้าคำถามเอ่ยถึงสถานที่ จะตอบเจาะพื้นที่นั้นและคืน focus (ตัวเลข + ภาพจำลอง) กับ focusGeo (ขอบเขต + จุด) ให้แผนที่พาไป — ส่ง JSON {"q": "คำถาม"} ยาวไม่เกิน 300 ตัวอักษร', ['q (ใน body)' => 'คำถาม'], 'คำถามเดิม 10 นาที · 8 ครั้ง/10 นาที/IP', 'Google Gemini + ข้อมูลของระบบ', '', 'เรียกด้วย POST และ Content-Type: application/json จากหน้าเว็บนี้เท่านั้น (ไม่รับคำขอข้ามเว็บ)'],
            ['POST', 'api/ai.php?action=search', 'ค้นข่าวตามคำค้นจาก Bing News และ Google News แล้วให้ Gemini สรุปพร้อมหมายเลขอ้างอิง — ส่ง JSON {"q": "คำค้น"}', ['q (ใน body)' => 'คำค้น'], 'คำค้นเดิม 10 นาที · 4 ครั้ง/10 นาที/IP', 'Bing News · Google News · Google Gemini', '', 'เรียกด้วย POST และ Content-Type: application/json จากหน้าเว็บนี้เท่านั้น (ไม่รับคำขอข้ามเว็บ)'],
            ['GET', 'api/ai.php?action=locate', 'หาสถานที่ในข้อความ (เขต อำเภอ จังหวัด ย่าน ถนน คลอง) แล้วคืนขอบเขต ตัวเลขของพื้นที่ (คลองวิกฤต ถนนมีน้ำ รายงานประชาชน ฝน) ค่าของภาพจำลองระดับน้ำ และจุดบนแผนที่ — ไม่เรียกโมเดล', ['q' => 'ข้อความหรือชื่อสถานที่ เช่น ลาดกระบัง · ถนนเจ้าคุณทหาร · คลองประเวศบุรีรมย์'], '30 วินาที', 'ข้อมูลของระบบ (คลอง ถนน รายงาน ฝน) + ขอบเขตจาก boundaries.json', 'api/ai.php?action=locate&q=ลาดกระบัง'],
            ['GET', 'api/ai.php?action=history', 'บันทึกที่ผ่านมา (สรุป คำถาม-คำตอบ ผลค้นหา) — อ่านจาก Firestore ถ้าเขียนได้ ไม่เช่นนั้นจากไฟล์บนเซิร์ฟเวอร์', ['limit' => 'จำนวนรายการ 1–50 (ค่าเริ่มต้น 30)'], 'ไม่แคช', 'Cloud Firestore / ไฟล์บนเซิร์ฟเวอร์', 'api/ai.php?action=history&limit=10'],
            ['GET', 'api/ai.php?action=status', 'สถานะความพร้อมของ AI และที่เก็บบันทึก', [], 'ไม่แคช', 'ระบบนี้', 'api/ai.php?action=status'],
        ],
    ],
    [
        'id' => 'gistda', 'title' => 'ภาพดาวเทียมน้ำท่วม (GISTDA)',
        'intro' => 'API key ของ GISTDA อยู่ฝั่งเซิร์ฟเวอร์ ปลายทางนี้ไม่ต้องใช้ key · ชั้น: flood1, flood3, flood7, flood30 (น้ำท่วม 1/3/7/30 วัน) และ freq (น้ำท่วมซ้ำซาก)',
        'items' => [
            ['GET', 'api/gistda.php?tile={layer}&z=&x=&y=', 'ภาพ PNG 512px ของชั้นน้ำท่วม สำหรับใช้เป็น tile layer (z/x/y แบบ Web Mercator)', ['tile' => 'flood1 | flood3 | flood7 | flood30 | freq', 'z, x, y' => 'พิกัด tile'], 'แคชบนดิสก์', 'GISTDA (WMS)', 'api/gistda.php?tile=flood3&z=8&x=199&y=117'],
            ['GET', 'api/gistda.php?summary={layer}', 'พื้นที่น้ำท่วมรายจังหวัด (ไร่ ตร.กม. นาข้าว อาคาร ประชากร) — ถ้ายังสรุปไม่เสร็จจะตอบ done: false ให้เรียกซ้ำ', ['summary' => 'flood1 | flood3 | flood7 | flood30'], '30 นาที', 'GISTDA', 'api/gistda.php?summary=flood3'],
            ['GET', 'api/gistda.php?count=1', 'จำนวนแปลงและเวลาข้อมูลของทุกชั้น', [], '15 นาที', 'GISTDA', 'api/gistda.php?count=1'],
            ['GET', 'api/gistda.php?identify={layer}&lat=&lng=', 'คุณสมบัติของแปลงน้ำท่วม ณ พิกัด (ตำบล อำเภอ จังหวัด พื้นที่ วันที่ดาวเทียมผ่าน)', ['identify' => 'flood1 | flood3 | flood7 | flood30', 'lat, lng' => 'พิกัด'], 'ไม่แคช', 'GISTDA', 'api/gistda.php?identify=flood3&lat=14.02&lng=100.53'],
            ['GET', 'api/gistda.php?hyacinth=1', 'จุดสิ่งกีดขวางทางน้ำ (ผักตบชวา) แบบย่อ', [], '1 วัน', 'GISTDA', 'api/gistda.php?hyacinth=1'],
        ],
    ],
    [
        'id' => 'storm', 'title' => 'พายุ ลม และดาวเทียมอุตุนิยมวิทยา',
        'intro' => 'ปลายทาง api/storm.php · ทุกชุดรับ refresh=true',
        'items' => [
            ['GET', 'api/storm.php?endpoint=cyclones', 'พายุหมุนเขตร้อน: เส้นทางที่ผ่านมา เส้นทางพยากรณ์ กรวยความไม่แน่นอน', [], '15 นาที', 'GDACS (JRC/UN)', 'api/storm.php?endpoint=cyclones'],
            ['GET', 'api/storm.php?endpoint=satellite', 'รายการเฟรมภาพดาวเทียม Himawari-9 อินฟราเรด (zoom สูงสุด 6)', [], '10 นาที', 'NASA GIBS', 'api/storm.php?endpoint=satellite'],
            ['GET', 'api/storm.php?endpoint=wind', 'สนามลมเป็นตาราง สำหรับวาดอนุภาคลม', ['level' => '10m (ผิวพื้น) หรือ 250hPa (ชั้นบน)'], '30 นาที', 'Open-Meteo', 'api/storm.php?endpoint=wind&level=10m'],
        ],
    ],
    [
        'id' => 'static', 'title' => 'ไฟล์ข้อมูลคงที่',
        'intro' => 'ไฟล์ JSON ที่สร้างไว้ล่วงหน้า โหลดตรงได้',
        'items' => [
            ['GET', 'assets/data/boundaries.json', 'เส้นเขตประเทศ จังหวัด 77 แห่ง (ชื่อไทย) และอำเภอรอบกรุงเทพฯ–ภาคกลางตอนล่าง เป็นวง [lat, lng]', [], 'ไฟล์คงที่', 'กรมแผนที่ทหาร (COD-AB) ผ่าน Open Development Thailand · geoBoundaries', 'assets/data/boundaries.json'],
            ['GET', 'assets/data/rivers.json', 'เส้นแม่น้ำสายหลัก 16 สาย เรียงจุดตามทิศน้ำไหล', [], 'ไฟล์คงที่', 'OpenStreetMap (ODbL)', 'assets/data/rivers.json'],
            ['GET', 'assets/data/canals.json', 'เส้นคลองที่มีชื่อในกรุงเทพฯ และปริมณฑล 667 คลอง (ราว 5,000 กม.) เป็นเส้น [lat, lng] · ลำดับจุดไม่ได้บอกทิศน้ำไหล — หน้าแผนที่คำนวณทิศจากระดับน้ำของจุดวัดคลอง กทม. (api/popnix.php?src=canals) · สร้างด้วย tools/build-canals.py', [], 'ไฟล์คงที่', 'OpenStreetMap (ODbL)', 'assets/data/canals.json'],
            ['GET', 'assets/data/region-corridors.json', 'แนวระเบียงเศรษฐกิจตามทางหลวงเอเชีย (AH1 AH2 AH3 AH12 AH15 AH16 AH131) ในห้าประเทศลุ่มน้ำโขง: items[].lines = [[lat, lng, lat, lng, ...], ...] · สร้างด้วย php tools/build-region.php corridors', [], 'ไฟล์คงที่', 'OpenStreetMap (ODbL)', 'assets/data/region-corridors.json'],
            ['GET', 'assets/data/region-settle.json', 'จำนวนชุมชนต่อช่องกริด 0.25° ในห้าประเทศลุ่มน้ำโขง: cells.<ดัชนีช่อง> = [ประเทศ, จำนวนหมู่บ้าน, จำนวนเมือง] (ดัชนี = แถว × cols + คอลัมน์ นับจากมุมตะวันตกเฉียงใต้) — ตัวแทนของการมีผู้อยู่อาศัย ไม่ใช่จำนวนประชากร', [], 'ไฟล์คงที่', 'OpenStreetMap (ODbL)', ''],
            ['GET', 'api-docs.json', 'เอกสารนี้ในรูปแบบ JSON', [], '–', 'ระบบนี้', 'api-docs.json'],
        ],
    ],
];

/** [ชื่อ, หน่วยงาน, ใช้ทำอะไรในระบบนี้, ลิงก์เอกสาร/หน้าแหล่งข้อมูล, เงื่อนไขการใช้โดยย่อ] */
$sources = [
    ['GISTDA Open API', 'สำนักงานพัฒนาเทคโนโลยีอวกาศและภูมิสารสนเทศ', 'พื้นที่น้ำท่วมจากดาวเทียม น้ำท่วมซ้ำซาก ผักตบชวา', 'https://api-gateway.gistda.or.th/', 'ต้องสมัคร API key (เก็บฝั่งเซิร์ฟเวอร์)'],
    ['POPNIX Flood Open data API', 'POPNIX (ข้อมูลของสำนักการระบายน้ำ กทม. และ สสน.)', 'ระดับน้ำคลอง น้ำท่วมถนน ฝนรายสถานี แม่น้ำเจ้าพระยา', 'https://flood.pop.in.th/api/', 'ฟรี ต้องให้เครดิต · ไม่เกิน 30 ครั้ง/นาที/IP · ให้ดึงที่เซิร์ฟเวอร์แล้วแคช · ไม่ใช่ประกาศทางการ'],
    ['Floodboard Open data', 'Floodboard', 'ถนนน้ำท่วม รายงานระดับน้ำจากผู้ใช้ ข่าวที่ระบุพิกัด', 'https://www.floodboard.org/', 'CC BY 4.0'],
    ['Traffy Fondue', 'NECTEC / กรุงเทพมหานคร', 'เรื่องร้องเรียนน้ำท่วมพร้อมรูปและสถานะ', 'https://www.traffy.in.th/', 'API สาธารณะ'],
    ['ThaiWater', 'สถาบันสารสนเทศทรัพยากรน้ำ (สสน.)', 'ระดับน้ำ อัตราการไหล และฝนรายสถานีทั่วประเทศ (~4,600 สถานี)', 'https://www.thaiwater.net/', 'ข้อมูลสาธารณะของคลังข้อมูลน้ำแห่งชาติ'],
    ['โทรมาตรกรมทรัพยากรน้ำ', 'กรมทรัพยากรน้ำ', 'สถานีโทรมาตรและกล้องที่สถานี', 'https://telemetry.dwr.go.th/', 'ข้อมูลสาธารณะของหน่วยงาน'],
    ['Flood Bangkok', 'สำนักการระบายน้ำ กรุงเทพมหานคร', 'เซนเซอร์น้ำท่วมถนนและกล้องของ กทม.', 'https://floodbangkok.bangkok.go.th/', 'ข้อมูลสาธารณะของหน่วยงาน'],
    ['BMA GIS Portal', 'สำนักการวางผังและพัฒนาเมือง กทม.', 'พื้นที่เสี่ยงคาบ 10/25/100 ปี ระบบระบายน้ำ', 'https://cpudgiportal.bangkok.go.th/', 'บริการแผนที่สาธารณะ (ArcGIS REST)'],
    ['Thailand country boundary (COD-AB)', 'กรมแผนที่ทหาร · เผยแพร่โดย Open Development Thailand', 'เส้นเขตประเทศและจังหวัด', 'https://data.thailand.opendevelopmentmekong.net/th/dataset/thailand-country-boundary', 'ข้อมูลเปิด (ชุด COD-AB ฉบับ 21 ก.พ. 2562)'],
    ['geoBoundaries', 'William & Mary geoLab', 'เส้นเขตอำเภอ', 'https://www.geoboundaries.org/', 'CC BY 3.0 IGO (กรมแผนที่ทหาร / OCHA)'],
    ['OpenStreetMap', 'OpenStreetMap contributors', 'เส้นแม่น้ำ แผนที่ฐาน', 'https://www.openstreetmap.org/copyright', 'ODbL'],
    ['Terrain Tiles', 'AWS Open Data (Mapzen)', 'ความสูงพื้นที่โดยประมาณ', 'https://registry.opendata.aws/terrain-tiles/', 'ข้อมูลเปิด ต้องให้เครดิตแหล่งข้อมูลต้นทาง'],
    ['RainViewer', 'RainViewer', 'ภาพเรดาร์ฝน (แสดงบนแผนที่ และใช้ตรวจว่าฝนกำลังตกที่ใด)', 'https://www.rainviewer.com/api.html', 'ฟรี ต้องให้เครดิต'],
    ['BKK Risk Map', 'สำนักป้องกันและบรรเทาสาธารณภัย กรุงเทพมหานคร', 'ศูนย์พักพิงชั่วคราว ที่จอดรถ ทะเบียนกล้องจราจร', 'https://bmagis.bangkok.go.th/', 'บริการแผนที่สาธารณะ (ArcGIS REST)'],
    ['Longdo Traffic event feed', 'Longdo · มูลนิธิศูนย์ข้อมูลจราจรอัจฉริยะไทย (iTIC)', 'เหตุบนถนน: น้ำท่วม อุบัติเหตุ ปิดถนน เบี่ยงจราจร', 'https://traffic.longdo.com/', 'ฟีดสาธารณะ ต้องให้เครดิต'],
    ['กองเฝ้าระวังแผ่นดินไหว', 'กรมอุตุนิยมวิทยา', 'แผ่นดินไหวในไทยและใกล้เคียง (RSS)', 'https://earthquake.tmd.go.th/', 'ข้อมูลสาธารณะของหน่วยงาน'],
    ['USGS Earthquake Hazards Program', 'U.S. Geological Survey', 'แผ่นดินไหวทั่วโลก (GeoJSON feed / FDSN event API)', 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php', 'สาธารณสมบัติ (public domain)'],
    ['Windy.com (embed)', 'Windyty SE', 'แผนที่อากาศแบบเคลื่อนไหว: ลม ฝน อุณหภูมิ เมฆ ความกดอากาศ คลื่น ฝุ่น', 'https://www.windy.com/', 'ตัวฝังทางการ ไม่ต้องมี key · แสดงในกรอบของ Windy พร้อมเครดิต'],
    ['Google Maps JavaScript API', 'Google', 'แผนที่ฐานพร้อมสีความติดขัดของถนน (เปิดใช้เมื่อใส่ key ใน config/site.json)', 'https://developers.google.com/maps/documentation/javascript', 'ต้องมี API key และบัญชีเรียกเก็บเงินของ Google Cloud'],
    ['GDACS', 'JRC / UN', 'พายุหมุนเขตร้อน', 'https://www.gdacs.org/', 'ข้อมูลเปิด'],
    ['NASA GIBS', 'NASA EOSDIS', 'ภาพดาวเทียม Himawari-9', 'https://www.earthdata.nasa.gov/engage/open-data-services-software/earthdata-developer-portal/gibs-api', 'ข้อมูลเปิด'],
    ['Open-Meteo', 'Open-Meteo', 'สภาพอากาศ สนามลม และอุณหภูมิรายจังหวัด', 'https://open-meteo.com/', 'CC BY 4.0 (ใช้ไม่เชิงพาณิชย์ฟรี)'],
    ['แผนผังคลอง กทม. (KlongMap)', 'สำนักการระบายน้ำ กรุงเทพมหานคร', 'ระดับน้ำคลอง เครื่องสูบ ประตูน้ำ อัตราการไหล (ต้นทางของ POPNIX Flood และ Longdo Water)', 'https://weather.bangkok.go.th/KlongMap', 'ข้อมูลสาธารณะของหน่วยงาน'],
    ['ระบบเฝ้าระวังภัยพิบัติทางธรรมชาติตามลุ่มน้ำและชุมชน', 'กรมป้องกันและบรรเทาสาธารณภัย (ปภ.)', 'ทะเบียนสถานีกล้องวัดระดับน้ำ ~180 สถานี (ArcGIS) + เฟรมล่าสุดของกล้อง สถานีละ 2 กล้อง + ระดับน้ำ เกณฑ์เตือน และกราฟ 24 ชม. ของสถานี', 'https://cctv.disaster.go.th/', 'ข้อมูลสาธารณะของหน่วยงานรัฐ · ภาพผ่านตัวกลางของระบบนี้ (จำไว้ 15 วินาที)'],
    ['BMA Traffic', 'สำนักการจราจรและขนส่ง กรุงเทพมหานคร', 'ทะเบียนกล้องจราจรตามทางแยก ~520 ตัว + ภาพนิ่งล่าสุด', 'http://www.bmatraffic.com/', 'ข้อมูลสาธารณะของหน่วยงานรัฐ · ภาพผ่านตัวกลางของระบบนี้ (จำไว้ 15 วินาที)'],
    ['Air4Thai', 'กรมควบคุมมลพิษ · สำนักสิ่งแวดล้อม กทม.', 'คุณภาพอากาศรายสถานี: AQI PM2.5 PM10 O3 CO NO2 SO2 (ดึงตรง หรือผ่านสำเนาที่ ปภ. เผยแพร่เมื่อดึงตรงไม่ได้)', 'http://air4thai.pcd.go.th/', 'ข้อมูลสาธารณะของหน่วยงานรัฐ'],
    ['Open-Meteo Air Quality (CAMS)', 'Open-Meteo · Copernicus Atmosphere Monitoring Service', 'คุณภาพอากาศของเมืองในประเทศรอบข้าง (ค่าจากแบบจำลอง)', 'https://open-meteo.com/en/docs/air-quality-api', 'CC BY 4.0'],
    ['เรดาร์รวมและคาดการณ์ฝน 3 ชั่วโมง', 'สำนักงานทรัพยากรน้ำแห่งชาติ (สทนช.) · กรมอุตุนิยมวิทยา', 'ความแรงฝนรายจังหวัดและรายจุด ตอนนี้ถึง 3 ชม. ข้างหน้า + ภาพเรดาร์', 'https://clpp-radar.onwr.go.th/', 'ข้อมูลสาธารณะของหน่วยงานรัฐ · ภาพผ่านตัวกลางของระบบนี้'],
    ['Hatyai City Climate', 'มูลนิธิ SCCCRN · กรมชลประทาน · เทศบาลเมืองคอหงส์', 'กล้องเฝ้าระวังน้ำท่วมหาดใหญ่ 29 จุด (ทะเบียน พิกัด ภาพล่าสุด)', 'https://hatyaicityclimate.org/app/cctv', 'CC BY-SA 3.0'],
    ['CCTV Real Time เขื่อน กฟผ.', 'การไฟฟ้าฝ่ายผลิตแห่งประเทศไทย (กฟผ.)', 'ภาพนิ่งล่าสุดของกล้องที่เขื่อนหลัก 8 แห่ง (เขื่อนละไม่เกิน 4 ช่อง)', 'https://egatwater.egat.co.th/RealTimeCCTV', 'ข้อมูลสาธารณะของรัฐวิสาหกิจ · ภาพผ่านตัวกลางของระบบนี้'],
    ['Coastal Radar', 'GISTDA', 'ทะเบียนสถานีเรดาร์ชายฝั่ง 23 สถานี + หน้าเล่นภาพสดของกล้องดูสภาพทะเล (ฝังในกรอบ)', 'https://coastalradar.gistda.or.th/', 'ข้อมูลสาธารณะของหน่วยงานรัฐ · เปิดภาพจากต้นทางโดยตรง'],
    ['adsb.lol', 'adsb.lol (เครือข่ายเครื่องรับ ADS-B ของอาสาสมัคร)', 'ตำแหน่งเครื่องบินแบบสด (สำรอง: adsb.fi · OpenSky Network)', 'https://adsb.lol/', 'ข้อมูลเปิด ODbL · ไม่ใช่ข้อมูลทางการ ห้ามใช้เพื่อการเดินอากาศ'],
    ['adsbdb', 'adsbdb.com', 'ต้นทาง–ปลายทางของเที่ยวบินตามชื่อเรียกขาน ข้อมูลและภาพของเครื่องบิน', 'https://www.adsbdb.com/', 'API สาธารณะ ไม่ต้องใช้ key · ข้อมูลเส้นทางอาจไม่ตรงกับเที่ยวบินจริง'],
    ['Overpass API', 'OpenStreetMap contributors', 'เส้นถนนสายหลักรอบเหตุการณ์ (จำถาวรต่อจุด)', 'https://overpass-api.de/', 'ODbL'],
    ['OpenRouter', 'OpenRouter', 'โมเดลภาษาสำรองเมื่อ Gemini ใช้ไม่ได้ และใช้เขียนบทวิเคราะห์เหตุการณ์', 'https://openrouter.ai/', 'ต้องมี API key (เก็บฝั่งเซิร์ฟเวอร์) · รุ่นฟรีมีโควตาจำกัด'],
    ['EGAT System Generation', 'การไฟฟ้าฝ่ายผลิตแห่งประเทศไทย (กฟผ.)', 'กำลังผลิตไฟฟ้าของระบบแบบเรียลไทม์ แผนของวัน และค่าสูงสุด', 'https://www.sothailand.com/sysgen/egat/', 'ข้อมูลสาธารณะของรัฐวิสาหกิจ · ค่าเบื้องต้น'],
    ['ประกาศดับไฟ กฟน.', 'การไฟฟ้านครหลวง', 'ประกาศดับไฟเพื่อปฏิบัติงานตามแผน (กรุงเทพฯ นนทบุรี สมุทรปราการ)', 'https://www.mea.or.th/public-relations/power-outage-notifications/power-outage-maintainence-announcement', 'ข้อมูลสาธารณะของรัฐวิสาหกิจ'],
    ['Google News RSS (เหตุการณ์)', 'สำนักข่าวต้นทาง', 'พาดหัวข่าวอุบัติเหตุ ชุมนุม งานใหญ่ ปิดถนน ไฟดับ ขนส่งขัดข้อง ให้ AI จำแนกและประเมินผลต่อการจราจร', 'https://news.google.com/', 'ใช้เฉพาะพาดหัวและลิงก์ไปต้นทาง'],
    ['NST Smart City CCTV', 'เทศบาลนครนครศรีธรรมราช', 'ทะเบียนกล้อง 222 ตัว + หน้าเล่นภาพสดของต้นทาง (ฝังในกรอบ)', 'https://nstcctv.nakhoncity.org/', 'ปลายทางสาธารณะของเทศบาล'],
    ['CCTV Streaming เทศบาลนครอุดรธานี', 'เทศบาลนครอุดรธานี', 'ทะเบียนกล้อง 36 ตัว + สตรีม HLS', 'https://www.udoncity.go.th/frontend/web/cctv/map', 'ปลายทางสาธารณะของเทศบาล'],
    ['CCTV เทศบาลนครเกาะสมุย', 'เทศบาลนครเกาะสมุย', 'ตำแหน่งกล้อง 24 จุด (ภาพเปิดที่ต้นทาง)', 'https://prj.smartsamui.com/samui_cctv/map.php', 'ข้อมูลสาธารณะของเทศบาล · ไม่ดึงภาพ (ตัวกลางของต้นทางรับการเชื่อมต่อได้จำกัด)'],
    ['Highway Traffic', 'กรมทางหลวง', 'จุดกล้องสำรวจปริมาณจราจร 204 จุด + สตรีม HLS', 'https://highwaytraffic.go.th/DOHWeb/Home.aspx', 'ข้อมูลสาธารณะของหน่วยงาน'],
    ['Zoodio', 'องค์การสวนสัตว์แห่งประเทศไทย', 'กล้องสดส่วนจัดแสดงสัตว์ สวนสัตว์เปิดเขาเขียว', 'https://www.zoodio.live/th/live-streaming', 'เล่นจากต้นทางโดยตรง'],
    ['YouTube (ฝังวิดีโอ)', 'The Real Samui Webcam · ถนนของประเทศไทย', 'กล้องสดเกาะสมุย', 'config/webcams.json', 'ฝังด้วยตัวเล่นของ YouTube · เนื้อหาเป็นของช่อง'],
    ['Longdo Traffic / iTIC / กรมทางหลวง', 'Longdo · มูลนิธิ iTIC · กรมทางหลวง', 'ทะเบียนและสตรีมกล้องจราจร', 'https://traffic.longdo.com/', 'ภาพเป็นของหน่วยงานเจ้าของกล้อง'],
    ['Google Gemini API', 'Google', 'สรุป วิเคราะห์ และตอบคำถามจากข้อมูลในระบบ', 'https://ai.google.dev/gemini-api/docs', 'ต้องมี API key (เก็บฝั่งเซิร์ฟเวอร์) · มีโควตาตามแผนการใช้งาน'],
    ['Cloud Firestore', 'Google Firebase (โครงการของเทศบาล)', 'เก็บบันทึกของผู้ช่วย AI ประวัติระดับน้ำ และการแจ้งเตือน', 'https://firebase.google.com/docs/firestore', 'สิทธิ์อ่าน/เขียนตาม firestore.rules'],
    ['YouTube channel feeds', 'Google / ช่องข่าวต้นทาง', 'วิดีโอข่าวล่าสุดของช่องข่าวไทย 10 ช่อง พร้อมภาพปก', 'config/news-feeds.json', 'feed ทางการของช่อง (Atom) · เนื้อหาเป็นของช่อง'],
    ['OpenStreetMap Nominatim · Valhalla (FOSSGIS)', 'OpenStreetMap Foundation · FOSSGIS e.V.', 'หาถนนที่ใกล้จุดรายงานน้ำท่วมและรูปเส้นถนน', 'https://operations.osmfoundation.org/policies/nominatim/', 'ODbL · ไม่เกิน 1 คำขอ/วินาที · ต้องระบุตัวตนของแอป'],
    ['RSS สำนักข่าว · Bing News · Google News', 'สำนักข่าวต้นทาง', 'พาดหัว ลิงก์ และภาพตัวอย่างของข่าวภัยพิบัติ รวมโพสต์สาธารณะบน Facebook · Instagram · TikTok · YouTube · Pantip · LINE TODAY · X ที่ Google News จัดทำดัชนี', 'config/news-feeds.json', 'แสดงพาดหัวและภาพตัวอย่างพร้อมลิงก์ไปต้นทาง · เนื้อหาเป็นของสำนักข่าว'],
];

$count = array_sum(array_map(fn($g) => count($g['items']), $groups));

if (($_GET['format'] ?? '') === 'json') {
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: public, max-age=300');
    echo json_encode([
        'title' => $SITE . ' — เอกสาร API และแหล่งข้อมูล',
        'compiledBy' => $COMPILER, 'updated' => $updated, 'baseUrl' => $base, 'endpointCount' => $count,
        'notes' => ['ปลายทางเป็น GET ตอบ JSON (UTF-8) ยกเว้นปลายทางภาพ/วิดีโอ และคำถามถึงผู้ช่วย AI ที่เป็น POST', 'ข้อมูลเป็นของหน่วยงานต้นทาง ไม่ใช่ประกาศเตือนภัยทางการ', 'กรุณาแคชผลลัพธ์ตามหัวตอบ Cache-Control'],
        'groups' => array_map(fn($g) => ['id' => $g['id'], 'title' => $g['title'], 'intro' => $g['intro'],
            'endpoints' => array_map(fn($e) => ['method' => $e[0], 'path' => $e[1], 'summary' => $e[2], 'params' => (object) $e[3], 'cache' => $e[4], 'upstream' => $e[5],
                'example' => $e[6] !== '' ? $base . $e[6] : null], $g['items'])], $groups),
        'sources' => array_map(fn($s) => ['name' => $s[0], 'owner' => $s[1], 'usedFor' => $s[2], 'url' => preg_match('#^https?://#', $s[3]) ? $s[3] : $base . $s[3], 'terms' => $s[4]], $sources),
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
    exit;
}

$e = fn(string $s): string => htmlspecialchars($s, ENT_QUOTES, 'UTF-8');
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: public, max-age=300');
?><!DOCTYPE html>
<html lang="th">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>เอกสาร API — <?= $e($SITE) ?></title>
<meta name="description" content="รายการ API และแหล่งข้อมูลทั้งหมดของ <?= $e($SITE) ?> ศูนย์กล้องและสถานการณ์น้ำ รวบรวมโดย wasurat dev">
<meta name="author" content="<?= $e($COMPILER) ?>">
<base href="<?= $e($dir === '' ? '/' : $dir . '/') ?>">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>
:root { --bg: #070b14; --panel: #0d1422; --panel-2: #121b2c; --line: rgba(148,163,184,.16); --fg: #e7edf6; --fg-2: #aeb9ca; --fg-3: #7a879b; --accent: #38bdf8; --ok: #22c55e;
    --font: 'IBM Plex Sans Thai','Inter',system-ui,sans-serif; --mono: 'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace; color-scheme: dark; }
* { box-sizing: border-box; }
html { scroll-behavior: smooth; scroll-padding-top: 72px; }
body { margin: 0; background: var(--bg); color: var(--fg); font: 15px/1.65 var(--font); }
a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; }
a:focus-visible, button:focus-visible, summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 4px; }
code { font: 13px var(--mono); }
.top { position: sticky; top: 0; z-index: 10; display: flex; align-items: center; gap: 14px; padding: 12px 20px; background: rgba(7,11,20,.92); backdrop-filter: blur(8px); border-bottom: 1px solid var(--line); }
.top strong { font-size: 15px; }
.top nav { margin-left: auto; display: flex; gap: 16px; font-size: 14px; }
.wrap { display: grid; grid-template-columns: 240px minmax(0, 1fr); gap: 32px; max-width: 1180px; margin: 0 auto; padding: 28px 20px 64px; }
.toc { position: sticky; top: 76px; align-self: start; max-height: calc(100vh - 96px); overflow-y: auto; font-size: 14px; }
.toc h2 { margin: 0 0 8px; font-size: 12px; font-weight: 600; letter-spacing: .04em; color: var(--fg-3); text-transform: uppercase; }
.toc ol { list-style: none; margin: 0 0 18px; padding: 0; }
.toc li a { display: flex; justify-content: space-between; gap: 8px; padding: 5px 8px; border-radius: 6px; color: var(--fg-2); }
.toc li a:hover { background: rgba(255,255,255,.05); color: var(--fg); text-decoration: none; }
.toc li a span { color: var(--fg-3); font: 12px var(--mono); }
h1 { margin: 0 0 6px; font-size: 30px; font-weight: 600; line-height: 1.25; text-wrap: balance; }
.lede { margin: 0 0 18px; color: var(--fg-2); max-width: 66ch; }
.meta { display: flex; flex-wrap: wrap; gap: 8px 10px; margin: 0 0 28px; padding: 0; list-style: none; font-size: 13.5px; }
.meta li { padding: 5px 12px; border: 1px solid var(--line); border-radius: 999px; background: var(--panel); color: var(--fg-2); }
.meta li b { color: var(--fg); font-weight: 600; }
.meta li.by { border-color: rgba(56,189,248,.45); background: rgba(56,189,248,.1); }
section { margin: 0 0 40px; }
h2.sec { margin: 0 0 6px; font-size: 20px; font-weight: 600; }
.intro { margin: 0 0 14px; color: var(--fg-2); font-size: 14px; max-width: 78ch; }
.notes { margin: 0 0 36px; padding: 16px 18px 16px 34px; border: 1px solid var(--line); border-radius: 12px; background: var(--panel); color: var(--fg-2); font-size: 14px; }
.notes li + li { margin-top: 4px; }
.ep { border: 1px solid var(--line); border-radius: 12px; background: var(--panel); margin: 0 0 10px; overflow: hidden; }
.ep > summary { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 4px 12px; align-items: baseline; padding: 12px 16px; cursor: pointer; list-style: none; }
.ep > summary::-webkit-details-marker { display: none; }
.ep > summary:hover { background: rgba(255,255,255,.03); }
.m { font: 600 11px var(--mono); color: #052e16; background: var(--ok); padding: 2px 7px; border-radius: 5px; }
.m.post { background: #f59e0b; color: #451a03; }
.path { font: 500 13.5px var(--mono); color: var(--fg); overflow-wrap: anywhere; }
.sum { grid-column: 2; color: var(--fg-2); font-size: 14px; }
.body { padding: 4px 16px 16px; border-top: 1px solid var(--line); }
dl { display: grid; grid-template-columns: minmax(120px, max-content) minmax(0, 1fr); gap: 6px 16px; margin: 12px 0; font-size: 14px; }
dt { color: var(--fg-3); }
dd { margin: 0; color: var(--fg-2); }
table { width: 100%; border-collapse: collapse; font-size: 14px; }
th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--line); vertical-align: top; }
th { font-weight: 600; color: var(--fg-3); font-size: 12.5px; }
td code { color: var(--fg); }
.try { display: inline-flex; align-items: center; gap: 6px; margin-top: 6px; padding: 7px 12px; border: 1px solid rgba(56,189,248,.45); border-radius: 8px; font-size: 13.5px; }
.try:hover { background: rgba(56,189,248,.1); text-decoration: none; }
.url { display: block; margin-top: 8px; padding: 8px 10px; border-radius: 8px; background: #050912; border: 1px solid var(--line); color: var(--fg-2); font: 12.5px var(--mono); overflow-x: auto; white-space: nowrap; }
.srcs td:first-child { font-weight: 500; color: var(--fg); min-width: 170px; }
.srcs td { color: var(--fg-2); }
.table-scroll { overflow-x: auto; border: 1px solid var(--line); border-radius: 12px; background: var(--panel); }
footer { max-width: 1180px; margin: 0 auto; padding: 20px; border-top: 1px solid var(--line); color: var(--fg-3); font-size: 13.5px; }
@media (max-width: 860px) {
    .wrap { grid-template-columns: minmax(0, 1fr); gap: 8px; padding-top: 20px; }
    .toc { position: static; max-height: none; }
    .toc ol { display: flex; flex-wrap: wrap; gap: 6px; }
    .toc li a { border: 1px solid var(--line); }
    h1 { font-size: 24px; }
    .top nav a:not(:first-child) { display: none; }
    dl { grid-template-columns: minmax(0, 1fr); gap: 2px; }
    dt { margin-top: 8px; }
}
@media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } }
</style>
</head>
<body>
<header class="top">
    <strong><?= $e($SITE) ?> · เอกสาร API</strong>
    <nav aria-label="ลิงก์หลัก">
        <a href="./">แผนที่</a>
        <a href="dashboard">แดชบอร์ด</a>
        <a href="api-docs.json">JSON</a>
    </nav>
</header>

<div class="wrap">
    <aside class="toc" aria-label="สารบัญ">
        <h2>ปลายทาง</h2>
        <ol>
            <?php foreach ($groups as $g): ?>
            <li><a href="#<?= $e($g['id']) ?>"><?= $e(preg_replace('/\s*\(.*$/u', '', $g['title'])) ?> <span><?= count($g['items']) ?></span></a></li>
            <?php endforeach; ?>
        </ol>
        <h2>อ้างอิง</h2>
        <ol>
            <li><a href="#sources">แหล่งข้อมูลต้นทาง <span><?= count($sources) ?></span></a></li>
        </ol>
    </aside>

    <main>
        <h1>เอกสาร API และแหล่งข้อมูลทั้งหมด</h1>
        <p class="lede">ปลายทางข้อมูลทุกตัวที่หน้าแผนที่และแดชบอร์ดของ <?= $e($SITE) ?> ใช้ พร้อมพารามิเตอร์ รอบแคช แหล่งข้อมูลต้นทาง และลิงก์ลองเรียกจริง</p>
        <ul class="meta">
            <li class="by">รวบรวมโดย <b><?= $e($COMPILER) ?></b></li>
            <li><b><?= $count ?></b> ปลายทาง · <b><?= count($sources) ?></b> แหล่งข้อมูล</li>
            <li>ปรับปรุงล่าสุด <b><?= $e($updated) ?></b></li>
            <li>Base URL <code><?= $e($base) ?></code></li>
        </ul>

        <ul class="notes">
            <li>ปลายทางใช้ <code>GET</code> ตอบ <code>application/json; charset=utf-8</code> ยกเว้นปลายทางภาพและวิดีโอของกล้อง และคำถามถึงผู้ช่วย AI ที่ใช้ <code>POST</code></li>
            <li>ข้อมูลเป็นของหน่วยงานต้นทาง ระบบนี้นำมาจัดรูปแบบและแคช <b>ไม่ใช่ประกาศเตือนภัยทางการ</b> ตรวจเวลาของข้อมูล (<code>fetchedAt</code>, <code>measured_at</code>) และ <code>stale</code> ก่อนนำไปแสดง</li>
            <li>ค่า <code>null</code> หมายถึงไม่มีค่า ห้ามแปลงเป็น 0 · พื้นที่ที่ไม่มีจุดวัดไม่ได้แปลว่าไม่มีน้ำ</li>
            <li>แคชผลลัพธ์ตามหัวตอบ <code>Cache-Control</code> เรียกปลายทางเดิมถี่กว่ารอบแคชจะได้ผลเดิม</li>
            <li>ถ้านำข้อมูลไปใช้ต่อ ให้เครดิตแหล่งข้อมูลต้นทางตามตาราง <a href="#sources">แหล่งข้อมูลต้นทาง</a></li>
        </ul>

        <?php foreach ($groups as $g): ?>
        <section id="<?= $e($g['id']) ?>">
            <h2 class="sec"><?= $e($g['title']) ?></h2>
            <p class="intro"><?= $e($g['intro']) ?></p>
            <?php foreach ($g['items'] as $item): [$method, $path, $summary, $params, $cache, $upstream, $example] = $item; ?>
            <details class="ep">
                <summary><span class="m<?= $method === 'POST' ? ' post' : '' ?>"><?= $e($method) ?></span><span class="path">/<?= $e($path) ?></span><span class="sum"><?= $e($summary) ?></span></summary>
                <div class="body">
                    <dl>
                        <dt>แคช</dt><dd><?= $e($cache) ?></dd>
                        <dt>ต้นทาง</dt><dd><?= $e($upstream) ?></dd>
                    </dl>
                    <?php if ($params): ?>
                    <table>
                        <thead><tr><th scope="col">พารามิเตอร์</th><th scope="col">ความหมาย</th></tr></thead>
                        <tbody>
                        <?php foreach ($params as $name => $meaning): ?>
                            <tr><td><code><?= $e($name) ?></code></td><td><?= $e($meaning) ?></td></tr>
                        <?php endforeach; ?>
                        </tbody>
                    </table>
                    <?php endif; ?>
                    <?php if ($example !== ''): ?>
                    <code class="url"><?= $e($base . $example) ?></code>
                    <a class="try" href="<?= $e($example) ?>" target="_blank" rel="noopener">ลองเรียก <span aria-hidden="true">↗</span></a>
                    <?php else: ?>
                    <p class="intro" style="margin:10px 0 0"><?= $e($item[7] ?? 'ตอบเป็นภาพหรือวิดีโอ ใช้รหัสกล้องจากทะเบียนกล้องด้านบน') ?></p>
                    <?php endif; ?>
                </div>
            </details>
            <?php endforeach; ?>
        </section>
        <?php endforeach; ?>

        <section id="sources">
            <h2 class="sec">แหล่งข้อมูลต้นทาง</h2>
            <p class="intro">API และชุดข้อมูลที่ระบบนี้ดึงมาใช้ พร้อมลิงก์ไปยังเอกสารหรือหน้าแหล่งข้อมูลของเจ้าของข้อมูล</p>
            <div class="table-scroll">
            <table class="srcs">
                <thead><tr><th scope="col">แหล่งข้อมูล</th><th scope="col">เจ้าของ</th><th scope="col">ใช้ทำอะไร</th><th scope="col">เงื่อนไขโดยย่อ</th></tr></thead>
                <tbody>
                <?php foreach ($sources as [$name, $owner, $used, $url, $terms]): ?>
                    <tr><td><a href="<?= $e($url) ?>"<?= preg_match('#^https?://#', $url) ? ' target="_blank" rel="noopener"' : '' ?>><?= $e($name) ?></a></td><td><?= $e($owner) ?></td><td><?= $e($used) ?></td><td><?= $e($terms) ?></td></tr>
                <?php endforeach; ?>
                </tbody>
            </table>
            </div>
        </section>
    </main>
</div>

<footer>
    เอกสารนี้รวบรวมโดย <b><?= $e($COMPILER) ?></b> · <?= $e($SITE) ?> ศูนย์ตรวจจับระดับน้ำ เทศบาลเมืองปทุมธานี · ข้อมูลและภาพเป็นของหน่วยงานต้นทาง
</footer>
</body>
</html>
