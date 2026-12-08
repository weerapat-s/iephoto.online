<?php
/**
 * แดชบอร์ดศูนย์ควบคุม (/dashboard) — ภาพรวมทุกชั้นข้อมูลของระบบ และงานจัดการของผู้ดูแล
 * ข้อมูลทั้งหมดมาจาก api/dashboard.php (สรุปจากแคชของระบบ) · api/report.php (รายงานจากผู้ใช้) · การจัดการใช้เซสชันผู้ดูแล (api/admin-auth.php)
 * แดชบอร์ดสถานีวัดระดับน้ำเดิมย้ายไปที่ /stations
 */
require_once __DIR__ . '/includes/site.php';
$site = siteConfig();
$siteName = htmlspecialchars($site['name'], ENT_QUOTES);
$base = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/')), '/') . '/';
function dash_v(string $path): string { $f = __DIR__ . '/' . $path; return $path . '?v=' . (is_file($f) ? filemtime($f) : '0'); }
?><!DOCTYPE html>
<html lang="th">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
    <base href="<?= htmlspecialchars($base, ENT_QUOTES) ?>">
    <title>ศูนย์ควบคุม · <?= $siteName ?></title>
    <meta name="theme-color" content="#070b14">
    <meta name="robots" content="noindex">
    <link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🛰️</text></svg>">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600;700&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css" integrity="sha512-DTOQO9RWCH3ppGqcWaEA1BIZOC6xxalwEsw9c2QQeAIftl+Vegovlnee1c9QX4TctnWMn13TZye+giMm8e2LwA==" crossorigin="anonymous" referrerpolicy="no-referrer">
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css">
    <link rel="stylesheet" href="<?= dash_v('assets/css/control-center.css') ?>">
</head>
<body class="dash">
<a class="dash-skip" href="#dashMain">ข้ามไปเนื้อหา</a>
<header class="dash-top">
    <a class="dash-brand" href="./" title="กลับไปที่แผนที่">
        <span class="dash-mark"><i class="fa-solid fa-satellite-dish"></i></span>
        <span><strong>ศูนย์ควบคุม</strong><small><?= $siteName ?></small></span>
    </a>
    <div class="dash-live" id="dashLive" title="ข้อมูลรวมจากแคชของระบบ อัปเดตเองทุก 60 วินาที"><span class="dot"></span><span id="dashAt">กำลังโหลด…</span></div>
    <nav class="dash-links">
        <a href="./" class="dash-btn"><i class="fa-solid fa-map-location-dot"></i><span>แผนที่</span></a>
        <a href="stations" class="dash-btn"><i class="fa-solid fa-water"></i><span>สถานีวัดน้ำ (เดิม)</span></a>
        <a href="api-docs" class="dash-btn"><i class="fa-solid fa-book-open"></i><span>API</span></a>
        <button type="button" class="dash-btn dash-admin" id="dashAdmin"><i class="fa-solid fa-lock"></i><span>ผู้ดูแล</span></button>
    </nav>
</header>

<div class="dash-shell">
    <nav class="dash-nav" aria-label="หมวดของแดชบอร์ด">
        <button type="button" data-tab="overview" aria-pressed="true"><i class="fa-solid fa-gauge-high"></i><span>ภาพรวม</span></button>
        <button type="button" data-tab="events" aria-pressed="false"><i class="fa-solid fa-car-burst"></i><span>เหตุการณ์</span><b id="navEvents"></b></button>
        <button type="button" data-tab="reports" aria-pressed="false"><i class="fa-solid fa-bullhorn"></i><span>รายงานประชาชน</span><b id="navReports"></b></button>
        <button type="button" data-tab="sources" aria-pressed="false"><i class="fa-solid fa-server"></i><span>แหล่งข้อมูล</span><b id="navSources"></b></button>
        <button type="button" data-tab="settings" aria-pressed="false"><i class="fa-solid fa-sliders"></i><span>ตั้งค่า</span></button>
    </nav>

    <main class="dash-main" id="dashMain">
        <!-- ภาพรวม -->
        <section class="dash-tab" data-panel="overview">
            <div id="dashBanner"></div>
            <div class="kpi-grid" id="kpiGrid" aria-live="polite"></div>
            <div class="dash-cols">
                <article class="dash-card dash-wide">
                    <header><h2><i class="fa-solid fa-chart-column"></i> เหตุการณ์ใหม่ต่อชั่วโมง (48 ชม.)</h2><small>ตามเวลาที่ระบบเห็นครั้งแรก · แยกประเภท</small></header>
                    <div id="chartHourly" class="chart-box"></div>
                </article>
                <article class="dash-card">
                    <header><h2><i class="fa-solid fa-triangle-exclamation"></i> เหตุเสี่ยงรถติดสูงสุดตอนนี้</h2><a href="./#topic=events">ดูบนแผนที่</a></header>
                    <ul class="dash-list" id="topEvents"></ul>
                </article>
                <article class="dash-card">
                    <header><h2><i class="fa-solid fa-road-circle-exclamation"></i> เหตุบนถนนแยกประเภท</h2><small>Longdo Traffic · iTIC</small></header>
                    <div id="chartIncidents" class="bars"></div>
                </article>
                <article class="dash-card">
                    <header><h2><i class="fa-solid fa-water"></i> ระดับน้ำ ปภ. แยกสถานะ</h2><small>ทั่วประเทศ</small></header>
                    <div id="chartDdpm" class="bars"></div>
                </article>
                <article class="dash-card">
                    <header><h2><i class="fa-solid fa-bolt"></i> กำลังผลิตไฟฟ้าวันนี้</h2><small>กฟผ.</small></header>
                    <div id="chartPower" class="chart-box"></div>
                </article>
                <article class="dash-card">
                    <header><h2><i class="fa-solid fa-fire"></i> จุดความร้อน 24 ชม. แยกประเทศ</h2><small>NASA FIRMS</small></header>
                    <div id="chartFires" class="bars"></div>
                </article>
                <article class="dash-card">
                    <header><h2><i class="fa-solid fa-smog"></i> PM2.5 สูงสุดในเมืองเพื่อนบ้าน</h2><small>แบบจำลอง CAMS</small></header>
                    <div id="chartAq" class="bars"></div>
                </article>
            </div>
        </section>

        <!-- เหตุการณ์ -->
        <section class="dash-tab" data-panel="events" hidden>
            <article class="dash-card">
                <header><h2><i class="fa-solid fa-box-archive"></i> คลังเหตุการณ์ที่ระบบบันทึกเอง</h2><small id="evCount"></small></header>
                <div class="dash-filters">
                    <label class="dash-search"><i class="fa-solid fa-magnifying-glass"></i><input type="search" id="evQ" placeholder="ค้นหัวข้อ สถานที่ ถนน จังหวัด" autocomplete="off"></label>
                    <select id="evCat" aria-label="ประเภท"><option value="">ทุกประเภท</option></select>
                    <select id="evLevel" aria-label="ระดับ"><option value="">ทุกระดับ</option><option value="high">เสี่ยงรถติดสูง</option><option value="medium">ปานกลาง</option><option value="low">ต่ำ</option></select>
                    <select id="evDays" aria-label="ช่วงเวลา"><option value="1">24 ชม.</option><option value="3">3 วัน</option><option value="7" selected>7 วัน</option><option value="30">30 วัน</option></select>
                    <label class="dash-check"><input type="checkbox" id="evHidden"> แสดงที่ซ่อน</label>
                </div>
                <div class="dash-table-wrap"><table class="dash-table" id="evTable"><thead><tr><th>เห็นครั้งแรก</th><th>ประเภท</th><th>เหตุการณ์</th><th>โอกาสรถติด</th><th>ที่มา</th><th>จัดการ</th></tr></thead><tbody></tbody></table></div>
                <p class="dash-note" id="evNote"></p>
            </article>
            <article class="dash-card" id="manualCard">
                <header><h2><i class="fa-solid fa-circle-plus"></i> เพิ่มเหตุการณ์จากหน่วยงาน</h2><small>ผู้ดูแลเท่านั้น · ขึ้นแผนที่ในรอบอัปเดตถัดไป (≤ 5 นาที)</small></header>
                <form class="dash-form" id="manualForm">
                    <div class="form-row">
                        <label>ประเภท<select name="cat" id="mCat"></select></label>
                        <label class="grow">หัวข้อ<input name="title" maxlength="160" required placeholder="เช่น ปิดการจราจรถนนพระราม 4 ขาออก ช่วงแยกคลองเตย"></label>
                    </div>
                    <div class="form-row">
                        <label class="grow">สถานที่<input name="place" maxlength="80" placeholder="เช่น แยกคลองเตย"></label>
                        <label>ขนาด<select name="scale"><option value="1">เล็ก</option><option value="2" selected>ปานกลาง</option><option value="3">ใหญ่</option><option value="4">ใหญ่มาก</option></select></label>
                        <label>แสดงนาน<select name="hours"><option value="2">2 ชม.</option><option value="6" selected>6 ชม.</option><option value="12">12 ชม.</option><option value="24">1 วัน</option><option value="72">3 วัน</option><option value="168">7 วัน</option></select></label>
                    </div>
                    <div class="form-row">
                        <label>ละติจูด<input name="lat" id="mLat" inputmode="decimal" required placeholder="แตะแผนที่ด้านล่าง"></label>
                        <label>ลองจิจูด<input name="lng" id="mLng" inputmode="decimal" required></label>
                        <label class="grow">หมายเหตุ<input name="note" maxlength="200" placeholder="แหล่งที่มา/รายละเอียดสั้น ๆ"></label>
                    </div>
                    <div class="pick-map" id="pickMap" aria-label="แตะเพื่อเลือกตำแหน่ง"></div>
                    <div class="form-actions"><button type="submit" class="dash-btn dash-primary"><i class="fa-solid fa-floppy-disk"></i> บันทึกเหตุการณ์</button><span class="dash-msg" id="manualMsg"></span></div>
                </form>
                <ul class="dash-list" id="manualList"></ul>
            </article>
        </section>

        <!-- รายงานจากประชาชน -->
        <section class="dash-tab" data-panel="reports" hidden>
            <div class="dash-cols">
                <article class="dash-card dash-wide">
                    <header><h2><i class="fa-solid fa-house-flood-water"></i> รายงานน้ำท่วมจากผู้ใช้เว็บนี้ (24 ชม.)</h2><small id="repCount"></small></header>
                    <div class="dash-table-wrap"><table class="dash-table" id="repTable"><thead><tr><th>เวลา</th><th>ระดับน้ำ</th><th>รถผ่าน</th><th>ถนน/หมายเหตุ</th><th>ยืนยัน</th><th>จัดการ</th></tr></thead><tbody></tbody></table></div>
                </article>
                <article class="dash-card dash-wide">
                    <header><h2><i class="fa-solid fa-people-roof"></i> ศูนย์พักพิงที่ผู้ใช้เพิ่ม</h2><small id="shCount"></small></header>
                    <div class="dash-table-wrap"><table class="dash-table" id="shTable"><thead><tr><th>ชื่อ</th><th>รองรับ</th><th>โทร</th><th>เพิ่มเมื่อ</th><th>จัดการ</th></tr></thead><tbody></tbody></table></div>
                    <p class="dash-note">ปิดรายงาน = ไม่แสดงบนแผนที่ (ข้อมูลยังอยู่จนหมดอายุ 24 ชม.) · ลบศูนย์พักพิง = ลบรายการนั้นออกจากระบบ ย้อนกลับไม่ได้</p>
                </article>
            </div>
        </section>

        <!-- แหล่งข้อมูล -->
        <section class="dash-tab" data-panel="sources" hidden>
            <div class="kpi-grid kpi-small" id="svcGrid"></div>
            <article class="dash-card">
                <header><h2><i class="fa-solid fa-heart-pulse"></i> สุขภาพแหล่งข้อมูล</h2><small>อายุของแคชเทียบรอบอัปเดต · แคชสร้างเมื่อมีคนเปิดชั้นนั้น</small></header>
                <div class="dash-table-wrap"><table class="dash-table" id="srcTable"><thead><tr><th>แหล่ง</th><th>สถานะ</th><th>อัปเดตล่าสุด</th><th>รอบที่ควรเป็น</th><th>ขนาด</th><th>ปลายทาง</th><th>จัดการ</th></tr></thead><tbody></tbody></table></div>
                <p class="dash-note">"ดึงใหม่" = ลบแคชของแหล่งนั้น คำขอถัดไปของชั้นนั้นจะดึงจากต้นทางทันที (ไม่แตะรายงานของผู้ใช้ คลังเหตุการณ์ และค่าของผู้ดูแล)</p>
            </article>
        </section>

        <!-- ตั้งค่า -->
        <section class="dash-tab" data-panel="settings" hidden>
            <article class="dash-card" id="adminState"></article>
            <article class="dash-card">
                <header><h2><i class="fa-solid fa-bullhorn"></i> ประกาศบนหน้าแผนที่</h2><small>แถบประกาศด้านบนของแผนที่สำหรับผู้เข้าชมทุกคน</small></header>
                <form class="dash-form" id="annForm">
                    <label class="grow">ข้อความ<textarea name="text" maxlength="280" rows="2" placeholder="เช่น ฝนตกหนักกรุงเทพฯ ฝั่งตะวันออก หลีกเลี่ยงถนนร่มเกล้าช่วงเย็น"></textarea></label>
                    <div class="form-row">
                        <label>ระดับ<select name="level"><option value="info">แจ้งทั่วไป</option><option value="warn">เฝ้าระวัง</option><option value="danger">อันตราย</option></select></label>
                        <label>แสดงนาน<select name="hours"><option value="3">3 ชม.</option><option value="12">12 ชม.</option><option value="24" selected>1 วัน</option><option value="72">3 วัน</option><option value="168">7 วัน</option></select></label>
                    </div>
                    <div class="form-actions"><button type="submit" class="dash-btn dash-primary"><i class="fa-solid fa-paper-plane"></i> เผยแพร่ประกาศ</button>
                        <button type="button" class="dash-btn" id="annClear"><i class="fa-solid fa-eraser"></i> ยกเลิกประกาศ</button><span class="dash-msg" id="annMsg"></span></div>
                </form>
            </article>
            <article class="dash-card">
                <header><h2><i class="fa-solid fa-layer-group"></i> ระบบ</h2></header>
                <form class="dash-form" id="sysForm">
                    <div class="form-row">
                        <label class="grow">ชุดชั้นข้อมูลตั้งต้นของผู้เข้าชมใหม่<select name="defaultPreset" id="sysPreset">
                            <option value="">ตามค่าเดิมของระบบ (สถานการณ์ตอนนี้)</option><option value="now">สถานการณ์ตอนนี้</option><option value="hazard">ภัยพิบัติ</option><option value="reports">รับแจ้งเหตุ</option>
                            <option value="cameras">กล้องอย่างเดียว</option><option value="travel">เดินทาง</option><option value="help">ที่พัก · ที่จอด</option><option value="river">แม่น้ำ · เขื่อน</option>
                            <option value="region">ภูมิภาคลุ่มน้ำโขง</option><option value="rain">ฝน/พายุ/ลม</option><option value="news">ข่าว</option><option value="risk">พื้นที่เสี่ยง</option><option value="safe">ประหยัดเครื่อง</option></select></label>
                    </div>
                    <label class="dash-check"><input type="checkbox" name="aiSearch" id="sysAi"> ให้ AI ค้นข่าวใหม่เมื่อผู้ใช้ค้นหาเหตุแล้วในคลังมีไม่พอ (ปิด = ค้นเฉพาะในคลัง ประหยัดโควตา AI)</label>
                    <div class="form-actions"><button type="submit" class="dash-btn dash-primary"><i class="fa-solid fa-floppy-disk"></i> บันทึก</button><span class="dash-msg" id="sysMsg"></span></div>
                </form>
            </article>
        </section>
    </main>
</div>

<div class="dash-toast" id="dashToast" role="status" hidden></div>
<script src="https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js"></script>
<script src="<?= dash_v('assets/js/admin-auth.js') ?>"></script>
<script src="<?= dash_v('assets/js/dashboard.js') ?>"></script>
</body>
</html>
