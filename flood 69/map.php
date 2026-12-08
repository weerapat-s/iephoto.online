<?php
/**
 * ศูนย์เฝ้าระวังภัยพิบัติ — แผนที่เดียวรวมกล้อง น้ำท่วม ฝน พายุ แผ่นดินไหว อุณหภูมิ เขื่อน เหตุบนถนน และข่าว (Camera Hub)
 * ชื่อเว็บและค่าตั้ง (Google Maps key, Windy) อยู่ใน config/site.json
 * หน้าแผนที่เต็มจอ: แถบหัวข้อซ้าย + ลิ้นชักรายการ + แผงกล้องขวา (มือถือ: แผ่นเลื่อนล่าง)
 * ข้อมูลทั้งหมดมาจาก API เดิมของระบบ (api/*.php) — หน้านี้ไม่มีข้อมูลฝังไว้
 */
require_once __DIR__ . '/includes/site.php';
require_once __DIR__ . '/includes/admin-settings.php';
$site = siteConfig();
$adminSet = adminSettings();   // ประกาศบนแผนที่ · ชุดชั้นข้อมูลตั้งต้น (ตั้งที่ /dashboard)
$siteName = htmlspecialchars($site['name'], ENT_QUOTES);
$base = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/')), '/') . '/';
function asset_v(string $path): string {
    $file = __DIR__ . '/' . $path;
    return $path . '?v=' . (is_file($file) ? filemtime($file) : '0');
}
?><!DOCTYPE html>
<html lang="th">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
    <base href="<?= htmlspecialchars($base, ENT_QUOTES) ?>">
    <title><?= $siteName ?> · <?= htmlspecialchars($site['tagline'], ENT_QUOTES) ?></title>
    <meta name="description" content="แผนที่เฝ้าระวังภัยพิบัติของไทยและประเทศรอบข้าง: น้ำท่วม ฝน พายุ แผ่นดินไหว อุณหภูมิ น้ำในเขื่อน เหตุบนถนน ข่าว และกล้อง CCTV กว่า 1,300 จุด อัปเดตอัตโนมัติ">
    <meta name="theme-color" content="#070b14">
    <link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🌊</text></svg>">

    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600;700&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css" integrity="sha512-DTOQO9RWCH3ppGqcWaEA1BIZOC6xxalwEsw9c2QQeAIftl+Vegovlnee1c9QX4TctnWMn13TZye+giMm8e2LwA==" crossorigin="anonymous" referrerpolicy="no-referrer">
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css">
    <link rel="stylesheet" href="<?= asset_v('assets/css/hub.css') ?>">
</head>
<body class="hub" data-topic="cameras">
<!-- สัญลักษณ์ของเว็บ (ใช้ด้วย <svg class="ic"><use href="#ic-…"></use></svg> ทั้งในรายการชั้นข้อมูล แผงด้านข้าง และหมุดบนแผนที่) — สีตาม currentColor -->
<svg class="ic-sprite" width="0" height="0" aria-hidden="true" focusable="false">
    <symbol id="ic-pump" viewBox="0 0 24 24"><path fill="currentColor" fill-rule="evenodd" d="M9 7.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13Zm0 4.3a2.2 2.2 0 1 1 0 4.4a2.2 2.2 0 0 1 0-4.4Z"/><path fill="currentColor" d="M9 7.5h9.4v3.8H9zM18 6h2.6c.3 0 .6.3.6.6v5.6c0 .3-.3.6-.6.6H18zM3.6 21h10.8a1 1 0 0 1 0 2H3.6a1 1 0 0 1 0-2ZM19.4 15c-1 1.4-1.7 2.4-1.7 3.3a1.7 1.7 0 0 0 3.4 0c0-.9-.7-1.9-1.7-3.3Z"/></symbol>
    <symbol id="ic-gate" viewBox="0 0 24 24"><path fill="currentColor" d="M2.8 2.5h18.4c.4 0 .8.4.8.8V22h-3.2V5.1H5.2V22H2V3.3c0-.4.4-.8.8-.8ZM11 5h2v2.2h-2zM7.3 7h9.4c.4 0 .7.3.7.7v5.2c0 .4-.3.7-.7.7H7.3a.7.7 0 0 1-.7-.7V7.7c0-.4.3-.7.7-.7Z"/><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M6.4 18.2c1 0 1.3-1 2.3-1s1.3 1 2.3 1 1.3-1 2.3-1 1.3 1 2.3 1 1.3-1 2.3-1"/></symbol>
    <symbol id="ic-dyke" viewBox="0 0 24 24"><path fill="currentColor" d="M10 4.5h5.5v4.6H10zm6.5 0H22v4.6h-5.5zM10 10.1h2.5v4.6H10zm3.5 0h5v4.6h-5zm6 0H22v4.6h-2.5zM10 15.7h5.5v4.8H10zm6.5 0H22v4.8h-5.5zM1.8 21.3h20.4a.85.85 0 0 1 0 1.7H1.8a.85.85 0 0 1 0-1.7Z"/><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M1.6 12.6c.9 0 1.3-.9 2.2-.9s1.3.9 2.2.9 1.3-.9 2.2-.9M1.6 17c.9 0 1.3-.9 2.2-.9s1.3.9 2.2.9 1.3-.9 2.2-.9"/></symbol>
    <symbol id="ic-tunnel" viewBox="0 0 24 24"><path fill="currentColor" d="M2 22V12a10 10 0 0 1 20 0v10h-4.2v-9.6a5.8 5.8 0 0 0-11.6 0V22Z"/><path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" d="M8 16.6c1 0 1.3-.9 2-.9s1 .9 2 .9 1.3-.9 2-.9 1 .9 2 .9M8 20.2c1 0 1.3-.9 2-.9s1 .9 2 .9 1.3-.9 2-.9 1 .9 2 .9"/></symbol>
    <symbol id="ic-gauge" viewBox="0 0 24 24"><path fill="currentColor" d="M10.3 2h3.4c.4 0 .8.4.8.8v18.4c0 .4-.4.8-.8.8h-3.4a.8.8 0 0 1-.8-.8V2.8c0-.4.4-.8.8-.8Zm4.2 2.5h2.6a.8.8 0 0 1 0 1.6h-2.6zm0 4h1.6a.8.8 0 0 1 0 1.6h-1.6zm0 4h2.6a.8.8 0 0 1 0 1.6h-2.6z"/><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M1.6 17.6c.9 0 1.3-.9 2.2-.9s1.3.9 2.2.9 1.3-.9 2.2-.9M15.6 17.6c.9 0 1.3-.9 2.2-.9s1.3.9 2.2.9 1.3-.9 2.2-.9"/></symbol>
    <symbol id="ic-hex" viewBox="0 0 24 24"><path fill="currentColor" d="M8.4 6l3.29 1.9v3.8L8.4 13.6l-3.29-1.9V7.9z"/><path fill="currentColor" fill-opacity=".6" d="M15.6 6l3.29 1.9v3.8l-3.29 1.9-3.29-1.9V7.9z"/><path fill="currentColor" fill-opacity=".35" d="M12 12.3l3.29 1.9v3.8L12 19.9l-3.29-1.9v-3.8z"/></symbol>
    <symbol id="ic-pylon" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M10.5 2 6 22M13.5 2 18 22M10.5 2h3M3 6.5h18M5 10.5h14M3 6.5v2M21 6.5v2M5 10.5v2M19 10.5v2M8.3 12l8.5 5M15.7 12l-8.5 5M5 22h14"/></symbol>
</svg>

<a class="hub-skip" href="#hubDrawer">ข้ามไปที่รายการกล้อง</a>

<!-- แผนที่เต็มจอ -->
<div id="hubMap" class="hub-map" role="application" aria-label="แผนที่กล้องและสถานีวัดน้ำ"></div>
<p class="city-badge" id="cityBadge" role="status" hidden></p>
<!-- วิทยุสื่อสารจำลองของชั้น "เมืองเคลื่อนไหว" (features/city.js) -->
<section class="radio-panel" id="radioPanel" aria-labelledby="radioTitle" hidden>
    <header>
        <h2 id="radioTitle"><i class="fa-solid fa-walkie-talkie"></i> วิทยุสื่อสาร <em>จำลอง</em></h2>
        <button type="button" class="icon-btn" id="radioVoice" data-action="radio-voice" aria-pressed="false" title="อ่านข้อความวิทยุออกเสียง" aria-label="อ่านข้อความวิทยุออกเสียง"><i class="fa-solid fa-volume-high"></i></button>
        <button type="button" class="icon-btn" data-action="radio-collapse" title="ย่อ/ขยาย" aria-label="ย่อหรือขยายแผงวิทยุ"><i class="fa-solid fa-chevron-down"></i></button>
    </header>
    <div class="radio-unit" id="radioUnit" hidden></div>
    <ol class="radio-log" id="radioLog" aria-live="polite"></ol>
    <p class="radio-note">แตะรถฉุกเฉินบนแผนที่เพื่อเรียกวิทยุ สั่งงาน หรือติดตาม · ข้อความและรถทุกคันเป็นการจำลอง</p>
</section>

<!-- แถบบน -->
<header class="hub-top">
    <a class="hub-brand" href="./" title="หน้าแรก">
        <span class="hub-brand-mark"><i class="fa-solid fa-water"></i></span>
        <span class="hub-brand-text">
            <strong><?= $siteName ?></strong>
            <small><?= htmlspecialchars($site['tagline'], ENT_QUOTES) ?></small>
        </span>
    </a>

    <label class="hub-area" title="ย้ายแผนที่ไปยังพื้นที่">
        <i class="fa-solid fa-location-crosshairs" aria-hidden="true"></i>
        <span class="sr-only">พื้นที่</span>
        <select id="hubArea">
            <option value="metro">กทม. และปริมณฑล</option>
            <option value="pathum">ปทุมธานี</option>
            <option value="bangkok">กรุงเทพฯ</option>
            <option value="nonthaburi">นนทบุรี</option>
            <option value="chachoengsao">ฉะเชิงเทรา</option>
            <option value="basin">ลุ่มน้ำเจ้าพระยา</option>
            <option value="thailand">ทั้งประเทศ</option>
            <option value="asean">ไทยและประเทศรอบข้าง</option>
        </select>
    </label>

    <div class="hub-search" role="search">
        <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
        <input id="hubSearch" type="search" autocomplete="off" spellcheck="false"
               placeholder="ถาม AI หรือพิมพ์ชื่อเขต ถนน คลอง เช่น ลาดกระบังท่วมไหม" aria-label="ถาม AI หรือพิมพ์ชื่อเขต ถนน คลอง แล้วกด Enter">
        <kbd class="hub-kbd" aria-hidden="true">/</kbd>
        <button type="button" class="hub-search-clear" id="hubSearchClear" aria-label="ล้างคำค้น" hidden><i class="fa-solid fa-xmark"></i></button>
        <button type="button" class="hub-search-ai" id="hubSearchAi" aria-label="ถาม AI และพาไปยังจุดนั้นบนแผนที่" title="ถาม AI (Enter)"><i class="fa-solid fa-wand-magic-sparkles"></i><span>ถาม AI</span></button>
    </div>

    <div class="hub-top-right">
        <button type="button" class="hub-live" id="hubClock" title="ชั้นข้อมูลที่เปิดอยู่อัปเดตเองตามรอบของต้นทาง — กดเพื่อดึงข้อมูลล่าสุดเดี๋ยวนี้" aria-label="ดึงข้อมูลล่าสุดเดี๋ยวนี้">
            <span class="dot"></span><span class="t">--:--</span><small id="liveAge">อัปเดตอัตโนมัติ</small>
        </button>
        <a class="hub-top-btn" href="api-docs" title="เอกสาร API และแหล่งข้อมูลทั้งหมด"><i class="fa-solid fa-book-open"></i><span>API</span></a>
        <a class="hub-top-btn" href="dashboard" title="แดชบอร์ดศูนย์ควบคุม: ภาพรวมทุกชั้นข้อมูล จัดการเหตุการณ์ รายงาน ประกาศ และแหล่งข้อมูล"><i class="fa-solid fa-gauge-high"></i><span>แดชบอร์ด</span></a>
    </div>
</header>

<!-- ชุดชั้นข้อมูลสำเร็จรูป (preset) — เลือกชุด หรือเปิด/ปิดทีละชั้นเองได้ที่ปุ่มชั้นข้อมูล -->
<div class="hub-presets" id="presetBar" role="group" aria-label="ชุดชั้นข้อมูล"></div>
<!-- ประกาศจากผู้ดูแล (ตั้งที่ /dashboard) — ปิดได้ จำไว้ในเครื่องจนกว่าจะมีประกาศใหม่ -->
<div class="hub-announce" id="hubAnnounce" role="status" hidden></div>

<!-- ช่วงเวลาที่แสดง (timeline): ซ่อนเหตุการณ์ที่เก่ากว่าช่วงที่เลือก -->
<section class="time-pop" id="timePop" role="dialog" aria-modal="false" aria-labelledby="timeTitle" hidden>
    <header>
        <h2 id="timeTitle"><i class="fa-solid fa-clock-rotate-left"></i> ช่วงเวลาที่แสดง</h2>
        <button type="button" class="icon-btn" id="timeClose" aria-label="ปิด"><i class="fa-solid fa-xmark"></i></button>
    </header>
    <div class="time-bars" id="timeBars" aria-hidden="true"></div>
    <div class="time-axis" aria-hidden="true"><span>7 วันก่อน</span><span>3 วัน</span><span>24 ชม.</span><span>ตอนนี้</span></div>
    <div class="chip-row" id="timeStops" role="group" aria-label="เลือกช่วงเวลา"></div>
    <p class="panel-note" id="timeInfo" aria-live="polite"></p>
    <p class="panel-note">กรองเฉพาะเหตุการณ์ที่มีเวลา: ข่าว · รายงานของประชาชน · เรื่องร้องเรียน · ถนนน้ำท่วม · เหตุบนถนน · แผ่นดินไหว — ค่าที่วัดสด (ระดับน้ำ ฝน กล้อง เขื่อน) แสดงเสมอ</p>
</section>

<!-- เตือนฝนตกตอนนี้ (ใกล้จุดเฝ้าฝน / ทั่วประเทศ) — แตะเพื่อเปิดเรดาร์และฝนรายสถานีที่จุดนั้น -->
<div class="hub-alerts" id="hubAlerts">
    <div class="rain-alert quake-alert" id="quakeAlert" role="status" aria-live="polite" hidden>
        <button type="button" class="ra-main" id="quakeAlertGo" title="ดูแผ่นดินไหวบนแผนที่">
            <span class="ra-ico" aria-hidden="true"><i class="fa-solid fa-house-crack"></i></span>
            <span class="ra-txt"><strong id="quakeAlertTitle"></strong><small id="quakeAlertSub"></small></span>
        </button>
        <button type="button" class="ra-close" id="quakeAlertClose" aria-label="ปิดการเตือนแผ่นดินไหวครั้งนี้"><i class="fa-solid fa-xmark"></i></button>
    </div>
    <div class="rain-alert" id="rainAlert" role="status" aria-live="polite" hidden>
        <button type="button" class="ra-main" id="rainAlertGo" title="ดูฝนบนแผนที่">
            <span class="ra-ico" aria-hidden="true"><i class="fa-solid fa-cloud"></i><span class="ra-drops"><i></i><i></i><i></i><i></i></span></span>
            <span class="ra-txt"><strong id="rainAlertTitle"></strong><small id="rainAlertSub"></small></span>
        </button>
        <button type="button" class="ra-close" id="rainAlertClose" aria-label="ปิดการเตือนฝน 30 นาที"><i class="fa-solid fa-xmark"></i></button>
    </div>
</div>

<!-- แถบหัวข้อ (เดสก์ท็อป: ซ้าย · มือถือ: ล่าง) -->
<nav class="hub-rail" aria-label="หัวข้อ">
    <button type="button" class="rail-btn rail-ai" data-topic="ai" aria-controls="hubDrawer">
        <i class="fa-solid fa-wand-magic-sparkles"></i><span>ถาม AI</span>
    </button>
    <button type="button" class="rail-btn" data-topic="hazard" aria-controls="hubDrawer">
        <i class="fa-solid fa-house-crack"></i><span>ภัยพิบัติ</span>
    </button>
    <button type="button" class="rail-btn" data-topic="events" aria-controls="hubDrawer">
        <i class="fa-solid fa-traffic-light"></i><span>เหตุการณ์</span><b class="rail-badge alert" id="badgeEvents"></b>
    </button>
    <button type="button" class="rail-btn" data-topic="region" aria-controls="hubDrawer">
        <i class="fa-solid fa-earth-asia"></i><span>ภูมิภาค</span><b class="rail-badge alert" id="badgeRegion"></b>
    </button>
    <button type="button" class="rail-btn" data-topic="cameras" aria-controls="hubDrawer">
        <i class="fa-solid fa-video"></i><span>กล้อง</span><b class="rail-badge" id="badgeCameras"></b>
    </button>
    <button type="button" class="rail-btn" data-topic="watch" aria-controls="hubDrawer">
        <i class="fa-solid fa-table-cells-large"></i><span>ติดตาม</span><b class="rail-badge" id="badgeWatch"></b>
    </button>
    <button type="button" class="rail-btn" data-topic="own" aria-controls="hubDrawer">
        <i class="fa-solid fa-house-flood-water"></i><span>สถานีเรา</span><b class="rail-badge alert" id="badgeOwn"></b>
    </button>
    <button type="button" class="rail-btn" data-topic="water" aria-controls="hubDrawer">
        <i class="fa-solid fa-water"></i><span>ระดับน้ำ</span><b class="rail-badge alert" id="badgeWater"></b>
    </button>
    <button type="button" class="rail-btn" data-topic="flood" aria-controls="hubDrawer">
        <i class="fa-solid fa-house-tsunami"></i><span>น้ำท่วม</span>
    </button>
    <button type="button" class="rail-btn" data-topic="news" aria-controls="hubDrawer">
        <i class="fa-solid fa-newspaper"></i><span>ข่าว</span><b class="rail-badge alert" id="badgeNews"></b>
    </button>
    <button type="button" class="rail-btn" data-topic="rain" aria-controls="hubDrawer">
        <i class="fa-solid fa-cloud-showers-heavy"></i><span>ฝน/พายุ</span>
    </button>
</nav>

<!-- ลิ้นชักเนื้อหา (มือถือ: แผ่นเลื่อนล่าง 3 ระดับ) -->
<aside class="hub-drawer" id="hubDrawer" aria-label="รายการ" data-snap="peek">
    <div class="drawer-grip" id="drawerGrip" role="button" tabindex="0" aria-label="ขยายหรือย่อแผง"><span></span></div>

    <!-- ===== ภัยพิบัติ ===== -->
    <section class="drawer-panel" data-panel="hazard" hidden>
        <header class="panel-head">
            <div>
                <h2>ภัยพิบัติ ไทยและประเทศรอบข้าง</h2>
                <p class="panel-sub">แผ่นดินไหว · สภาพอากาศ · ระดับน้ำ ปภ. · คุณภาพอากาศ · น้ำในเขื่อน · ฝน พายุ และเหตุบนถนนอยู่ในหัวข้อของตัวเอง</p>
            </div>
            <button type="button" class="icon-btn drawer-close" aria-label="ปิดแผง"><i class="fa-solid fa-angles-left"></i></button>
        </header>
        <div class="panel-scroll">
            <div class="hz-grid" id="hazardOverview" aria-live="polite"><p class="panel-note">กำลังตรวจสถานการณ์…</p></div>
            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optQuakes"><span></span><strong>แผ่นดินไหว</strong></label>
                    <span class="src-tag">กรมอุตุฯ · USGS</span>
                </div>
                <div class="seg seg-sm" id="quakeRange" aria-label="ขอบเขต">
                    <button type="button" class="seg-btn" data-qr="region" aria-pressed="true">ไทยและรอบข้าง</button>
                    <button type="button" class="seg-btn" data-qr="all" aria-pressed="false">รวมเอเชีย/ทั่วโลก</button>
                </div>
                <div id="quakesSummary" class="layer-summary"></div>
            </div>
            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optTemps"><span></span><strong>สภาพอากาศ · ลมหนาว</strong></label>
                    <span class="src-tag">Open-Meteo</span>
                </div>
                <div class="seg seg-sm seg-wrap" id="tempMetric" aria-label="ค่าที่แสดงบนแผนที่">
                    <button type="button" class="seg-btn" data-tm="temp" aria-pressed="true">อุณหภูมิ</button>
                    <button type="button" class="seg-btn" data-tm="rain" aria-pressed="false">ฝน</button>
                    <button type="button" class="seg-btn" data-tm="cloud" aria-pressed="false">เมฆ</button>
                    <button type="button" class="seg-btn" data-tm="wind" aria-pressed="false">ลม</button>
                    <button type="button" class="seg-btn" data-tm="pressure" aria-pressed="false">ความกดอากาศ</button>
                </div>
                <div id="tempsSummary" class="layer-summary"></div>
            </div>
            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optDdpm"><span></span><strong>ระดับน้ำ · เกณฑ์เตือน ปภ.</strong></label>
                    <span class="src-tag">ปภ. · ทุก 5 นาที</span>
                </div>
                <div id="ddpmSummary" class="layer-summary"></div>
            </div>
            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optAir"><span></span><strong>คุณภาพอากาศ</strong></label>
                    <span class="src-tag">Air4Thai · รายชั่วโมง</span>
                </div>
                <div class="seg seg-sm seg-wrap" id="airParam" aria-label="ค่าที่แสดงบนแผนที่">
                    <button type="button" class="seg-btn" data-ap="aqi" aria-pressed="true">AQI</button>
                    <button type="button" class="seg-btn" data-ap="pm25" aria-pressed="false">PM2.5</button>
                    <button type="button" class="seg-btn" data-ap="pm10" aria-pressed="false">PM10</button>
                    <button type="button" class="seg-btn" data-ap="o3" aria-pressed="false">O3</button>
                    <button type="button" class="seg-btn" data-ap="co" aria-pressed="false">CO</button>
                    <button type="button" class="seg-btn" data-ap="no2" aria-pressed="false">NO2</button>
                    <button type="button" class="seg-btn" data-ap="so2" aria-pressed="false">SO2</button>
                </div>
                <div id="airSummary" class="layer-summary"></div>
            </div>
            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optDams"><span></span><strong>น้ำในเขื่อน</strong></label>
                    <span class="src-tag">ชป. · กฟผ. ผ่าน ThaiWater</span>
                </div>
                <div id="damsSummary" class="layer-summary"></div>
            </div>
<?php if ($site['windy']): ?>
            <div class="card">
                <div class="card-head"><strong>แผนที่อากาศ Windy</strong><span class="src-tag">Windy.com · ECMWF</span></div>
                <p class="panel-note">ลม ลมกระโชก ฝน อุณหภูมิ เมฆ ความกดอากาศ คลื่น และฝุ่น แบบเคลื่อนไหว พร้อมพยากรณ์ล่วงหน้า — เปิดแล้วเบราว์เซอร์จะติดต่อเซิร์ฟเวอร์ของ Windy โดยตรง</p>
                <div class="hz-windy">
                    <button type="button" class="btn btn-sm" data-windy="wind"><i class="fa-solid fa-wind"></i> ลม</button>
                    <button type="button" class="btn btn-sm" data-windy="rain"><i class="fa-solid fa-cloud-showers-heavy"></i> ฝน</button>
                    <button type="button" class="btn btn-sm" data-windy="temp"><i class="fa-solid fa-temperature-half"></i> อุณหภูมิ</button>
                    <button type="button" class="btn btn-sm" data-windy="pressure"><i class="fa-solid fa-gauge"></i> ความกดอากาศ</button>
                </div>
            </div>
<?php endif; ?>
<?php $linkGroups = json_decode((string) @file_get_contents(__DIR__ . '/config/links.json'), true)['groups'] ?? []; if ($linkGroups): ?>
            <div class="card card-links">
                <div class="card-head"><strong>แหล่งข้อมูลและเครื่องมืออื่น</strong><span class="src-tag">เปิดที่เว็บต้นทาง</span></div>
<?php foreach ($linkGroups as $group): ?>
                <h3 class="list-title sub"><?= htmlspecialchars((string) ($group['title'] ?? ''), ENT_QUOTES) ?></h3>
<?php foreach ($group['links'] ?? [] as $link): if (!preg_match('#^https?://#', (string) ($link['url'] ?? ''))) continue; ?>
                <a class="ext-row" href="<?= htmlspecialchars($link['url'], ENT_QUOTES) ?>" target="_blank" rel="noopener noreferrer"><span><strong><?= htmlspecialchars((string) ($link['name'] ?? ''), ENT_QUOTES) ?></strong><small><?= htmlspecialchars((string) ($link['desc'] ?? ''), ENT_QUOTES) ?></small></span><i class="fa-solid fa-arrow-up-right-from-square"></i></a>
<?php endforeach; endforeach; ?>
            </div>
<?php endif; ?>
            <p class="panel-note">ข้อมูลจากหน่วยงานต้นทางและแบบจำลอง ไม่ใช่ประกาศเตือนภัยทางการ — แผ่นดินไหวและสึนามิให้ยึดประกาศของกรมอุตุนิยมวิทยาและศูนย์เตือนภัยพิบัติแห่งชาติ (สายด่วน 192) · สาธารณภัย โทร 1784</p>
        </div>
    </section>

    <!-- ===== กล้อง ===== -->
    <section class="drawer-panel" data-panel="events" hidden>
        <header class="panel-head">
            <div>
                <h2>เหตุการณ์และผลกระทบการจราจร</h2>
                <p class="panel-sub">อุบัติเหตุ ไฟไหม้ ชุมนุม งานใหญ่ ปิดถนน ไฟดับ ขนส่งขัดข้อง — AI อ่านข่าวแล้วประเมินพื้นที่ที่รถอาจติด</p>
            </div>
            <button type="button" class="icon-btn drawer-close" aria-label="ปิดแผง"><i class="fa-solid fa-angles-left"></i></button>
        </header>
        <div class="panel-tools">
            <div class="chip-row" id="eventCats" role="group" aria-label="ประเภทเหตุการณ์"></div>
        </div>
        <div class="panel-scroll">
            <div class="card ev-analysis">
                <div class="card-head"><strong>บทวิเคราะห์โดย AI</strong><span class="src-tag">อัปเดตอัตโนมัติเมื่อมีเหตุใหม่</span></div>
                <div id="eventsAnalysis" aria-live="polite"><p class="panel-note">กำลังรอข้อมูลเหตุการณ์…</p></div>
            </div>
            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optEvents"><span></span><strong>พื้นที่ผลกระทบบนแผนที่</strong></label>
                    <span class="src-tag">ข่าว + รายงานบนถนน · AI</span>
                </div>
                <ul class="legend-rows ev-legend">
                    <li><i class="lg-dot" style="--c:#ef4444"></i><span>โอกาสรถติดสูง (≥ 60%)</span></li>
                    <li><i class="lg-dot" style="--c:#f59e0b"></i><span>ปานกลาง (35–59%)</span></li>
                    <li><i class="lg-dot" style="--c:#94a3b8"></i><span>ต่ำ (&lt; 35%) · วงเส้นประ = รัศมีโดยประมาณ (ยังไม่มีเส้นถนน หรือโอกาสต่ำ)</span></li>
                    <li><i class="lg-dot ring" style="--c:#f59e0b"></i><span>พื้นที่ทึบ = ขอบเขตของสถานที่ · เส้น = ถนนสายหลัก สีตามโอกาสรถติดของถนนเส้นนั้น</span></li>
                </ul>
                <div id="eventsSummary" class="layer-summary" aria-live="polite"></div>
            </div>
            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optHexes"><span></span><strong>จุดรวมเหตุ (ช่องหกเหลี่ยม)</strong></label>
                    <span class="src-tag">รวมจากหลายชั้น</span>
                </div>
                <div class="lp-subs" data-for="optHexes" data-sub="hexes" role="group" aria-label="เลือกแหล่งที่นำมารวม" hidden></div>
                <div id="hexSummary" class="layer-summary"><p class="panel-note">รวมเหตุการณ์จากข่าว (AI) เหตุบนถนน รายงานระดับน้ำ และข่าว เป็นช่องหกเหลี่ยม — สีเข้ม = เหตุหนาแน่นและใหม่ · ซูมเข้าใกล้จะเห็นเป็นหมุดรายจุดแทน</p></div>
            </div>
            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optTraffic"><span></span><strong>สภาพจราจรจริง</strong></label>
                    <span class="src-tag">Longdo Traffic · ทุก 2 นาที</span>
                </div>
                <ul class="legend-rows rg-legend rg-src">
                    <li><i class="lg-line" style="--c:#22c55e"></i><span>คล่องตัว</span></li>
                    <li><i class="lg-line" style="--c:#facc15"></i><span>หนาแน่น</span></li>
                    <li><i class="lg-line" style="--c:#ef4444"></i><span>ติดขัด</span></li>
                </ul>
                <div id="trafficSummary" class="layer-summary"></div>
            </div>
            <div class="card">
                <div class="card-head"><strong>กำลังผลิตไฟฟ้าของระบบ</strong><span class="src-tag">กฟผ. · ทุก 2 นาที</span></div>
                <div id="powerSummary" class="layer-summary"></div>
            </div>
            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optOutages"><span></span><strong>ประกาศดับไฟ</strong></label>
                    <span class="src-tag">กฟน.</span>
                </div>
                <div id="outageSummary" class="layer-summary"></div>
            </div>
            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optFlights"><span></span><strong>เครื่องบิน (สด)</strong></label>
                    <span class="src-tag">ADS-B · adsb.lol</span>
                </div>
                <div id="flightSummary" class="layer-summary" aria-live="polite"></div>
            </div>
            <div class="card card-links">
                <div class="card-head"><strong>ขนส่งสาธารณะ</strong><span class="src-tag">เปิดที่เว็บต้นทาง</span></div>
                <p class="panel-note">ยังไม่มีหน่วยงานใดเปิดตำแหน่งรถโดยสาร/ขบวนรถแบบข้อมูลเปิดให้ดึงมาแสดงที่นี่ — ข่าวระบบขนส่งขัดข้องอยู่ในรายการเหตุการณ์ด้านบน (ประเภท “ขนส่งสาธารณะขัดข้อง”)</p>
                <a class="ext-row" href="https://ttsview.railway.co.th/" target="_blank" rel="noopener noreferrer"><span><strong>ระบบติดตามขบวนรถไฟ (TTS)</strong><small>การรถไฟแห่งประเทศไทย — ตำแหน่งขบวนรถและเวลาล่าช้า</small></span><i class="fa-solid fa-arrow-up-right-from-square"></i></a>
                <a class="ext-row" href="https://traffic.longdo.com/" target="_blank" rel="noopener noreferrer"><span><strong>Longdo Traffic</strong><small>สภาพจราจรและเหตุบนถนนแบบเรียลไทม์</small></span><i class="fa-solid fa-arrow-up-right-from-square"></i></a>
                <a class="ext-row" href="https://hdms.doh.go.th/" target="_blank" rel="noopener noreferrer"><span><strong>ศูนย์บริหารงานอุบัติภัย กรมทางหลวง</strong><small>ทางหลวงที่ผ่านไม่ได้ทั่วประเทศ</small></span><i class="fa-solid fa-arrow-up-right-from-square"></i></a>
            </div>
        </div>
    </section>

    <section class="drawer-panel" data-panel="region" hidden>
        <header class="panel-head">
            <div>
                <h2>ภูมิภาคลุ่มน้ำโขง (CLMTV)</h2>
                <p class="panel-sub">กัมพูชา ลาว เมียนมา ไทย เวียดนาม — น้ำ พลังงาน การค้า และแสงไฟกลางคืนบนแผนที่เดียว อัปเดตเองตามรอบของต้นทาง</p>
            </div>
            <button type="button" class="icon-btn drawer-close" aria-label="ปิดแผง"><i class="fa-solid fa-angles-left"></i></button>
        </header>
        <div class="panel-tools">
            <button type="button" class="btn btn-sm" data-action="region-fit"><i class="fa-solid fa-expand"></i> ดูทั้งภูมิภาค</button>
            <button type="button" class="btn btn-sm" data-action="region-all"><i class="fa-solid fa-layer-group"></i> เปิดชั้นข้อมูลภูมิภาคทั้งหมด</button>
        </div>
        <div class="panel-scroll">
            <div class="card rg-cross">
                <div class="card-head"><strong>สิ่งที่ควรดูตอนนี้</strong><span class="src-tag">เชื่อมข้ามชั้นข้อมูล</span></div>
                <div id="regionCross" aria-live="polite"><p class="panel-note">กำลังรอข้อมูล…</p></div>
            </div>
            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optMekong"><span></span><strong>แม่น้ำโขงสายหลัก</strong></label>
                    <span class="src-tag">MRC · วันละครั้ง + พยากรณ์ 5 วัน</span>
                </div>
                <div id="mekongSummary" class="layer-summary" aria-live="polite"></div>
            </div>
            <div class="card">
                <div class="card-head"><strong>พลังงานและสาธารณูปโภค</strong><span class="src-tag">OpenStreetMap · ทุก 30 วัน</span></div>
                <label class="switch"><input type="checkbox" id="optPlants"><span></span>โรงไฟฟ้า (สีตามเชื้อเพลิง)</label>
                <div class="lp-subs" data-for="optPlants" data-sub="plants" role="group" aria-label="เลือกเชื้อเพลิง" hidden></div>
                <label class="switch"><input type="checkbox" id="optGrid"><span></span>สายส่งไฟฟ้าแรงสูง</label>
                <div class="lp-subs" data-for="optGrid" data-sub="grid" role="group" aria-label="เลือกแรงดัน" hidden></div>
                <label class="switch"><input type="checkbox" id="optRegDams"><span></span>เขื่อน · โรงผลิตน้ำประปา</label>
                <div class="lp-subs" data-for="optRegDams" data-sub="regdams" role="group" aria-label="เลือกประเภท" hidden></div>
                <ul class="legend-rows rg-legend">
                    <li><i class="lg-line" style="--c:#f43f5e"></i><span>สายส่ง 400–500 kV</span></li>
                    <li><i class="lg-line" style="--c:#f59e0b"></i><span>200–399 kV</span></li>
                    <li><i class="lg-line thin" style="--c:#a78bfa"></i><span>100–199 kV (ซูมเข้าจึงแสดง)</span></li>
                </ul>
                <div id="energySummary" class="layer-summary" aria-live="polite"></div>
            </div>
            <div class="card">
                <div class="card-head"><strong>ด่านพรมแดนและระเบียงเศรษฐกิจ</strong><span class="src-tag">OpenStreetMap</span></div>
                <label class="switch"><input type="checkbox" id="optBorders"><span></span>ด่านพรมแดน</label>
                <label class="switch"><input type="checkbox" id="optCorridors"><span></span>แนวระเบียงเศรษฐกิจ (ทางหลวงเอเชีย)</label>
                <div id="corridorSummary" class="layer-summary" aria-live="polite"></div>
            </div>
            <div class="card">
                <div class="card-head"><strong>การค้าชายแดนและการค้าระหว่างประเทศ</strong><span class="src-tag">กรมการค้าต่างประเทศ · UN Comtrade · รายเดือน</span></div>
                <div id="tradeSummary" class="layer-summary" aria-live="polite"><p class="panel-note">กำลังรอข้อมูล…</p></div>
            </div>
            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optCheckpoints"><span></span><strong>การค้ารายด่าน</strong></label>
                    <span class="src-tag">ชุดข้อมูลเปิดของจังหวัด · ตรวจทุก 7 วัน</span>
                </div>
                <ul class="legend-rows rg-legend rg-src">
                    <li><i class="lg-dot" style="--c:#38bdf8"></i><span>ลาว</span></li>
                    <li><i class="lg-dot" style="--c:#f472b6"></i><span>กัมพูชา</span></li>
                    <li><i class="lg-dot" style="--c:#facc15"></i><span>เมียนมา</span></li>
                    <li><i class="lg-dot" style="--c:#34d399"></i><span>มาเลเซีย</span></li>
                </ul>
                <div id="checkpointSummary" class="layer-summary" aria-live="polite"><p class="panel-note">กำลังรอข้อมูล…</p></div>
            </div>
            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optNight"><span></span><strong>แสงไฟกลางคืน</strong></label>
                    <span class="src-tag">NASA Black Marble · รายวัน</span>
                </div>
                <ul class="legend-rows rg-legend">
                    <li><i class="lg-dot" style="--c:#ef4444"></i><span>แสงลดผิดปกติเทียบค่าฐานและช่องรอบข้าง</span></li>
                    <li><i class="lg-dot" style="--c:#f59e0b"></i><span>แสงไม่นิ่ง</span></li>
                    <li><i class="lg-dot" style="--c:#a78bfa"></i><span>ชุมชนที่ไม่เห็นแสง แต่อยู่ใกล้สายส่ง ≥ 200 kV</span></li>
                    <li><i class="lg-dot" style="--c:#64748b"></i><span>ชุมชนที่ไม่เห็นแสง และไกลสายส่ง</span></li>
                </ul>
                <div id="nightSummary" class="layer-summary" aria-live="polite"></div>
            </div>
            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optFires"><span></span><strong>จุดความร้อน (ไฟป่า · เผาในที่โล่ง)</strong></label>
                    <span class="src-tag">NASA FIRMS · 24 ชม.</span>
                </div>
                <ul class="legend-rows rg-legend">
                    <li><i class="lg-dot" style="--c:#fde047"></i><span>FRP &lt; 5 MW</span></li>
                    <li><i class="lg-dot" style="--c:#fb923c"></i><span>5–30 MW</span></li>
                    <li><i class="lg-dot" style="--c:#ef4444"></i><span>&gt; 30 MW (ไหม้แรง)</span></li>
                </ul>
                <div id="firesSummary" class="layer-summary" aria-live="polite"></div>
            </div>
            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optAqRegion"><span></span><strong>ฝุ่น PM2.5 เมืองประเทศเพื่อนบ้าน</strong></label>
                    <span class="src-tag">CAMS · Open-Meteo · รายชั่วโมง</span>
                </div>
                <div id="aqRegionSummary" class="layer-summary" aria-live="polite"></div>
            </div>
            <div class="card card-links">
                <div class="card-head"><strong>ข้อมูลที่ยังดึงมาแสดงไม่ได้</strong><span class="src-tag">เปิดที่เว็บต้นทาง</span></div>
                <p class="panel-note">ตำแหน่งรถบรรทุกและเวลาตรวจปล่อยสินค้าที่ด่านไม่มีข้อมูลเปิด · เรือในแม่น้ำโขงและชายฝั่งต้องมีคีย์ของผู้ให้บริการ AIS · เกจรายสิบห้านาทีของ MRC ต้องขอสิทธิ์จาก MRC</p>
                <a class="ext-row" href="https://portal.mrcmekong.org/" target="_blank" rel="noopener noreferrer"><span><strong>MRC Data Portal</strong><small>ระดับน้ำ ฝน คุณภาพน้ำ ตะกอน ของลุ่มน้ำโขงตอนล่าง</small></span><i class="fa-solid fa-arrow-up-right-from-square"></i></a>
                <a class="ext-row" href="https://monitor.mekongwater.org/" target="_blank" rel="noopener noreferrer"><span><strong>Mekong Dam Monitor</strong><small>ระดับอ่างเก็บน้ำของเขื่อนในลุ่มน้ำโขงจากดาวเทียม รายสัปดาห์</small></span><i class="fa-solid fa-arrow-up-right-from-square"></i></a>
                <a class="ext-row" href="https://portal.gfm.eodc.eu/" target="_blank" rel="noopener noreferrer"><span><strong>Copernicus Global Flood Monitoring</strong><small>พื้นที่น้ำท่วมจาก Sentinel-1 ทั่วโลก (ต้องลงทะเบียน)</small></span><i class="fa-solid fa-arrow-up-right-from-square"></i></a>
                <a class="ext-row" href="https://globalfishingwatch.org/map" target="_blank" rel="noopener noreferrer"><span><strong>Global Fishing Watch</strong><small>กิจกรรมเรือจาก AIS และเรดาร์ดาวเทียม ช้ากว่าจริงราว 3 วัน</small></span><i class="fa-solid fa-arrow-up-right-from-square"></i></a>
                <a class="ext-row" href="https://openinframap.org/#5/15.5/102" target="_blank" rel="noopener noreferrer"><span><strong>Open Infrastructure Map</strong><small>โครงข่ายไฟฟ้า ท่อ และโทรคมนาคมจาก OpenStreetMap</small></span><i class="fa-solid fa-arrow-up-right-from-square"></i></a>
            </div>
        </div>
    </section>

    <section class="drawer-panel" data-panel="cameras">
        <header class="panel-head">
            <div>
                <h2>กล้อง CCTV</h2>
                <p class="panel-sub" id="camCountLine">กำลังโหลดทะเบียนกล้อง…</p>
            </div>
            <button type="button" class="icon-btn drawer-close" aria-label="ปิดแผง"><i class="fa-solid fa-angles-left"></i></button>
        </header>

        <div class="panel-tools">
            <div class="chip-row" id="sourceChips" role="group" aria-label="แหล่งกล้อง"></div>
            <div class="tool-row">
                <label class="switch"><input type="checkbox" id="optInView" checked><span></span>เฉพาะในแผนที่</label>
                <label class="switch"><input type="checkbox" id="optHotOnly"><span></span>จุดน้ำสูง</label>
                <label class="switch"><input type="checkbox" id="optLiveOnly"><span></span>มีภาพสด</label>
            </div>
        </div>

        <div class="panel-scroll" id="camScroll">
            <div id="searchExtras"></div>
            <ul class="cam-list" id="camList" aria-label="รายการกล้อง"></ul>
            <div id="camListMore"></div>
            <details class="ext-sources">
                <summary><i class="fa-solid fa-arrow-up-right-from-square"></i> ระบบกล้องภายนอก (เปิดที่เว็บต้นทาง · ใช้เป็นทางสำรอง)</summary>
                <div id="extSources"></div>
            </details>
        </div>
    </section>

    <!-- ===== ติดตาม ===== -->
    <section class="drawer-panel" data-panel="watch" hidden>
        <header class="panel-head">
            <div>
                <h2>กล้องที่ติดตาม</h2>
                <p class="panel-sub">กด <i class="fa-regular fa-star"></i> ที่กล้องเพื่อเพิ่ม · ดูหลายกล้องพร้อมกันบนผนังกล้อง</p>
            </div>
            <button type="button" class="icon-btn drawer-close" aria-label="ปิดแผง"><i class="fa-solid fa-angles-left"></i></button>
        </header>
        <div class="panel-tools">
            <button type="button" class="btn btn-primary btn-block" id="btnOpenWall"><i class="fa-solid fa-table-cells-large"></i> เปิดผนังกล้อง</button>
        </div>
        <div class="panel-scroll">
            <ul class="cam-list" id="favList" aria-label="กล้องที่ติดตาม"></ul>
            <h3 class="list-title" id="recentTitle" hidden>ดูล่าสุด</h3>
            <ul class="cam-list" id="recentList" aria-label="กล้องที่ดูล่าสุด"></ul>
        </div>
    </section>

    <!-- ===== สถานีเรา ===== -->
    <section class="drawer-panel" data-panel="own" hidden>
        <header class="panel-head">
            <div>
                <h2>สถานีตรวจวัดของเรา</h2>
                <p class="panel-sub">กล้องวัดระดับน้ำอัตโนมัติ จ.ปทุมธานี</p>
            </div>
            <button type="button" class="icon-btn drawer-close" aria-label="ปิดแผง"><i class="fa-solid fa-angles-left"></i></button>
        </header>
        <div class="panel-scroll">
            <div class="own-grid" id="ownGrid"></div>
        </div>
    </section>

    <!-- ===== ระดับน้ำ ===== -->
    <section class="drawer-panel" data-panel="water" hidden>
        <header class="panel-head">
            <div>
                <h2>ระดับน้ำจากสถานีโทรมาตร</h2>
                <p class="panel-sub" id="waterSub">กำลังโหลด…</p>
            </div>
            <button type="button" class="icon-btn drawer-close" aria-label="ปิดแผง"><i class="fa-solid fa-angles-left"></i></button>
        </header>
        <div class="panel-tools">
            <div class="kpi-row" id="waterKpis" role="group" aria-label="กรองตามสถานะ"></div>
            <div class="seg" role="tablist" aria-label="เครือข่ายสถานี">
                <button type="button" role="tab" class="seg-btn" data-net="dwr" aria-selected="true">กรมทรัพยากรน้ำ</button>
                <button type="button" role="tab" class="seg-btn" data-net="bkk" aria-selected="false">คลอง กทม.</button>
                <button type="button" role="tab" class="seg-btn" data-net="tw" aria-selected="false">แม่น้ำ · การไหล</button>
            </div>
            <label class="switch"><input type="checkbox" id="optRivers"><span></span>เส้นแม่น้ำและทิศน้ำไหล</label>
            <label class="switch"><input type="checkbox" id="optCanalLines"><span></span>เส้นคลองและทิศน้ำไหล (กทม.–ปริมณฑล)</label>
            <p class="panel-note" id="canalLinesNote" aria-live="polite"></p>
        </div>
        <div class="panel-scroll">
            <div class="card" id="cpyCard" hidden></div>
            <ul class="stn-list" id="stnList"></ul>
            <p class="panel-note">สถานะตามเกณฑ์ของหน่วยงานต้นทาง · สถานีที่ไม่มีค่าล่าสุดแสดงเป็น “ไม่มีข้อมูล” ไม่ได้แปลว่าปลอดภัย · คลอง กทม.: ข้อมูลสำนักการระบายน้ำ กรุงเทพมหานคร ผ่าน <a href="https://flood.pop.in.th/" target="_blank" rel="noopener">POPNIX Flood</a> อัปเดตทุก 1 นาที แนวโน้มเทียบ 1 ชม.ก่อน · เส้นแม่น้ำมีสีตามสถานีที่ใกล้ที่สุดบนสายเดียวกัน ลายเส้นเลื่อนตามทิศน้ำไหล (เป็นสัญลักษณ์ ไม่ใช่ความเร็วกระแสน้ำ)</p>
        </div>
    </section>

    <!-- ===== น้ำท่วม ===== -->
    <section class="drawer-panel" data-panel="flood" hidden>
        <header class="panel-head">
            <div>
                <h2>สถานการณ์น้ำท่วม</h2>
                <p class="panel-sub">เปิดชั้นข้อมูล แล้วแตะบนแผนที่เพื่อดูรายละเอียดและกล้องใกล้จุดนั้น</p>
            </div>
            <button type="button" class="icon-btn drawer-close" aria-label="ปิดแผง"><i class="fa-solid fa-angles-left"></i></button>
        </header>
        <div class="panel-scroll">
            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optSensors"><span></span><strong>เซนเซอร์น้ำท่วมถนน กทม.</strong></label>
                    <span class="src-tag">สนน. กทม.</span>
                </div>
                <div id="sensorsSummary" class="layer-summary"></div>
            </div>

            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optRoads"><span></span><strong>ถนนที่น้ำท่วม</strong></label>
                    <span class="src-tag">รายงานเว็บนี้ · Floodboard</span>
                </div>
                <div id="roadsSummary" class="layer-summary"></div>
            </div>

            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optTraffy"><span></span><strong>เรื่องร้องเรียนน้ำท่วม กทม.</strong></label>
                    <span class="src-tag">Traffy Fondue</span>
                </div>
                <div class="seg seg-sm" id="traffyPeriod" aria-label="ช่วงเวลา">
                    <button type="button" class="seg-btn" data-hours="24" aria-pressed="true">24 ชม.</button>
                    <button type="button" class="seg-btn" data-hours="72" aria-pressed="false">3 วัน</button>
                    <span class="seg-gap" aria-hidden="true"></span>
                    <button type="button" class="seg-btn" data-view="points" aria-pressed="true"><i class="fa-solid fa-circle-dot"></i> จุด</button>
                    <button type="button" class="seg-btn" data-view="heat" aria-pressed="false"><i class="fa-solid fa-fire"></i> ความหนาแน่น</button>
                    <button type="button" class="seg-btn" data-view="photos" aria-pressed="false"><i class="fa-solid fa-image"></i> รูป</button>
                </div>
                <div id="traffySummary" class="layer-summary"></div>
            </div>

            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optCrowd"><span></span><strong>รายงานระดับน้ำจากประชาชน</strong></label>
                    <span class="src-tag">Floodboard</span>
                </div>
                <div id="crowdSummary" class="layer-summary"></div>
            </div>

            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optIncidents"><span></span><strong>เหตุบนถนน</strong></label>
                    <span class="src-tag">Longdo Traffic · iTIC</span>
                </div>
                <div class="lp-subs" data-for="optIncidents" data-sub="incidents" role="group" aria-label="เลือกประเภทเหตุ" hidden></div>
                <div id="incidentsSummary" class="layer-summary"></div>
            </div>

            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optShelters"><span></span><strong>ศูนย์พักพิงชั่วคราว</strong></label>
                    <span class="src-tag">BKK Risk Map</span>
                </div>
                <div id="sheltersSummary" class="layer-summary"></div>
            </div>

            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optParking"><span></span><strong>ที่จอดรถ</strong></label>
                    <span class="src-tag">BKK Risk Map</span>
                </div>
                <div id="parkingSummary" class="layer-summary"></div>
            </div>

            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optGistda"><span></span><strong>พื้นที่น้ำท่วมจากดาวเทียม</strong></label>
                    <span class="src-tag">GISTDA</span>
                </div>
                <div class="seg seg-sm" id="gistdaPeriod" aria-label="ช่วงเวลา">
                    <button type="button" class="seg-btn" data-period="flood1" aria-pressed="false">1 วัน</button>
                    <button type="button" class="seg-btn" data-period="flood3" aria-pressed="true">3 วัน</button>
                    <button type="button" class="seg-btn" data-period="flood7" aria-pressed="false">7 วัน</button>
                    <button type="button" class="seg-btn" data-period="flood30" aria-pressed="false">30 วัน</button>
                </div>
                <div id="gistdaSummary" class="layer-summary"></div>
            </div>

            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optFreq"><span></span><strong>พื้นที่น้ำท่วมซ้ำซาก</strong></label>
                    <span class="src-tag">GISTDA</span>
                </div>
                <ul class="freq-legend" aria-label="จำนวนครั้งที่พบน้ำท่วม">
                    <li><i style="--c:#00ccff"></i>1</li>
                    <li><i style="--c:#1698d8"></i>2</li>
                    <li><i style="--c:#1a34c4"></i>3</li>
                    <li><i style="--c:#ac96c8"></i>4</li>
                    <li><i style="--c:#ffd208"></i>5</li>
                    <li><i style="--c:#b05402"></i>6–7</li>
                    <li><i style="--c:#ff0000"></i>8+</li>
                </ul>
                <p class="panel-note">ตัวเลขคือจำนวนปีที่ดาวเทียมพบน้ำท่วมซ้ำที่จุดเดิม ในช่วงปี 2554–2567 · เป็นสถิติย้อนหลัง ไม่ใช่สถานการณ์ปัจจุบัน · ซูมเข้าระดับจังหวัดเพื่อเห็นรายละเอียด</p>
            </div>

            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optElev"><span></span><strong>ความสูงพื้นที่ (ประมาณ)</strong></label>
                    <span class="src-tag">Terrain Tiles</span>
                </div>
                <ul class="freq-legend" id="elevLegend" aria-label="ความสูงจากระดับน้ำทะเล (เมตร)"></ul>
                <p class="panel-note">เมตรจากระดับน้ำทะเลปานกลาง · สีน้ำเงินเข้ม = ที่ลุ่ม · จากแบบจำลองระดับโลก (~30 ม./จุด คลาดเคลื่อนแนวดิ่งได้หลายเมตร และรวมหลังคา/ยอดไม้) ใช้ดูที่ลุ่มเทียบกับรอบข้าง ไม่ใช่ระดับพื้นของบ้านแต่ละหลัง · ซูมถึงระดับจังหวัดขึ้นไปจึงแสดง</p>
            </div>

            <div class="card">
                <div class="card-head">
                    <strong>พื้นที่เสี่ยงน้ำท่วม กทม. ตามคาบอุบัติ</strong>
                    <span class="src-tag">สวพ. กทม.</span>
                </div>
                <div class="tool-row" id="riskToggles">
                    <label class="switch"><input type="checkbox" data-risk="10"><span></span>10 ปี</label>
                    <label class="switch"><input type="checkbox" data-risk="25"><span></span>25 ปี</label>
                    <label class="switch"><input type="checkbox" data-risk="100"><span></span>100 ปี</label>
                </div>
                <div id="riskSummary" class="layer-summary"></div>
                <p class="panel-note">แบบจำลองพื้นที่ที่มีโอกาสน้ำท่วมตามคาบการเกิดซ้ำ เป็นข้อมูลอ้างอิง ไม่ใช่สถานการณ์ปัจจุบัน</p>
            </div>

            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optInfra"><span></span><strong>ระบบระบายน้ำ กทม.</strong></label>
                    <span class="src-tag">สวพ. กทม.</span>
                </div>
                <div class="lp-subs" data-for="optInfra" data-sub="infra" role="group" aria-label="เลือกประเภท" hidden></div>
                <div id="infraSummary" class="layer-summary"></div>
            </div>

            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optHyacinth"><span></span><strong>สิ่งกีดขวางทางน้ำ (ผักตบชวา)</strong></label>
                    <span class="src-tag">GISTDA</span>
                </div>
                <div id="hyacinthSummary" class="layer-summary"></div>
            </div>

            <div class="card">
                <div class="card-head"><strong>รายงานระดับน้ำและศูนย์พักพิง ฉะเชิงเทรา</strong><span class="src-tag">เว็บภายนอก</span></div>
                <p class="panel-note">จุดที่ประชาชนรายงานระดับน้ำและศูนย์พักพิงในจังหวัดฉะเชิงเทรา เป็นฐานข้อมูลของศูนย์ช่วยเหลือน้ำท่วมจังหวัดฉะเชิงเทรา ซึ่งยังไม่ได้เปิดเป็นข้อมูลสาธารณะให้ระบบอื่นดึง — ดูและแจ้งระดับน้ำได้ที่เว็บของศูนย์ฯ · ชั้น “รายงานระดับน้ำจากประชาชน” ด้านบนเป็นข้อมูลเปิดแบบเดียวกันของกรุงเทพฯ และปริมณฑล</p>
                <a class="btn btn-block" href="https://chachoengsao-flood.vercel.app/map" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-arrow-up-right-from-square"></i> เปิดแผนที่ศูนย์ช่วยเหลือน้ำท่วมฉะเชิงเทรา</a>
            </div>
        </div>
    </section>

    <!-- ===== ผู้ช่วย AI (Gemini) ===== -->
    <section class="drawer-panel" data-panel="ai" hidden>
        <header class="panel-head">
            <div>
                <h2>ถาม AI</h2>
                <p class="panel-sub" id="aiSub">Gemini ตอบจากข้อมูลจริงในระบบ พาไปยังจุดที่ถาม และแสดงภาพจำลองระดับน้ำ</p>
            </div>
            <button type="button" class="icon-btn drawer-close" aria-label="ปิดแผง"><i class="fa-solid fa-angles-left"></i></button>
        </header>
        <div class="panel-scroll">
            <div class="card ai-ask">
                <form id="aiForm" class="ai-form">
                    <label class="ai-form-label" for="aiQ">ถาม AI หรือพิมพ์ชื่อเขต ถนน คลอง — แผนที่จะพาไปที่นั่น</label>
                    <textarea id="aiQ" rows="2" maxlength="300" placeholder="เช่น ลาดกระบังท่วมไหม · ถนนเจ้าคุณทหารผ่านได้ไหม"></textarea>
                    <div class="ai-form-row">
                        <div class="seg seg-sm" id="aiMode" role="group" aria-label="วิธีหาคำตอบ">
                            <button type="button" class="seg-btn" data-ai-mode="ask" aria-pressed="true"><i class="fa-solid fa-database"></i> จากข้อมูลในระบบ</button>
                            <button type="button" class="seg-btn" data-ai-mode="search" aria-pressed="false"><i class="fa-solid fa-magnifying-glass"></i> ค้นข่าว</button>
                            <button type="button" class="seg-btn" data-ai-mode="incident" aria-pressed="false"><i class="fa-solid fa-location-crosshairs"></i> ค้นหาเหตุ</button>
                        </div>
                        <small id="aiCount">0/300</small>
                        <button type="submit" class="btn btn-primary btn-sm" id="aiSend"><i class="fa-solid fa-paper-plane"></i> ส่ง</button>
                    </div>
                </form>
                <div class="chip-row" id="aiSuggest" aria-label="ตัวอย่างคำถาม"></div>
            </div>

            <div id="aiAnswer" class="ai-answer" aria-live="polite"></div>

            <div class="card ai-hero" id="aiHero" hidden></div>
            <div class="card ai-brief" id="aiBrief" aria-live="polite"></div>

            <div class="card">
                <div class="card-head"><strong>บันทึกในระบบ</strong><span class="src-tag" id="aiStore">–</span></div>
                <ul class="ai-history" id="aiHistory"></ul>
            </div>
            <p class="panel-note" id="aiNote">สรุปและคำตอบสร้างโดย Gemini จากข้อมูลที่ระบบมี ณ ขณะนั้น อาจคลาดเคลื่อน ไม่ใช่ประกาศเตือนภัยทางการ · ทุกผลลัพธ์ถูกบันทึกไว้ในระบบ · คำถามถูกส่งไปประมวลผลที่ Google อย่าพิมพ์ข้อมูลส่วนตัว</p>
        </div>
    </section>

    <!-- ===== ข่าว ===== -->
    <section class="drawer-panel" data-panel="news" hidden>
        <header class="panel-head">
            <div>
                <h2>ข่าวภัยพิบัติและจุดที่เกิด</h2>
                <p class="panel-sub" id="newsSub">ข่าว 2 วันล่าสุด พร้อมตำแหน่งโดยประมาณบนแผนที่</p>
            </div>
            <button type="button" class="icon-btn drawer-close" aria-label="ปิดแผง"><i class="fa-solid fa-angles-left"></i></button>
        </header>
        <div class="panel-tools">
            <div class="tool-row">
                <label class="switch"><input type="checkbox" id="optNews"><span></span>แสดงหมุดข่าวบนแผนที่</label>
            </div>
            <div class="chip-row" id="newsVias" role="group" aria-label="แหล่งที่มา"></div>
            <div class="chip-row" id="newsKinds" role="group" aria-label="ประเภทภัย"></div>
            <div class="seg seg-sm" id="newsFilter" aria-label="กรองข่าว">
                <button type="button" class="seg-btn" data-nf="all" aria-pressed="true">ทั้งหมด</button>
                <button type="button" class="seg-btn" data-nf="photo" aria-pressed="false"><i class="fa-regular fa-image"></i> มีภาพ</button>
                <button type="button" class="seg-btn" data-nf="located" aria-pressed="false">มีตำแหน่ง</button>
                <button type="button" class="seg-btn" data-nf="view" aria-pressed="false">ในแผนที่นี้</button>
            </div>
        </div>
        <div class="panel-scroll">
            <ul class="news-list" id="newsList"></ul>
            <p class="panel-note" id="newsNote"></p>
            <div class="card hotline">
                <div class="card-head"><strong>เบอร์ฉุกเฉิน</strong></div>
                <ul class="hotline-list">
                    <li><a href="tel:1784"><b>1784</b><span>ปภ. แจ้งเหตุสาธารณภัย</span></a></li>
                    <li><a href="tel:1669"><b>1669</b><span>แพทย์ฉุกเฉิน</span></a></li>
                    <li><a href="tel:1555"><b>1555</b><span>กทม. แจ้งเหตุ/ร้องเรียน</span></a></li>
                    <li><a href="tel:191"><b>191</b><span>เหตุด่วนเหตุร้าย</span></a></li>
                    <li><a href="tel:199"><b>199</b><span>ดับเพลิง · กู้ภัย</span></a></li>
                    <li><a href="tel:1586"><b>1586</b><span>กรมทางหลวง สภาพเส้นทาง</span></a></li>
                    <li><a href="tel:1146"><b>1146</b><span>กรมทางหลวงชนบท</span></a></li>
                    <li><a href="tel:1460"><b>1460</b><span>กรมชลประทาน สถานการณ์น้ำ</span></a></li>
                    <li><a href="tel:1182"><b>1182</b><span>กรมอุตุนิยมวิทยา พยากรณ์อากาศ</span></a></li>
                    <li><a href="tel:1130"><b>1130</b><span>การไฟฟ้านครหลวง (ไฟฟ้ารั่ว/ดับ)</span></a></li>
                    <li><a href="tel:1129"><b>1129</b><span>การไฟฟ้าส่วนภูมิภาค</span></a></li>
                </ul>
            </div>
        </div>
    </section>

    <!-- ===== ฝน ===== -->
    <section class="drawer-panel" data-panel="rain" hidden>
        <header class="panel-head">
            <div>
                <h2>ฝนและพายุ</h2>
                <p class="panel-sub" id="radarSub">เรดาร์ย้อนหลัง 2 ชั่วโมง</p>
            </div>
            <button type="button" class="icon-btn drawer-close" aria-label="ปิดแผง"><i class="fa-solid fa-angles-left"></i></button>
        </header>
        <div class="panel-scroll">
            <div class="card rain-now">
                <div class="card-head"><strong>ฝนตอนนี้ทั่วประเทศ</strong><span class="src-tag">สถานี + เรดาร์ · ทุก 2 นาที</span></div>
                <div id="rainNowSummary" class="layer-summary" aria-live="polite"></div>
                <label class="switch"><input type="checkbox" id="optRainAlert" checked><span></span>เตือนบนแผนที่เมื่อฝนตก</label>
                <label class="switch"><input type="checkbox" id="optRainFx" checked><span></span>อนิเมชันฝนตกตอนเตือน</label>
                <div class="rain-home">
                    <span id="rainHomeLine"></span>
                    <button type="button" class="btn btn-sm" id="rainHomeSet"><i class="fa-solid fa-location-arrow"></i> ใช้ตำแหน่งของเครื่อง</button>
                    <button type="button" class="btn btn-sm" id="rainHomeReset" hidden>เลิกใช้ตำแหน่ง</button>
                </div>
                <p class="panel-note">เตือนตามตำแหน่งของเครื่องที่เปิดเว็บ (เบราว์เซอร์จะขอสิทธิ์ตำแหน่งครั้งแรก) — ระบบเทียบกับช่องเรดาร์และสถานีวัดฝนในเบราว์เซอร์ของคุณ ตำแหน่งไม่ถูกส่งออกไป และเก็บไว้ในเครื่องนี้เท่านั้น</p>
            </div>
            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optNowcast"><span></span><strong>คาดการณ์ฝน 3 ชม. บนแผนที่</strong></label>
                    <span class="src-tag">สทนช. · กรมอุตุฯ</span>
                </div>
                <div class="seg seg-sm seg-wrap" id="nowcastFrame" aria-label="เวลาของภาพเรดาร์ที่แสดง">
                    <button type="button" class="seg-btn" data-nf="0" aria-pressed="false">ตอนนี้</button>
                    <button type="button" class="seg-btn" data-nf="30" aria-pressed="false">+30 นาที</button>
                    <button type="button" class="seg-btn" data-nf="60" aria-pressed="true">+1 ชม.</button>
                    <button type="button" class="seg-btn" data-nf="120" aria-pressed="false">+2 ชม.</button>
                    <button type="button" class="seg-btn" data-nf="180" aria-pressed="false">+3 ชม.</button>
                </div>
                <div id="nowcastPoint" class="layer-summary" aria-live="polite"></div>
                <div id="nowcastSummary" class="layer-summary"></div>
            </div>
            <div class="card">
                <label class="switch"><input type="checkbox" id="optRadar"><span></span>แสดงเรดาร์ฝนบนแผนที่</label>
                <div class="radar-player">
                    <button type="button" class="icon-btn" id="radarPlay" aria-label="เล่นภาพเรดาร์"><i class="fa-solid fa-play"></i></button>
                    <input type="range" id="radarSlider" min="0" max="0" value="0" aria-label="เวลาภาพเรดาร์">
                    <span class="radar-time" id="radarTime">--:--</span>
                </div>
                <p class="panel-note">ภาพเรดาร์จาก RainViewer (ตรวจวัดจริง ไม่ใช่การพยากรณ์) · สีอ่อนคือฝนเบา สีเข้มจนถึงแดง/ม่วงคือฝนหนัก · ซูมลึกกว่าระดับจังหวัดภาพจะขยายจากความละเอียดต้นทาง</p>
            </div>
            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optGauges"><span></span><strong>ฝนสะสมรายสถานี</strong></label>
                    <span class="src-tag">ทั่วประเทศ · สสน.</span>
                </div>
                <div class="seg seg-sm" id="gaugePeriod" aria-label="ช่วงเวลาสะสม">
                    <button type="button" class="seg-btn" data-gp="r1h" aria-pressed="false">1 ชม.</button>
                    <button type="button" class="seg-btn" data-gp="r3h" aria-pressed="false">3 ชม.</button>
                    <button type="button" class="seg-btn" data-gp="r24h" aria-pressed="true">24 ชม.</button>
                </div>
                <div id="gaugeSummary" class="layer-summary"></div>
            </div>
            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optWind"><span></span><strong>ลม (เคลื่อนไหว)</strong></label>
                    <span class="src-tag">Open-Meteo</span>
                </div>
                <p class="panel-note" id="windNote"></p>
            </div>
            <div class="card">
                <div class="card-head">
                    <label class="switch"><input type="checkbox" id="optCyclones"><span></span><strong>พายุหมุนเขตร้อน</strong></label>
                    <span class="src-tag">GDACS</span>
                </div>
                <div id="cycloneSummary" class="layer-summary"></div>
            </div>
            <div class="card">
                <div class="card-head"><strong>พยากรณ์พายุด้วย AI</strong><span class="src-tag">Google DeepMind</span></div>
                <p class="panel-note">Weather Lab แสดงเส้นทางพายุจากโมเดล WeatherNext (FNV3) เทียบกับโมเดลฟิสิกส์ — เปิดดูที่เว็บต้นทาง เพราะเงื่อนไขการใช้ข้อมูลพยากรณ์ล่วงหน้าไม่อนุญาตให้นำมาเผยแพร่ซ้ำบนเว็บสาธารณะ และเป็นข้อมูลทดลอง ไม่ใช่ประกาศเตือนภัยทางการ</p>
                <a class="btn btn-block" href="https://deepmind.google.com/science/weatherlab" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-arrow-up-right-from-square"></i> เปิด Weather Lab</a>
            </div>
        </div>
    </section>
</aside>

<!-- ปุ่มควบคุมแผนที่ -->
<div class="hub-mapctl" aria-label="ควบคุมแผนที่">
    <button type="button" class="ctl-btn" id="ctlZoomIn" aria-label="ซูมเข้า"><i class="fa-solid fa-plus"></i></button>
    <button type="button" class="ctl-btn" id="ctlZoomOut" aria-label="ซูมออก"><i class="fa-solid fa-minus"></i></button>
    <button type="button" class="ctl-btn" id="ctlLocate" aria-label="ตรวจใกล้ฉัน: น้ำท่วมและกล้องรอบตำแหน่งของฉัน" title="ตรวจใกล้ฉัน"><i class="fa-solid fa-location-arrow"></i></button>
    <button type="button" class="ctl-btn ctl-alert" id="ctlAlerts" aria-label="แจ้งเตือนเหตุใหม่" aria-expanded="false" aria-controls="alertPanel" title="แจ้งเตือนเหตุใหม่"><i class="fa-solid fa-bell"></i></button>
    <button type="button" class="ctl-btn ctl-report" id="ctlReport" aria-label="รายงานพื้นที่น้ำท่วม" aria-controls="reportCard" title="รายงานน้ำท่วม"><i class="fa-solid fa-bullhorn"></i></button>
    <button type="button" class="ctl-btn" id="ctlLayers" aria-label="ชั้นข้อมูล" aria-expanded="false" aria-controls="layersPop" title="ชั้นข้อมูล"><i class="fa-solid fa-layer-group"></i></button>
<?php if ($site['windy']): ?>
    <button type="button" class="ctl-btn" id="ctlWindy" aria-label="แผนที่อากาศ Windy: ลม ฝน อุณหภูมิ" title="แผนที่อากาศ Windy"><i class="fa-solid fa-wind"></i></button>
<?php endif; ?>
    <button type="button" class="ctl-btn" id="ctl3d" aria-label="ภาพ 3 มิติ: แท่งระดับน้ำคลองและถนน" title="ภาพ 3 มิติ"><i class="fa-solid fa-cube"></i></button>
    <button type="button" class="ctl-btn" id="ctlHelp" aria-label="สอนวิธีใช้งาน" title="สอนวิธีใช้งาน"><i class="fa-solid fa-question"></i></button>
<?php
    /*
     * รายการชั้นข้อมูล — แถวละชั้น: [id ของ checkbox, key ในทะเบียน H.App, ไอคอน, สี, ชื่อ, คำอธิบายสั้น, คำค้นเพิ่ม, ตัวเลือกย่อย]
     * ไอคอนขึ้นต้น ic- = สัญลักษณ์ SVG ของเว็บ (#ic-* ด้านบน) · อื่น ๆ = Font Awesome
     * ตัวเลือกย่อย: 'sub:<key>' = ตัวเลือกที่โมดูลลงทะเบียนเอง (A.sub) · 'mirror:<selector>' = ปุ่มเดียวกับในแผงด้านข้าง
     * id ของ checkbox ต้องคงเดิม — โมดูลใน features/ ผูกเหตุการณ์และ sync สถานะด้วย id เหล่านี้
     */
    $lpIcon = fn(string $icon) => str_starts_with($icon, 'ic-')
        ? '<svg class="ic" aria-hidden="true"><use href="#' . $icon . '"></use></svg>'
        : '<i class="fa-solid ' . $icon . '" aria-hidden="true"></i>';
    $lpGroups = [
        ['live', 'ภาพรวม · กล้อง · ข่าว', 'fa-video', [
            ['layerHexes', 'hexes', 'ic-hex', '#f97316', 'จุดรวมเหตุ (ช่องหกเหลี่ยม)', 'รวมเหตุ AI · เหตุบนถนน · รายงานน้ำ · ข่าว', 'hotspot hex hexagon density รวม หนาแน่น ภาพรวม', 'sub:hexes'],
            ['layerCameras', 'cameras', 'fa-video', '#38bdf8', 'กล้องวงจรปิด', 'ทุกหน่วยงาน · ภาพสดและภาพนิ่ง', 'cctv camera กล้อง', null, true],
            ['layerNews', 'news', 'fa-newspaper', '#fb7185', 'ข่าวและจุดที่เกิด', 'หมุดตามสถานที่ที่ข่าวระบุ', 'news ข่าว'],
        ]],
        ['travel', 'เดินทาง · ช่วยเหลือ', 'fa-car-side', [
            ['layerEvents', 'events', 'fa-person-circle-exclamation', '#f97316', 'เหตุการณ์ · พื้นที่คาดว่ารถติด', 'AI จำแนกจากข่าว · ชุมนุม งาน อุบัติเหตุ', 'event rally protest ชุมนุม ประท้วง งาน เทศกาล รถติด ai', 'mirror:#eventCats .chip'],
            ['layerTraffic', 'traffic', 'fa-traffic-light', '#22c55e', 'สภาพจราจรจริง', 'สีความเร็วบนถนน (Longdo) ทุก 2 นาที', 'traffic จราจร รถติด longdo'],
            ['layerIncidents', 'incidents', 'fa-car-burst', '#ef4444', 'เหตุบนถนน', 'น้ำท่วม · อุบัติเหตุ · ปิดถนน ทั่วประเทศ', 'incident accident อุบัติเหตุ ปิดถนน ไฟไหม้ ก่อสร้าง', 'sub:incidents'],
            ['layerOutages', 'outages', 'fa-plug-circle-xmark', '#facc15', 'ประกาศดับไฟ', 'ประกาศงดจ่ายไฟของ กฟน.', 'outage ไฟดับ ดับไฟ กฟน mea'],
            ['layerFlights', 'flights', 'fa-plane', '#a5b4fc', 'เครื่องบินที่กำลังบิน', 'ตำแหน่งสด', 'flight plane เครื่องบิน'],
            ['layerShelters', 'shelters', 'fa-people-roof', '#34d399', 'ศูนย์พักพิงชั่วคราว', 'ของ กทม. และที่ผู้ใช้เพิ่ม', 'shelter อพยพ ที่พัก'],
            ['layerParking', 'parking', 'fa-square-parking', '#60a5fa', 'ที่จอดรถ', 'จุดจอดรถในพื้นที่', 'parking จอดรถ'],
        ]],
        ['flood', 'น้ำท่วม', 'fa-house-flood-water', [
            ['layerGistda', 'gistda', 'fa-satellite', '#3b82f6', 'พื้นที่น้ำท่วมจากดาวเทียม', 'GISTDA · เลือกช่วง 1–30 วัน', 'gistda satellite ดาวเทียม', 'mirror:#gistdaPeriod .seg-btn'],
            ['layerTraffy', 'traffy', 'fa-bullhorn', '#f59e0b', 'รับแจ้งเหตุน้ำท่วม กทม.', 'เรื่องร้องเรียนจาก Traffy Fondue', 'traffy ร้องเรียน แจ้งเหตุ', 'mirror:#traffyPeriod .seg-btn'],
            ['layerCrowd', 'crowd', 'fa-users', '#2dd4bf', 'รายงานระดับน้ำจากประชาชน', 'Floodboard · ความลึกที่ผู้ใช้รายงาน', 'crowd floodboard รายงาน ประชาชน'],
            ['layerSensors', 'sensors', 'fa-tower-broadcast', '#22d3ee', 'เซนเซอร์น้ำท่วมถนน กทม.', 'ความลึกน้ำบนถนน (สด)', 'sensor เซนเซอร์ ถนน'],
            ['layerRoads', 'roads', 'fa-road-circle-xmark', '#0ea5e9', 'ถนนที่น้ำท่วม', 'ช่วงถนนที่มีรายงานน้ำท่วม', 'road ถนน'],
        ]],
        ['drain', 'ระบบระบายน้ำ · พื้นที่เสี่ยง', 'ic-pump', [
            ['layerInfra', 'infra', 'ic-pump', '#22d3ee', 'สถานีสูบน้ำ · ประตูระบายน้ำ', 'คันกั้นน้ำ · อุโมงค์ กทม. (ตำแหน่งอ้างอิง)', 'pump gate dyke tunnel สูบน้ำ ปั๊ม ประตูน้ำ ประตูระบาย คันกั้นน้ำ เขื่อนกั้นน้ำ อุโมงค์ ระบายน้ำ', 'sub:infra'],
            ['layerRisk', 'risk', 'fa-triangle-exclamation', '#f87171', 'พื้นที่เสี่ยง กทม.', 'แบบจำลองคาบ 10/25/100 ปี', 'risk เสี่ยง คาบ', 'mirror:#riskToggles input[data-risk]'],
            ['layerFreq', 'freq', 'fa-house-flood-water', '#a78bfa', 'น้ำท่วมซ้ำซาก', 'GISTDA · พื้นที่ท่วมบ่อย', 'repeat ซ้ำซาก gistda'],
            ['layerElev', 'elev', 'fa-mountain-sun', '#a3e635', 'ความสูงพื้นที่', 'ประมาณ · ช่วยดูที่ลุ่มต่ำ', 'elevation ความสูง ที่ลุ่ม dem'],
            ['layerHyacinth', 'hyacinth', 'fa-seedling', '#4ade80', 'ผักตบชวากีดขวางทางน้ำ', 'จากภาพดาวเทียม', 'hyacinth ผักตบ วัชพืช'],
        ]],
        ['water', 'แม่น้ำ · คลอง · เขื่อน', 'fa-water', [
            ['layerRivers', 'rivers', 'fa-water', '#38bdf8', 'เส้นแม่น้ำและทิศน้ำไหล', 'แม่น้ำสายหลักทั่วประเทศ', 'river แม่น้ำ'],
            ['layerCanalLines', 'canallines', 'fa-wave-square', '#67e8f9', 'เส้นคลองและทิศน้ำไหล', 'กทม.–ปริมณฑล', 'canal คลอง'],
            ['layerTw', 'tw', 'fa-gauge-high', '#60a5fa', 'สถานีแม่น้ำ · อัตราการไหล', 'สสน. · ชป.', 'thaiwater flow อัตราการไหล สถานี'],
            ['layerCanals', 'canals', 'fa-chart-line', '#22d3ee', 'ระดับน้ำคลอง กทม.', 'สด · มีแนวโน้มขึ้น/ลง', 'canal level คลอง ระดับน้ำ'],
            ['layerDdpm', 'ddpmwater', 'ic-gauge', '#fb923c', 'ระดับน้ำ · เกณฑ์เตือน ปภ.', 'ทั่วประเทศ ทุก 5 นาที', 'ddpm ปภ เตือน ระดับน้ำ'],
            ['layerStations', 'stations', 'fa-tower-observation', '#93c5fd', 'สถานีกรมทรัพยากรน้ำ / คลอง กทม.', 'ระดับน้ำรายสถานี', 'station สถานี dwr'],
            ['layerDams', 'dams', 'fa-bridge-water', '#3b82f6', 'น้ำในเขื่อนและอ่างเก็บน้ำ', '% ความจุ · ชป. · กฟผ.', 'dam เขื่อน อ่างเก็บน้ำ'],
        ]],
        ['rain', 'ฝน · พายุ · ลม', 'fa-cloud-showers-heavy', [
            ['layerRadar', 'radar', 'fa-satellite-dish', '#34d399', 'เรดาร์ฝน', 'ภาพเรดาร์ล่าสุด', 'radar เรดาร์ ฝน'],
            ['layerNowcast', 'nowcast', 'fa-cloud-sun-rain', '#a78bfa', 'คาดการณ์ฝน 3 ชม.', 'สทนช. · ทุก 10 นาที', 'nowcast คาดการณ์ ฝน'],
            ['layerGauges', 'gauges', 'fa-cloud-rain', '#38bdf8', 'ฝนสะสมรายสถานี', 'ทั่วประเทศ · เลือก 1/3/24 ชม.', 'rain gauge ฝน สะสม', 'mirror:#gaugePeriod .seg-btn'],
            ['layerCyclones', 'cyclones', 'fa-hurricane', '#f472b6', 'พายุหมุนเขตร้อน', 'ตำแหน่งและเส้นทางพยากรณ์', 'cyclone typhoon storm พายุ ไต้ฝุ่น'],
            ['layerWind', 'wind', 'fa-wind', '#e2e8f0', 'ลมผิวพื้น', 'เคลื่อนไหวตามทิศลม', 'wind ลม'],
        ]],
        ['env', 'อากาศ · แผ่นดินไหว', 'fa-temperature-half', [
            ['layerTemps', 'temps', 'fa-temperature-half', '#fb923c', 'สภาพอากาศ', 'อุณหภูมิ · ฝน · เมฆ · ลม · ความกดอากาศ', 'weather temperature อุณหภูมิ ลมหนาว อากาศ', 'mirror:#tempMetric .seg-btn'],
            ['layerAir', 'air', 'fa-smog', '#a3e635', 'คุณภาพอากาศ', 'AQI · PM2.5 · ก๊าซ รายชั่วโมง', 'air aqi pm2.5 ฝุ่น pm', 'mirror:#airParam .seg-btn'],
            ['layerQuakes', 'quakes', 'fa-house-crack', '#f97316', 'แผ่นดินไหว', 'กรมอุตุฯ · USGS', 'earthquake quake แผ่นดินไหว', 'mirror:#quakeRange .seg-btn'],
        ]],
        ['city', 'เมือง · หน่วยฉุกเฉิน', 'fa-city', [
            ['layerCityLife', 'citylife', 'fa-car-side', '#86efac', 'เมืองเคลื่อนไหว (ภาพจำลอง)', 'รถวิ่งตามสภาพจราจรจริง · รถสายตรวจ/รถพยาบาลจำลอง', 'animation simulation จำลอง รถวิ่ง เคลื่อนไหว รถตำรวจ รถพยาบาล สายตรวจ'],
            ['layerUnits', 'units', 'fa-building-shield', '#3b82f6', 'สถานีตำรวจ · โรงพยาบาล · ดับเพลิง', 'OpenStreetMap · ซูม 10 ขึ้นไป', 'police hospital fire station ตำรวจ โรงพยาบาล ดับเพลิง หน่วยฉุกเฉิน', 'sub:units'],
        ]],
        ['region', 'ภูมิภาคลุ่มน้ำโขง (CLMTV)', 'fa-earth-asia', [
            ['layerMekong', 'mekong', 'fa-earth-asia', '#38bdf8', 'แม่น้ำโขงสายหลัก', '24 สถานี MRC + พยากรณ์ 5 วัน', 'mekong mrc โขง'],
            ['layerPlants', 'plants', 'fa-bolt', '#facc15', 'โรงไฟฟ้า', 'สีตามเชื้อเพลิง · OSM', 'power plant โรงไฟฟ้า พลังงาน', 'sub:plants'],
            ['layerGrid', 'grid', 'ic-pylon', '#f43f5e', 'สายส่งไฟฟ้าแรงสูง', '≥ 100 kV · OSM', 'grid transmission สายส่ง ไฟฟ้า', 'sub:grid'],
            ['layerRegDams', 'regdams', 'fa-faucet-drip', '#60a5fa', 'เขื่อน · โรงผลิตน้ำประปา', 'ทั้งภูมิภาค · OSM', 'dam waterworks เขื่อน ประปา', 'sub:regdams'],
            ['layerBorders', 'borders', 'fa-road-barrier', '#f472b6', 'ด่านพรมแดน', 'OSM', 'border checkpoint ด่าน ชายแดน'],
            ['layerCheckpoints', 'checkpoints', 'fa-truck-fast', '#c084fc', 'การค้ารายด่าน', 'ชุดข้อมูลของจังหวัดชายแดน', 'trade การค้า ด่าน ส่งออก นำเข้า'],
            ['layerCorridors', 'corridors', 'fa-route', '#fbbf24', 'ระเบียงเศรษฐกิจ', 'ทางหลวงเอเชีย + โปรไฟล์แนว', 'corridor ระเบียง ทางหลวงเอเชีย'],
            ['layerNight', 'nightlights', 'fa-moon', '#fde68a', 'แสงไฟกลางคืน', 'NASA Black Marble รายวัน', 'night lights แสงไฟ กลางคืน ไฟดับ'],
            ['layerFires', 'fires', 'fa-fire', '#fb923c', 'จุดความร้อน (ไฟป่า · เผา)', 'NASA FIRMS 3 ดาวเทียม · 24 ชม.', 'fire hotspot firms ไฟป่า เผา หมอกควัน ฝุ่น จุดความร้อน'],
            ['layerAqRegion', 'aqregion', 'fa-smog', '#a3e635', 'ฝุ่น PM2.5 เมืองเพื่อนบ้าน', '42 เมือง · แบบจำลอง CAMS', 'pm2.5 aqi ฝุ่น หมอกควัน ลาว กัมพูชา เมียนมา เวียดนาม'],
        ]],
    ];
?>
    <div class="layers-pop" id="layersPop" role="dialog" aria-label="ชั้นข้อมูล" hidden>
        <div class="lp-head">
            <h2><i class="fa-solid fa-layer-group" aria-hidden="true"></i> ชั้นข้อมูล <span class="lp-on" id="lpOn" aria-live="polite"></span></h2>
            <button type="button" class="lp-btn" data-action="layers-off" title="ปิดทุกชั้นข้อมูล"><i class="fa-solid fa-eye-slash"></i> ปิดทั้งหมด</button>
            <button type="button" class="icon-btn lp-x" data-action="layers-close" aria-label="ปิดรายการชั้นข้อมูล"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div class="lp-tools">
            <label class="lp-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
                <input type="search" id="lpSearch" placeholder="ค้นหา เช่น สูบน้ำ ฝน ด่าน" autocomplete="off" aria-label="ค้นหาชั้นข้อมูล"></label>
            <button type="button" class="lp-btn" id="lpOnly" aria-pressed="false" title="แสดงเฉพาะชั้นที่เปิดอยู่"><i class="fa-solid fa-filter"></i> ที่เปิดอยู่</button>
        </div>
        <details class="lp-group" data-g="base" open>
            <summary><span class="lp-gi"><i class="fa-solid fa-map" aria-hidden="true"></i></span>แผนที่ฐาน<span class="lp-gn"></span></summary>
            <!-- แผนที่ฐาน: การ์ดพร้อมภาพตัวอย่าง (ภาพโหลดเมื่อเปิดแผงนี้) — แตะการ์ดเพื่อเปลี่ยน -->
            <div class="base-grid" id="baseSeg" role="group" aria-label="เลือกแผนที่ฐาน">
                <button type="button" class="base-card" data-base="dark" aria-pressed="true"><img loading="lazy" alt="" src="https://services.arcgisonline.com/arcgis/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/12/1890/3191"><span><i class="fa-solid fa-moon"></i> มืด</span></button>
                <button type="button" class="base-card" data-base="light" aria-pressed="false"><img loading="lazy" alt="" src="https://tile.openstreetmap.org/12/3191/1890.png"><span><i class="fa-solid fa-sun"></i> สว่าง</span></button>
                <button type="button" class="base-card" data-base="topo" aria-pressed="false"><img loading="lazy" alt="" src="https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/12/1890/3191"><span><i class="fa-solid fa-mountain"></i> ภูมิประเทศ</span></button>
                <button type="button" class="base-card" data-base="sat" aria-pressed="false"><img loading="lazy" alt="" src="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/12/1890/3191"><span><i class="fa-solid fa-satellite"></i> ดาวเทียม</span></button>
<?php if ($site['googleMapsKey'] !== ''): ?>
                <button type="button" class="base-card base-card-wide" data-base="gtraffic" aria-pressed="false" title="แผนที่ถนนของ Google พร้อมสีความติดขัด"><span><i class="fa-solid fa-traffic-light"></i> จราจร (Google)</span></button>
<?php endif; ?>
            </div>
            <label class="lp-row" data-k="boundary province district เขต จังหวัด อำเภอ" style="--c:#94a3b8">
                <span class="lp-ic"><?= $lpIcon('fa-vector-square') ?></span>
                <span class="lp-tx"><b>เส้นเขตประเทศ · จังหวัด · อำเภอ</b><small>ใช้ประกอบทุกชั้น</small></span>
                <input type="checkbox" id="layerBounds"><span class="lp-tg" aria-hidden="true"></span>
            </label>
        </details>
<?php foreach ($lpGroups as [$gKey, $gName, $gIcon, $rows]): ?>
        <details class="lp-group" data-g="<?= $gKey ?>">
            <summary><span class="lp-gi"><?= $lpIcon($gIcon) ?></span><?= htmlspecialchars($gName) ?><span class="lp-gn"></span></summary>
<?php foreach ($rows as $r): [$id, $key, $icon, $color, $title, $desc, $kw] = $r; $sub = $r[7] ?? null; $checked = !empty($r[8]); ?>
            <label class="lp-row" data-layer="<?= $key ?>" data-k="<?= htmlspecialchars($kw) ?>" style="--c:<?= $color ?>">
                <span class="lp-ic"><?= $lpIcon($icon) ?></span>
                <span class="lp-tx"><b><?= htmlspecialchars($title) ?></b><small><?= htmlspecialchars($desc) ?></small></span>
                <input type="checkbox" id="<?= $id ?>"<?= $checked ? ' checked' : '' ?>><span class="lp-tg" aria-hidden="true"></span>
            </label>
<?php if ($sub): [$subType, $subVal] = explode(':', $sub, 2); ?>
            <div class="lp-subs" data-for="<?= $id ?>" <?= $subType === 'sub' ? 'data-sub="' . $subVal . '"' : 'data-mirror="' . htmlspecialchars($subVal) . '"' ?> role="group" aria-label="ตัวเลือกของ<?= htmlspecialchars($title) ?>" hidden></div>
<?php endif; ?>
<?php endforeach; ?>
        </details>
<?php endforeach; ?>
        <p class="lp-empty" id="lpEmpty" hidden>ไม่พบชั้นข้อมูลที่ตรงกับคำค้น</p>
        <details class="lp-group lp-legend" data-g="legend">
            <summary><span class="lp-gi"><i class="fa-solid fa-shapes" aria-hidden="true"></i></span>สัญลักษณ์บนแผนที่</summary>
            <ul class="legend-list">
                <li><span class="lg-pin"><i class="fa-solid fa-video"></i></span>กล้องที่มีภาพสด (วิดีโอ)</li>
                <li><span class="lg-pin"><i class="fa-solid fa-camera"></i></span>กล้องภาพนิ่ง อัปเดตเป็นระยะ</li>
                <li><span class="lg-cluster">12</span>กลุ่มกล้อง — แตะเพื่อซูม</li>
                <li><span class="lg-icon" style="--c:#22d3ee"><?= $lpIcon('ic-pump') ?></span>สถานีสูบน้ำ</li>
                <li><span class="lg-icon" style="--c:#c4b5fd"><?= $lpIcon('ic-gate') ?></span>ประตูระบายน้ำ</li>
                <li><span class="lg-icon" style="--c:#facc15"><?= $lpIcon('ic-dyke') ?></span>คันป้องกันน้ำท่วม (เส้นทึบสีเหลือง)</li>
                <li><span class="lg-icon" style="--c:#f0abfc"><?= $lpIcon('ic-tunnel') ?></span>อุโมงค์ระบายน้ำ (เส้นประสีชมพู)</li>
                <li><span class="lg-icon" style="--c:#fb923c"><?= $lpIcon('ic-gauge') ?></span>สถานีวัดระดับน้ำ</li>
                <li><span class="lg-icon" style="--c:#f43f5e"><?= $lpIcon('ic-pylon') ?></span>สายส่งไฟฟ้าแรงสูง</li>
                <li><span class="lg-dot-sm"></span>จุดสีเล็ก = ซูมเข้าเพื่อดูเป็นไอคอน</li>
            </ul>
        </details>
    </div>
</div>

<!-- แจ้งเตือนเหตุใหม่ (features/alerts.js): การ์ดเด้งกลางจอด้านบน + รายการ/ติดตาม/ตั้งค่าที่ปุ่มกระดิ่ง -->
<div class="alert-stack" id="alertStack" aria-live="assertive"></div>
<section class="alert-panel" id="alertPanel" role="dialog" aria-modal="false" aria-labelledby="alertTitle" hidden>
    <header>
        <h2 id="alertTitle"><i class="fa-solid fa-bell"></i> แจ้งเตือนเหตุใหม่</h2>
        <button type="button" class="icon-btn" data-action="alerts-close" aria-label="ปิด"><i class="fa-solid fa-xmark"></i></button>
    </header>
    <div class="seg seg-sm" id="alertTabs" role="group" aria-label="รายการ">
        <button type="button" class="seg-btn" data-alert-tab="recent" aria-pressed="true"><i class="fa-solid fa-clock"></i> ล่าสุด</button>
        <button type="button" class="seg-btn" data-alert-tab="follow" aria-pressed="false"><i class="fa-solid fa-thumbtack"></i> ติดตาม <b id="alertFollowN"></b></button>
        <button type="button" class="seg-btn" data-alert-tab="settings" aria-pressed="false"><i class="fa-solid fa-sliders"></i> ตั้งค่า</button>
    </div>
    <div class="alert-body" id="alertBody"></div>
</section>

<!-- รายงานจากผู้ใช้: น้ำท่วม (บันทึกเป็นช่วงถนนทันที) หรือเพิ่มศูนย์พักพิง — เล็งจุดด้วยเป้ากลางแผนที่ -->
<section class="report-card" id="reportCard" role="dialog" aria-modal="false" aria-labelledby="reportTitle" hidden data-mode="flood">
    <header>
        <h2 id="reportTitle"><i class="fa-solid fa-bullhorn"></i> รายงานจากพื้นที่</h2>
        <button type="button" class="icon-btn" id="reportClose" aria-label="ปิดแบบรายงาน"><i class="fa-solid fa-xmark"></i></button>
    </header>
    <div class="seg" id="reportMode" role="group" aria-label="ประเภทรายงาน">
        <button type="button" class="seg-btn" data-rmode="flood" aria-pressed="true"><i class="fa-solid fa-water"></i> น้ำท่วม</button>
        <button type="button" class="seg-btn" data-rmode="shelter" aria-pressed="false"><i class="fa-solid fa-people-roof"></i> เพิ่มศูนย์พักพิง</button>
    </div>
    <p class="rc-pos" id="reportPos" aria-live="polite"></p>
    <button type="button" class="btn btn-sm" id="reportLocate"><i class="fa-solid fa-location-arrow"></i> ใช้ตำแหน่งของฉัน</button>

    <div class="rc-flood">
        <h3>ระดับน้ำ</h3>
        <div class="rc-chips" role="group" aria-label="ระดับน้ำ">
            <button type="button" class="chip" data-depth="ankle" aria-pressed="false">ข้อเท้า <small>~10 ซม.</small></button>
            <button type="button" class="chip" data-depth="shin" aria-pressed="false">ครึ่งแข้ง <small>~25</small></button>
            <button type="button" class="chip" data-depth="knee" aria-pressed="false">เข่า <small>~45</small></button>
            <button type="button" class="chip" data-depth="waist" aria-pressed="false">เอว <small>~80</small></button>
            <button type="button" class="chip" data-depth="chest" aria-pressed="false">อกขึ้นไป <small>120+</small></button>
        </div>
        <h3>รถผ่านได้ไหม <small>(ไม่บังคับ)</small></h3>
        <div class="rc-chips" role="group" aria-label="รถผ่านได้ไหม">
            <button type="button" class="chip" data-pass="all" aria-pressed="false">ผ่านได้ทุกคัน</button>
            <button type="button" class="chip" data-pass="big" aria-pressed="false">รถเล็กผ่านไม่ได้</button>
            <button type="button" class="chip" data-pass="none" aria-pressed="false">ผ่านไม่ได้</button>
        </div>
    </div>
    <div class="rc-shelter">
        <label class="rc-note"><span>ชื่อสถานที่</span>
            <input type="text" id="shelterName" maxlength="80" autocomplete="off" placeholder="เช่น วัด… · โรงเรียน… · ศาลาประชาคม…"></label>
        <div class="rc-two">
            <label class="rc-note"><span>รองรับได้ <small>(คน · ไม่บังคับ)</small></span>
                <input type="number" id="shelterCapacity" min="1" max="50000" inputmode="numeric" placeholder="เช่น 150"></label>
            <label class="rc-note"><span>เบอร์ติดต่อ <small>(ไม่บังคับ)</small></span>
                <input type="tel" id="shelterTel" maxlength="12" inputmode="tel" autocomplete="off" placeholder="เบอร์ของสถานที่"></label>
        </div>
    </div>
    <label class="rc-note"><span>หมายเหตุ <small>(ไม่บังคับ)</small></span>
        <input type="text" id="reportNote" maxlength="160" autocomplete="off" placeholder="เช่น ปากซอย 5 น้ำไหลแรง"></label>
    <input type="text" id="reportWebsite" class="rc-hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
    <button type="button" class="btn btn-primary btn-block" id="reportSend" disabled><i class="fa-solid fa-paper-plane"></i> ส่งรายงาน</button>
    <p class="panel-note rc-flood">ขึ้นแผนที่ทันที ถ้าจุดอยู่บนถนนจะบันทึกเป็นช่วงถนนน้ำท่วม อยู่ 24 ชั่วโมง โดยไม่ระบุชื่อ · อย่าพิมพ์ข้อมูลส่วนตัว · ไม่ใช่ช่องทางแจ้งเหตุฉุกเฉิน — เหตุด่วนโทร 191 · 199 · 1669</p>
    <p class="panel-note rc-shelter">ขึ้นแผนที่ทันที อยู่ 14 วัน โดยไม่ระบุชื่อผู้เพิ่ม · ใส่เฉพาะเบอร์ของสถานที่หรือผู้ดูแลที่ยินยอมให้เผยแพร่ · เพิ่มผิดกดปิดได้ที่หมุดของสถานที่นั้น</p>
</section>

<!-- แถบสถานะแหล่งข้อมูล -->
<footer class="hub-dock" aria-label="สถานะแหล่งข้อมูล">
    <div class="dock-sources" id="dockSources"></div>
    <div class="dock-attr">ภาพและข้อมูลเป็นของหน่วยงานต้นทาง · ระบบนี้ขอภาพเมื่อผู้ใช้เปิดดูเท่านั้น · <a href="api-docs">เอกสาร API</a></div>
</footer>

<!-- แผงกล้อง (เดสก์ท็อป: ขวา · มือถือ: เต็มจอ) -->
<section class="hub-sheet" id="camSheet" role="dialog" aria-modal="false" aria-labelledby="sheetTitle" hidden>
    <header class="sheet-head">
        <div class="sheet-head-text">
            <span class="sheet-kicker" id="sheetKicker"></span>
            <h2 id="sheetTitle">กล้อง</h2>
            <span class="sheet-sub" id="sheetSub"></span>
        </div>
        <button type="button" class="icon-btn" id="sheetClose" aria-label="ปิดแผงกล้อง (Esc)"><i class="fa-solid fa-xmark"></i></button>
    </header>

    <div class="sheet-body" id="sheetBody">
        <div class="player-wrap">
            <div class="player" id="sheetPlayer"></div>
            <div class="player-bar">
                <div class="seg seg-sm" id="modeSeg" role="radiogroup" aria-label="ชนิดภาพ">
                    <button type="button" class="seg-btn" data-mode="snapshot" role="radio" aria-checked="true"><i class="fa-solid fa-camera"></i> ภาพนิ่ง</button>
                    <button type="button" class="seg-btn" data-mode="live" role="radio" aria-checked="false"><i class="fa-solid fa-circle-play"></i> ดูสด</button>
                </div>
                <div class="player-actions">
                    <button type="button" class="icon-btn" id="btnRefresh" title="โหลดภาพใหม่" aria-label="โหลดภาพใหม่"><i class="fa-solid fa-rotate-right"></i></button>
                    <button type="button" class="icon-btn" id="btnFullscreen" title="ขยายเต็มจอ" aria-label="ขยายเต็มจอ"><i class="fa-solid fa-expand"></i></button>
                </div>
            </div>
            <p class="player-note" id="playerNote"></p>
        </div>

        <div class="sheet-nav">
            <button type="button" class="btn" id="btnPrev" aria-label="กล้องก่อนหน้า (←)"><i class="fa-solid fa-chevron-left"></i></button>
            <span id="navPos">–</span>
            <button type="button" class="btn" id="btnNext" aria-label="กล้องถัดไป (→)"><i class="fa-solid fa-chevron-right"></i></button>
        </div>

        <div class="sheet-actions">
            <button type="button" class="btn" id="btnFav" aria-pressed="false"><i class="fa-regular fa-star"></i><span>ติดตาม</span></button>
            <button type="button" class="btn" id="btnShare"><i class="fa-solid fa-share-nodes"></i><span>แชร์</span></button>
            <button type="button" class="btn" id="btnLocate"><i class="fa-solid fa-map-location-dot"></i><span>บนแผนที่</span></button>
            <a class="btn" id="btnSource" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-arrow-up-right-from-square"></i><span>ต้นทาง</span></a>
        </div>

        <div id="sheetWater"></div>
        <dl class="meta-list" id="sheetMeta"></dl>
        <p class="sheet-alt">ภาพไม่ขึ้นหรือค้าง? ดูกล้องบริเวณเดียวกันที่เว็บรวมกล้องอื่น:
            <a href="https://cctv.maholan.net/" target="_blank" rel="noopener noreferrer">Flood CCTV Thailand <i class="fa-solid fa-arrow-up-right-from-square"></i></a>
            <a href="https://world.tehx.dyndns.info/flood#tab=map" target="_blank" rel="noopener noreferrer">JK World Flood <i class="fa-solid fa-arrow-up-right-from-square"></i></a>
        </p>

        <h3 class="list-title">กล้องใกล้เคียง</h3>
        <ul class="near-list" id="nearList"></ul>
    </div>
</section>

<!-- ผนังกล้อง (ดูหลายกล้องพร้อมกัน) -->
<section class="hub-wall" id="camWall" role="dialog" aria-modal="true" aria-labelledby="wallTitle" hidden>
    <header class="wall-head">
        <div>
            <h2 id="wallTitle">ผนังกล้อง</h2>
            <p class="panel-sub" id="wallSub">ภาพนิ่งอัปเดตอัตโนมัติทุก 30 วินาที</p>
        </div>
        <div class="wall-tools">
            <div class="seg seg-sm" id="wallCols" aria-label="จำนวนคอลัมน์">
                <button type="button" class="seg-btn" data-cols="auto" aria-pressed="true">อัตโนมัติ</button>
                <button type="button" class="seg-btn" data-cols="2" aria-pressed="false">2</button>
                <button type="button" class="seg-btn" data-cols="3" aria-pressed="false">3</button>
                <button type="button" class="seg-btn" data-cols="4" aria-pressed="false">4</button>
            </div>
            <button type="button" class="icon-btn" id="wallClose" aria-label="ปิดผนังกล้อง"><i class="fa-solid fa-xmark"></i></button>
        </div>
    </header>
    <div class="wall-grid" id="wallGrid"></div>
</section>

<!-- ===== ดูภาพข่าวขนาดใหญ่ ===== -->
<div class="photo-view" id="photoView" role="dialog" aria-modal="true" aria-labelledby="photoTitle" hidden>
    <figure class="photo-card">
        <button type="button" class="icon-btn photo-close" id="photoClose" aria-label="ปิดภาพ"><i class="fa-solid fa-xmark"></i></button>
        <img id="photoImg" alt="" referrerpolicy="no-referrer">
        <figcaption>
            <strong id="photoTitle"></strong>
            <small id="photoMeta"></small>
            <div class="photo-actions">
                <a class="btn btn-primary" id="photoLink" href="#" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-arrow-up-right-from-square"></i> อ่านข่าวที่ต้นทาง</a>
                <button type="button" class="btn" id="photoLocate" data-news=""><i class="fa-solid fa-location-dot"></i> ดูบนแผนที่</button>
            </div>
            <small class="photo-credit">ภาพเป็นของสำนักข่าวต้นทาง แสดงเป็นภาพตัวอย่างประกอบลิงก์ข่าว</small>
        </figcaption>
    </figure>
</div>

<div class="hub-toast" id="hubToast" role="status" aria-live="polite"></div>

<script src="https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js"></script>
<script>window.HUB_SITE = <?= json_encode(['name' => $site['name'], 'tagline' => $site['tagline'], 'googleMapsKey' => $site['googleMapsKey'], 'windy' => $site['windy'],
    'announcement' => $adminSet['announcement'], 'defaultPreset' => $adminSet['defaultPreset']], JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?>;</script>
<script src="<?= asset_v('assets/js/hub/core.js') ?>"></script>
<script src="<?= asset_v('assets/js/hub/link.js') ?>"></script>
<script src="<?= asset_v('assets/js/hub/player.js') ?>"></script>
<script src="<?= asset_v('assets/js/hub/map.js') ?>"></script>
<script src="<?= asset_v('assets/js/hub/citysim.js') ?>"></script>
<script src="<?= asset_v('assets/js/hub/tour.js') ?>"></script>
<script src="<?= asset_v('assets/js/hub/rainfx.js') ?>"></script>
<script src="<?= asset_v('assets/js/hub/windy.js') ?>"></script>
<script src="<?= asset_v('assets/js/hub/scene.js') ?>"></script>
<script src="<?= asset_v('assets/js/hub/view3d.js') ?>"></script>
<script src="<?= asset_v('assets/js/hub/app.js') ?>"></script>
<?php foreach (['water', 'weather', 'flood', 'help', 'news', 'ai', 'hazards', 'ddpm', 'air', 'nowcast', 'events', 'alerts', 'hotspot', 'city', 'flights', 'region', 'report', 'timeline', 'near', 'guide', 'rain', 'live'] as $feature): ?>
<script src="<?= asset_v("assets/js/hub/features/$feature.js") ?>"></script>
<?php endforeach; ?>
</body>
</html>
