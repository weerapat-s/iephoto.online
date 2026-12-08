<?php
/**
 * Pathum Thani Smart Water Level Monitoring System
 * ศูนย์ตรวจจับระดับน้ำ เทศบาลเมืองปทุมธานี
 * 
 * Main Dashboard Entry Point (Desktop 1920x1080 Optimized & Fully Responsive)
 */
require_once __DIR__ . '/config/config.php';

$stationsJsonPath = __DIR__ . '/config/stations.json';
$stationsConfig = file_exists($stationsJsonPath) ? json_decode(file_get_contents($stationsJsonPath), true) : [];
$allStations = $stationsConfig['stations'] ?? [];
$defaultStationId = $stationsConfig['default'] ?? 'pathumthani';

$requestedStationId = isset($_GET['station']) ? preg_replace('/[^a-zA-Z0-9_\-]/', '', $_GET['station']) : $defaultStationId;
$activeStation = null;
foreach ($allStations as $s) {
    if ($s['id'] === $requestedStationId) {
        $activeStation = $s;
        break;
    }
}
if (!$activeStation) {
    foreach ($allStations as $s) {
        if ($s['id'] === $defaultStationId) {
            $activeStation = $s;
            break;
        }
    }
}
if (!$activeStation && !empty($allStations)) {
    $activeStation = $allStations[0];
}

$activeStationId = $activeStation['id'] ?? 'pathumthani';
$activeStationNameTh = $activeStation['name']['th'] ?? 'สวนเทพปทุม';
$activeStationWaterway = $activeStation['waterway'] ?? 'แม่น้ำเจ้าพระยา';
$activeStationTag = $activeStationNameTh . ' (' . $activeStationWaterway . ')';
?>
<!DOCTYPE html>
<html lang="th">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=5.0">
    <meta http-equiv="X-UA-Compatible" content="ie=edge">
    
    <!-- Active Station Context -->
    <script>
        window.INITIAL_STATION_ID = <?php echo json_encode($activeStationId); ?>;
        window.INITIAL_STATION = <?php echo json_encode($activeStation, JSON_UNESCAPED_UNICODE); ?>;

        // Global Safety Shield: Suppress Chrome DevTools internal soft-navigation / performance instrumentation bug
        window.addEventListener('error', function(e) {
            if (e && e.message && (e.message.includes("Cannot read properties of undefined (reading 'startTime')") || e.message.includes('reportAllChanges'))) {
                e.preventDefault();
                e.stopImmediatePropagation();
                return true;
            }
        }, true);
    </script>
    
    <!-- Primary Meta Tags -->
    <title><?php echo htmlspecialchars($activeStationNameTh); ?> | <?php echo SYSTEM_NAME_TH; ?></title>
    <meta name="title" content="<?php echo htmlspecialchars($activeStationNameTh); ?> | เทศบาลเมืองปทุมธานี">
    <meta name="description" content="ระบบตรวจจับระดับน้ำอัตโนมัติจากภาพกล้องวงจรปิด CCTV แบบ Real-Time ด้วย AI Computer Vision พร้อมระบบพยากรณ์ฝนและการแจ้งเตือนภัยน้ำท่วม เทศบาลเมืองปทุมธานี">
    <meta name="keywords" content="ระดับน้ำปทุมธานี, ตรวจจับระดับน้ำ, น้ำท่วมปทุมธานี, CCTV ปทุมธานี, AI Waterline Detection, Smart City Pathum Thani">
    <meta name="author" content="เทศบาลเมืองปทุมธานี">
    
    <!-- Open Graph / Facebook -->
    <meta property="og:type" content="website">
    <meta property="og:title" content="<?php echo htmlspecialchars($activeStationNameTh); ?> | เทศบาลเมืองปทุมธานี">
    <meta property="og:description" content="ตรวจสอบระดับน้ำแม่น้ำเจ้าพระยาแบบ Real-Time จากกล้อง CCTV วิเคราะห์ด้วย AI Computer Vision พร้อมการแจ้งเตือนระดับวิกฤต">
    
    <!-- Favicon & PWA Theme -->
    <link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🌊</text></svg>">
    <meta name="theme-color" content="#070d19">
    
    <!-- Google Fonts (Prompt & Inter) -->
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=Prompt:wght@300;400;500;600;700&display=swap" rel="stylesheet">
    
    <!-- Font Awesome Icons -->
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css" integrity="sha512-DTOQO9RWCH3ppGqcWaEA1BIZOC6xxalwEsw9c2QQeAIftl+Vegovlnee1c9QX4TctnWMn13TZye+giMm8e2LwA==" crossorigin="anonymous" referrerpolicy="no-referrer" />
    
    <!-- Leaflet GIS Map CSS -->
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css">

    <!-- Core Stylesheets -->
    <link rel="stylesheet" href="./assets/css/main.css">
    <link rel="stylesheet" href="./assets/css/glass.css">
    <link rel="stylesheet" href="./assets/css/dashboard.css?v=<?= filemtime(__DIR__ . '/assets/css/dashboard.css') ?>">
    <link rel="stylesheet" href="./assets/css/cctv-workspace.css?v=<?= filemtime(__DIR__ . '/assets/css/cctv-workspace.css') ?>">
</head>
<body class="liquid-glass-theme">

    <!-- Welcome/Landing Menu Modal -->
    <div class="glass-modal-backdrop" id="introMenuModal" style="display: flex; z-index: 9999;">
        <div class="glass-modal-dialog" style="max-width: 900px; width: 95%; background: rgba(10, 16, 30, 0.95); border: 1px solid rgba(239, 57, 97, 0.4); box-shadow: 0 20px 50px rgba(0,0,0,0.8), 0 0 30px rgba(239, 57, 97, 0.2);">
            <div class="modal-header" style="border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 15px; margin-bottom: 20px;">
                <div style="display: flex; align-items: center; gap: 15px;">
                    <div class="brand-emblem" style="width: 50px; height: 50px; font-size: 24px; background: rgba(239, 57, 97, 0.2); border: 1px solid #ef3961; color: #ef3961;">
                        <i class="fa-solid fa-droplet"></i>
                    </div>
                    <div>
                        <h2 style="margin: 0; color: #ffffff; font-size: 22px; font-weight: 700;">Flood Monitoring Dashboard</h2>
                        <span style="color: #ef3961; font-size: 14px;">กรุณาเลือกระบบที่ต้องการเข้าใช้งาน</span>
                    </div>
                </div>
                <button class="modal-close-btn" id="btnCloseIntroMenu" style="font-size: 28px; color: #fff;">&times;</button>
            </div>
            <div class="modal-body" style="padding: 10px 0;">
                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 20px;">
                    <!-- Feature 1 -->
                    <div class="feature-card" onclick="sessionStorage.setItem('introShown','true'); location.href='./#topic=water'" style="cursor: pointer; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.1); border-radius: 12px; overflow: hidden; transition: all 0.3s ease;">
                        <div style="height: 140px; background: url('https://images.unsplash.com/photo-1524661135-423995f22d0b?auto=format&fit=crop&q=80&w=600') center/cover; position: relative;">
                            <div style="position: absolute; inset: 0; background: linear-gradient(to top, rgba(10,16,30,1), transparent);"></div>
                            <i class="fa-solid fa-earth-asia" style="position: absolute; bottom: 15px; left: 15px; font-size: 24px; color: #00dcff;"></i>
                        </div>
                        <div style="padding: 15px;">
                            <h3 style="margin: 0 0 5px 0; color: #ffffff; font-size: 16px;">แผนที่ GIS & เรดาร์ฝน</h3>
                            <p style="margin: 0; color: var(--color-text-muted); font-size: 13px;">ดูระดับน้ำทั่วประเทศ, พื้นที่น้ำท่วมจากดาวเทียม และเรดาร์ฝนแบบสดๆ</p>
                        </div>
                    </div>
                    
                    <!-- Feature 2 -->
                    <div class="feature-card" onclick="sessionStorage.setItem('introShown','true'); location.href='./'" style="cursor: pointer; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.1); border-radius: 12px; overflow: hidden; transition: all 0.3s ease;">
                        <div style="height: 140px; background: url('https://images.unsplash.com/photo-1557597774-9d273605dfa9?auto=format&fit=crop&q=80&w=600') center/cover; position: relative;">
                            <div style="position: absolute; inset: 0; background: linear-gradient(to top, rgba(10,16,30,1), transparent);"></div>
                            <i class="fa-solid fa-video" style="position: absolute; bottom: 15px; left: 15px; font-size: 24px; color: #ef3961;"></i>
                        </div>
                        <div style="padding: 15px;">
                            <h3 style="margin: 0 0 5px 0; color: #ffffff; font-size: 16px;">กล้อง CCTV น้ำท่วม & จราจร</h3>
                            <p style="margin: 0; color: var(--color-text-muted); font-size: 13px;">ศูนย์กล้องเต็มจอ: ค้นหา 1,300+ กล้อง ดูภาพพร้อมระดับน้ำ และดูหลายกล้องพร้อมกัน</p>
                        </div>
                    </div>

                    <!-- Feature 3 -->
                    <div class="feature-card" onclick="closeIntroAndScroll('kmitlPanel')" style="cursor: pointer; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.1); border-radius: 12px; overflow: hidden; transition: all 0.3s ease;">
                        <div style="height: 140px; background: url('https://images.unsplash.com/photo-1541888086925-97cba2a3e031?auto=format&fit=crop&q=80&w=600') center/cover; position: relative;">
                            <div style="position: absolute; inset: 0; background: linear-gradient(to top, rgba(10,16,30,1), transparent);"></div>
                            <i class="fa-solid fa-graduation-cap" style="position: absolute; bottom: 15px; left: 15px; font-size: 24px; color: #ffb020;"></i>
                        </div>
                        <div style="padding: 15px;">
                            <h3 style="margin: 0 0 5px 0; color: #ffffff; font-size: 16px;">ระดับน้ำ สจล. & ลาดกระบัง</h3>
                            <p style="margin: 0; color: var(--color-text-muted); font-size: 13px;">เจาะลึกสถานการณ์น้ำในเขตลาดกระบังและภายในสถาบัน KMITL</p>
                        </div>
                    </div>
                </div>
            </div>
            <div style="text-align: center; margin-top: 25px;">
                <button class="glass-btn" id="btnEnterSite" style="background: rgba(239, 57, 97, 0.2); border: 1px solid #ef3961; color: #fff; padding: 12px 30px; font-size: 16px; border-radius: 8px; cursor: pointer;">
                    เข้าสู่หน้าแดชบอร์ดรวม <i class="fa-solid fa-arrow-right"></i>
                </button>
            </div>
        </div>
    </div>
    
    <script>
        // Check if intro has been shown this session
        document.addEventListener("DOMContentLoaded", () => {
            if (!sessionStorage.getItem("introShown")) {
                document.getElementById("introMenuModal").style.display = "flex";
            } else {
                document.getElementById("introMenuModal").style.display = "none";
            }
        });

        function closeIntroAndScroll(targetId) {
            document.getElementById('introMenuModal').style.display = 'none';
            sessionStorage.setItem("introShown", "true");
            
            setTimeout(() => {
                if (targetId === 'tww-external-links-panel') {
                    const el = document.querySelector('.tww-external-links-panel');
                    if (el) el.scrollIntoView({ behavior: 'smooth' });
                } else {
                    const el = document.getElementById(targetId);
                    if(el) el.scrollIntoView({ behavior: 'smooth' });
                }
            }, 300);
        }
        
        document.getElementById('btnCloseIntroMenu').addEventListener('click', () => {
            document.getElementById('introMenuModal').style.display = 'none';
            sessionStorage.setItem("introShown", "true");
        });
        document.getElementById('btnEnterSite').addEventListener('click', () => {
            document.getElementById('introMenuModal').style.display = 'none';
            sessionStorage.setItem("introShown", "true");
        });
    </script>
    <!-- Top Command Center Navigation Bar -->
    <header class="app-header glass-nav" id="mainHeader">
        <div class="header-container">
            <!-- Left: Municipality Brand -->
            <div class="brand-group">
                <div class="brand-emblem">
                    <i class="fa-solid fa-water-ladder emblem-icon"></i>
                </div>
                <div class="brand-titles">
                    <span class="brand-title-en">WATER LEVEL MONITORING CENTER 69</span>
                    <h1 class="brand-title-th"><?php echo SYSTEM_NAME_TH; ?></h1>
                    <span class="brand-station-tag"><i class="fa-solid fa-location-dot"></i> <?php echo htmlspecialchars($activeStationTag); ?></span>
                </div>
            </div>

            <!-- Right: System Live Stats & Controls -->
            <div class="header-controls">
                <div class="live-pill" id="systemLiveBadge">
                    <span class="pulsing-dot green"></span>
                    <span class="live-label">LIVE SYSTEM</span>
                </div>

                <!-- Clock -->
                <div class="clock-display" id="clockDisplay">
                    <span class="clock-time" id="currentTime">--:--:--</span>
                    <span class="clock-date" id="currentDate">--/--/----</span>
                </div>

                <!-- Sound Alert Toggle -->
                <button class="glass-btn btn-sound" id="btnSoundToggle" title="เปิด/ปิด เสียงแจ้งเตือน">
                    <i class="fa-solid fa-volume-xmark" id="soundIcon"></i>
                    <span id="soundLabel">เปิดเสียงเตือน</span>
                </button>

                <!-- In-Page Navigation Tabs (Single Page, No Page Reload) -->
                <a href="#cctvCard" class="glass-btn" title="กล้องตรวจวัดระดับน้ำสด">
                    <i class="fa-solid fa-video" style="color: #38ef7d;"></i>
                    <span>กล้องสด</span>
                </a>

                <a href="#realtimeChartCard" class="glass-btn" title="กราฟและสถิติระดับน้ำ">
                    <i class="fa-solid fa-chart-line" style="color: #5ac8fa;"></i>
                    <span>สถิติ/กราฟ</span>
                </a>

                <a href="#snapshotGalleryCard" class="glass-btn" title="บันทึกภาพถ่ายหลักฐานเตือนภัย">
                    <i class="fa-solid fa-images" style="color: #ffb020;"></i>
                    <span>ภาพหลักฐาน</span>
                </a>

                <a href="#twwBasinSection" class="glass-btn" title="แผนที่สถานการณ์น้ำระดับชาติ">
                    <i class="fa-solid fa-map-location-dot" style="color: #00dcff;"></i>
                    <span>แผนที่น้ำ &amp; 30 อันดับ</span>
                </a>

                <a href="./" class="glass-btn btn-national-cctv" title="ศูนย์กล้อง CCTV: ดูกล้องทุกแหล่งบนแผนที่เต็มจอ" style="background: rgba(0, 220, 255, 0.15); border-color: rgba(0, 220, 255, 0.4);">
                    <i class="fa-solid fa-video" style="color: #00dcff;"></i>
                    <span>ศูนย์กล้อง CCTV</span>
                </a>

                <a href="api-docs" class="glass-btn" title="เอกสาร API และแหล่งข้อมูลทั้งหมด — รวบรวมโดย wasurat dev">
                    <i class="fa-solid fa-book-open"></i>
                    <span>เอกสาร API</span>
                </a>

                <!-- ThaiWater National Standard API Button -->
                <button type="button" class="glass-btn btn-thaiwater" id="btnHeaderThaiWater" title="มาตรฐานข้อมูลน้ำแห่งชาติ สสน. (standard.thaiwater.net)">
                    <i class="fa-solid fa-cloud-arrow-down" style="color: #38ef7d;"></i>
                    <span>ThaiWater API</span>
                </button>

                <!-- System Architecture Map Button -->
                <button type="button" class="glass-btn btn-sysmap" id="btnHeaderSystemMap" title="แผนผังระบบตรวจวัดและเชื่อมโยงข้อมูล">
                    <i class="fa-solid fa-diagram-project" style="color: #00dcff;"></i>
                    <span>แผนผังระบบ</span>
                </button>

                <!-- Built-in Quick Admin & Calibration Modal Trigger -->
                <button type="button" class="glass-btn btn-admin" id="btnOpenAdminModal" title="ตั้งค่าระบบและสอบเทียบ">
                    <i class="fa-solid fa-sliders" style="color: #ffb020;"></i>
                    <span>ตั้งค่า/สอบเทียบ</span>
                </button>
            </div>
        </div>
    </header>

    <!-- Critical Alert Banner (Hidden by default, slides down in Critical Mode) -->
    <section class="critical-banner" id="criticalBanner" style="display: none;" role="alert">
        <div class="critical-banner-content">
            <i class="fa-solid fa-triangle-exclamation banner-icon"></i>
            <div class="banner-texts">
                <strong class="banner-title">คำเตือนภัยระดับน้ำวิกฤต (CRITICAL FLOOD WARNING)</strong>
                <span class="banner-desc" id="criticalBannerText">ระดับน้ำแม่น้ำเจ้าพระยาเกินเกณฑ์วิกฤต 2.50 ม. โปรดเตรียมการป้องกันน้ำท่วม</span>
            </div>
            <div class="banner-meta">
                <span id="criticalDetectedTime">ตรวจพบเมื่อ --:--:--</span>
                <button class="btn-banner-ack" id="btnDismissCritical">รับทราบ</button>
            </div>
        </div>
    </section>

    <!-- Multi-Station Switcher Bar (Mobile & Desktop) -->
    <div class="station-selector-bar" id="stationSelectorBar">
        <div class="station-selector-container">
            <div class="station-selector-label-group">
                <span class="station-selector-label"><i class="fa-solid fa-tower-broadcast"></i> สถานีตรวจวัดน้ำ:</span>
            </div>
            <div class="station-pills" id="stationPills">
                <button type="button" class="station-pill-btn active" data-station="pathumthani">
                    <span class="pill-dot yellow"></span>
                    <span class="pill-name">สวนเทพปทุม (ปทุมธานี)</span>
                    <span class="pill-badge" id="badge_pathumthani">2.20 ม. · เฝ้าระวัง</span>
                </button>
                <button type="button" class="station-pill-btn" data-station="rangsit">
                    <span class="pill-dot red"></span>
                    <span class="pill-name">รังสิต (ประตูน้ำจุฬาลงกรณ์)</span>
                    <span class="pill-badge" id="badge_rangsit">1.94 ม. · วิกฤต</span>
                </button>
                <button type="button" class="station-pill-btn" data-station="pathumbridge1">
                    <span class="pill-dot orange"></span>
                    <span class="pill-name">สะพานปทุมธานี 1</span>
                    <span class="pill-badge" id="badge_pathumbridge1">12.46 ม. · เฝ้าระวัง</span>
                </button>
                <button type="button" class="station-pill-btn" data-station="pathumbridge2">
                    <span class="pill-dot green"></span>
                    <span class="pill-name">สะพานปทุมธานี 2</span>
                    <span class="pill-badge" id="badge_pathumbridge2">10.80 ม. · ปกติ</span>
                </button>
            </div>
            <a href="#cctvCard" class="station-view-toggle-btn" title="เลื่อนไปที่กล้องถ่ายทอดสด">
                <i class="fa-solid fa-video"></i> สด CCTV
            </a>
            <button type="button" class="station-view-toggle-btn" id="btnNavHighwayCctv" onclick="window.WaterWatchMap && window.WaterWatchMap.openHighwayCctvModal && window.WaterWatchMap.openHighwayCctvModal()" title="เปิดคลังกล้องทางหลวง Longdo ทั่วไทย" style="background: rgba(245, 158, 11, 0.15); border-color: rgba(245, 158, 11, 0.4); color: #fbbf24;">
                <i class="fa-solid fa-road"></i> กล้องทางหลวง (<span data-cctv-count="longdo">…</span>)
            </button>
        </div>
    </div>

    <!-- Mobile Glanceable Status Bar (< 768px Low Cognitive Load: สรุปสถานการณ์ใน 2 วินาที) -->
    <section class="mobile-glance-bar" id="mobileGlanceBar">
        <div class="mglance-header">
            <div class="mglance-station-wrap">
                <span class="mglance-dot green" id="mglanceDot"></span>
                <strong class="mglance-st-title" id="mglanceStationName"><?php echo htmlspecialchars($activeStationNameTh); ?></strong>
            </div>
            <div class="mglance-status-pill normal" id="mglanceStatusPill">
                <span id="mglanceStatusText">ปกติ</span>
            </div>
        </div>
        <div class="mglance-chips-grid">
            <div class="mglance-chip">
                <span class="mglance-chip-label">ระดับน้ำสด</span>
                <strong class="mglance-chip-val text-success" id="mglanceWaterLevel">2.20 ม.</strong>
            </div>
            <div class="mglance-chip clickable" id="mglanceRainItem" title="แตะเพื่อเปิดเรดาร์ฝน / ดาวเทียม IR / ชั้นลม บนแผนที่">
                <span class="mglance-chip-label"><i class="fa-solid fa-satellite-dish text-info"></i> เรดาร์ &amp; พายุ</span>
                <strong class="mglance-chip-val text-info" id="mglanceRainStatus">เรดาร์สด &rarr;</strong>
            </div>
            <div class="mglance-chip">
                <span class="mglance-chip-label"><i class="fa-solid fa-water text-primary"></i> C.29 บางไทร</span>
                <strong class="mglance-chip-val" id="mglanceFlowVal">1,420 m³/s</strong>
            </div>
        </div>
    </section>

    <!-- Mobile Segmented Navigation Controller (ปุ่มสลับ 4 โหมดหลัก 1-Tap ไม่ต้องเลื่อนหา) -->
    <nav class="mobile-segmented-tabs" id="mobileSegmentedTabs" aria-label="หมวดหมู่การติดตามสถานการณ์น้ำ">
        <button type="button" class="mobile-tab-btn active" data-target="tab-cctv">
            <i class="fa-solid fa-video"></i>
            <span>กล้อง &amp; ระดับน้ำ</span>
        </button>
        <button type="button" class="mobile-tab-btn" data-target="tab-map">
            <i class="fa-solid fa-cloud-showers-heavy"></i>
            <span>เรดาร์ฝน &amp; แผนที่</span>
        </button>
        <button type="button" class="mobile-tab-btn" data-target="tab-stations">
            <i class="fa-solid fa-city"></i>
            <span>คลอง กทม. 50 เขต</span>
        </button>
        <button type="button" class="mobile-tab-btn" data-target="tab-dams">
            <i class="fa-solid fa-mountain-sun"></i>
            <span>เขื่อน &amp; ลุ่มน้ำ</span>
        </button>
        <button type="button" class="mobile-tab-btn" data-target="tab-kmitl">
            <i class="fa-solid fa-graduation-cap"></i>
            <span>สจล. (KMITL)</span>
        </button>
    </nav>

    <!-- Main Command Center Grid -->
    <main class="dashboard-main-grid" id="mainDashboard">
        
        <!-- ================= LEFT COLUMN: CCTV & VISION (65% on Desktop) ================= -->
        <section class="grid-col-left">
            
            <!-- CCTV Live Monitoring & Photo Capture Card -->
            <div class="glass-card cctv-monitoring-card" id="cctvCard">
                <div class="card-header">
                    <div class="card-title-group">
                        <i class="fa-solid fa-camera card-icon"></i>
                        <h2 class="card-title" id="cctvCardTitle">ภาพถ่ายตรวจวัดระดับน้ำและ CCTV (Water Level &amp; CCTV)</h2>
                    </div>
                    <div class="card-header-actions" style="display: flex; align-items: center; gap: 10px;">
                        <!-- View Mode Switcher: Photo Archive vs Live Stream -->
                        <div class="view-mode-tabs">
                            <button type="button" class="view-mode-btn active" id="btnModePhoto" title="ดูภาพถ่ายตรวจวัดความแม่นยำสูงพร้อมระดับน้ำ">
                                <i class="fa-solid fa-camera"></i> <span>ภาพถ่ายตรวจวัด</span>
                            </button>
                            <button type="button" class="view-mode-btn" id="btnModeCctv" title="ดูสตรีมวิดีโอสด">
                                <i class="fa-solid fa-video"></i> <span>สตรีมสด CCTV</span>
                            </button>
                        </div>
                        <div class="card-status-tags">
                            <span class="status-tag" id="cctvStreamStatus">
                                <span class="status-indicator green"></span>
                                <span class="status-text">ONLINE</span>
                            </span>
                            <span class="status-tag" id="aiVisionStatus">
                                <span class="status-indicator green"></span>
                                <span class="status-text">AI CALIBRATED</span>
                            </span>
                        </div>
                    </div>
                </div>

                <!-- 1. Photo Capture Viewport (Primary High Precision View) -->
                <div class="photo-viewport" id="photoViewport">
                    <div class="frame-box" id="frameBox">
                        <img id="frameImg" class="frame-img" src="" alt="Water Level Capture">
                        <canvas id="photoGridCanvas"></canvas>
                        
                        <!-- Calibrated Waterline Overlay -->
                        <div class="waterline-layer" id="waterlineLayer">
                            <div class="waterline-rule" id="waterlineRule"></div>
                            <div class="waterline-tag" id="waterlineTag">
                                <span class="pulse-dot"></span>
                                <span id="waterlineLevelText">ระดับน้ำ --.-- ม.</span>
                            </div>
                        </div>

                        <!-- Back to latest button -->
                        <button type="button" class="btn-back-latest" id="btnBackToLatest">
                            <i class="fa-solid fa-rotate-left"></i> ย้อนกลับไปภาพล่าสุด
                        </button>

                        <!-- Caption overlay bar -->
                        <div class="frame-caption-bar" id="camCaption">
                            <span><i class="fa-regular fa-clock"></i> กำลังโหลดภาพตรวจวัด...</span>
                        </div>
                    </div>
                </div>

                <!-- 2. Video Viewport with HUD Canvas Overlay (CCTV Live Stream) -->
                <div class="cctv-viewport-wrapper" id="videoViewport" style="display: none;">
                    <!-- CCTV Video Element -->
                    <video id="cctvVideo" playsinline autoplay muted crossorigin="anonymous" preload="auto"></video>
                    
                    <!-- Canvas Overlay for Waterline HUD -->
                    <canvas id="cctvHudCanvas" width="640" height="480"></canvas>

                    <!-- Offline / Reconnecting Overlay -->
                    <div class="cctv-state-overlay" id="cctvStateOverlay" style="display: none;">
                        <div class="state-icon-spinner">
                            <i class="fa-solid fa-satellite-dish fa-spin"></i>
                        </div>
                        <h3 class="state-title" id="cctvStateTitle">กำลังเชื่อมต่อสัญญาณ CCTV...</h3>
                        <p class="state-subtitle" id="cctvStateSubtitle">สตรีมจาก: <?php echo CCTV_DEFAULT_NAME; ?></p>
                        <button class="glass-btn btn-retry" id="btnRetryStream">
                            <i class="fa-solid fa-rotate-right"></i> ลองใหม่อีกครั้ง
                        </button>
                    </div>

                    <!-- Live HUD Floating Header -->
                    <div class="hud-floating-header" id="hudFloatingHeader">
                        <div class="hud-chip live-chip"><i class="fa-solid fa-circle"></i> LIVE</div>
                        <div class="hud-chip level-chip" id="hudLevelChip">ระดับน้ำ: --.-- ม.</div>
                        <div class="hud-chip status-chip" id="hudStatusChip">สถานะ: ปกติ</div>
                    </div>
                </div>

                <!-- CCTV / Photo Controls Bar -->
                <div class="cctv-control-bar">
                    <div class="cctv-info-item">
                        <span class="info-label">ระบบวัด:</span>
                        <span class="info-val text-cyan">AI Calibrated Gauge</span>
                    </div>
                    <div class="cctv-info-item">
                        <span class="info-label">ความคลาดเคลื่อน:</span>
                        <span class="info-val text-success">±1.5 cm</span>
                    </div>
                    <div class="cctv-actions">
                        <button class="glass-btn-sm" id="btnTogglePhotoGrid" title="เปิด/ปิด เส้นสเกลเสาวัดน้ำ"><i class="fa-solid fa-ruler-vertical" style="color: #38ef7d;"></i> เส้นวัดระดับ</button>
                        <button class="glass-btn-sm" id="btnZoomPhoto" title="ดูภาพขนาดใหญ่"><i class="fa-solid fa-expand"></i> ขยายภาพ</button>
                        <button class="glass-btn-sm" id="btnSnapshotNow" title="บันทึกภาพหน้าจอ"><i class="fa-solid fa-camera"></i> Snapshot</button>
                    </div>
                </div>

                <!-- 3. Horizontal Filmstrip Capture Scrubber -->
                <div class="capture-strip-container" id="captureStrip">
                    <div class="capture-strip-header">
                        <span class="strip-title"><i class="fa-solid fa-film"></i> ลำดับภาพถ่ายตรวจวัดล่าสุด (Capture Archive)</span>
                        <span class="strip-hint"><i class="fa-regular fa-hand-pointer"></i> คลิกที่ภาพเพื่อดูระดับน้ำย้อนหลัง</span>
                    </div>
                    <div class="capture-strip-scroll" id="captureStripScroll">
                        <!-- Loaded dynamically by PhotoViewer.renderStrip -->
                    </div>
                </div>
            </div>

            <!-- Cleaned Water Level Trend Chart with Interactive Photo Scrubbing -->
            <div class="glass-card chart-card" id="realtimeChartCard">
                <div class="card-header" style="flex-wrap: wrap; gap: 10px;">
                    <div class="card-title-group">
                        <i class="fa-solid fa-chart-line card-icon"></i>
                        <div>
                            <h2 class="card-title">กราฟระดับน้ำย้อนหลัง (Cleaned Hydro-Curve &amp; Interactive Scrubber)</h2>
                            <p style="font-size: 11.5px; color: var(--color-text-secondary); margin: 0;">
                                <i class="fa-solid fa-filter"></i> กรองจุดตรวจวัดที่ผิดพลาดออกแล้ว · คลิกที่จุดบนกราฟเพื่อดูภาพถ่ายตรวจวัดจริง
                            </p>
                        </div>
                    </div>
                    <div class="card-header-actions" style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap;">
                        <!-- Range Selector Tabs -->
                        <div class="time-range-filter" id="historyRangeFilter">
                            <button type="button" class="filter-chip active" data-days="1">24 ชม.</button>
                            <button type="button" class="filter-chip" data-days="3">3 วัน</button>
                            <button type="button" class="filter-chip" data-days="7">7 วัน</button>
                            <button type="button" class="filter-chip" data-days="30">30 วัน</button>
                        </div>
                        <label class="toggle-switch-label" style="display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; color: #cbd5e1; cursor: pointer;">
                            <input type="checkbox" id="chkShowFloodMarkers" checked style="accent-color: #00e5ff; cursor: pointer;">
                            <span>เกณฑ์เฝ้าระวัง &amp; สถิติน้ำท่วม</span>
                        </label>
                    </div>
                </div>

                <!-- 4 KPI Summary Cards Grid -->
                <div class="kpi-cards-grid">
                    <div class="kpi-card" id="kpiHigh">
                        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 2px;">
                            <span class="kpi-label"><i class="fa-solid fa-arrow-trend-up text-danger"></i> สูงสุด</span>
                            <span class="kpi-sub" id="kpiHighTime">--:--</span>
                        </div>
                        <div class="kpi-value text-danger" id="kpiHighVal">--.-- ม.</div>
                    </div>
                    <div class="kpi-card" id="kpiLow">
                        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 2px;">
                            <span class="kpi-label"><i class="fa-solid fa-arrow-trend-down text-success"></i> ต่ำสุด</span>
                            <span class="kpi-sub" id="kpiLowTime">--:--</span>
                        </div>
                        <div class="kpi-value text-success" id="kpiLowVal">--.-- ม.</div>
                    </div>
                    <div class="kpi-card" id="kpiAvg">
                        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 2px;">
                            <span class="kpi-label"><i class="fa-solid fa-calculator text-cyan"></i> ค่าเฉลี่ย</span>
                            <span class="kpi-sub">ม.รทก.</span>
                        </div>
                        <div class="kpi-value text-cyan" id="kpiAvgVal">--.-- ม.</div>
                    </div>
                    <div class="kpi-card" id="kpiChange">
                        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 2px;">
                            <span class="kpi-label"><i class="fa-solid fa-arrows-up-down text-warning"></i> สุทธิต่าง</span>
                            <span class="kpi-sub" id="kpiChangeRate">อัตราเปลี่ยนแปลง</span>
                        </div>
                        <div class="kpi-value" id="kpiChangeVal">--.-- cm</div>
                    </div>
                </div>

                <div class="chart-wrapper">
                    <canvas id="realtimeChart" height="230"></canvas>
                </div>
            </div>

            <!-- Historical Analytics & Dual-Axis Rainfall Correlation -->
            <div class="glass-card chart-card" id="historicalChartCard">
                <div class="card-header">
                    <div class="card-title-group">
                        <i class="fa-solid fa-chart-area card-icon"></i>
                        <h2 class="card-title">ความสัมพันธ์ระดับน้ำและปริมาณฝน (Water Level & Rainfall Correlation)</h2>
                    </div>
                    <div class="time-range-filter" id="timeRangeFilter">
                        <button class="filter-chip active" data-range="1H">1 ชม.</button>
                        <button class="filter-chip" data-range="6H">6 ชม.</button>
                        <button class="filter-chip" data-range="24H">24 ชม.</button>
                        <button class="filter-chip" data-range="7D">7 วัน</button>
                    </div>
                </div>
                <div class="chart-wrapper">
                    <canvas id="historicalChart" height="240"></canvas>
                </div>
            </div>

        </section>

        <!-- ================= RIGHT COLUMN: METRICS & GAUGE (35% on Desktop) ================= -->
        <section class="grid-col-right">

            <!-- Primary Current Water Level Card -->
            <div class="glass-card primary-level-card" id="currentLevelCard">
                <div class="card-header">
                    <div class="card-title-group">
                        <i class="fa-solid fa-gauge-high card-icon"></i>
                        <h2 class="card-title">ระดับน้ำปัจจุบัน (Water Level)</h2>
                    </div>
                    <span class="status-pill status-normal" id="statusBadge">ปกติ (NORMAL)</span>
                </div>

                <div class="level-main-display">
                    <div class="level-value-wrapper">
                        <span class="level-num" id="currentWaterLevel">--.--</span>
                        <span class="level-unit">ม.รทก.</span>
                    </div>

                    <!-- Rate of Rise / Falling Trend -->
                    <div class="trend-badge-group">
                        <div class="trend-pill" id="trendRatePill">
                            <i class="fa-solid fa-arrow-trend-up" id="trendIcon"></i>
                            <span id="trendRateText">+0.00 cm/ชม.</span>
                        </div>
                        <span class="trend-subtext" id="trendComparisonText">เทียบ 1 ชม. ก่อน</span>
                    </div>
                </div>

                <!-- Threshold Progress Indicator -->
                <div class="threshold-indicator-bar">
                    <div class="threshold-marker mark-normal" id="trackMarkNormal" style="left: 0%;">0.0m</div>
                    <div class="threshold-marker mark-warning" id="trackMarkWarn" style="left: 73.3%;">เตือนภัย 2.20m</div>
                    <div class="threshold-marker mark-critical" id="trackMarkCrit" style="left: 83.3%;">วิกฤต 2.50m</div>
                    <div class="threshold-marker mark-max" id="trackMarkMax" style="left: 100%;">3.0m</div>
                    <div class="progress-track">
                        <div class="progress-fill" id="levelProgressFill" style="width: 0%;"></div>
                    </div>
                </div>

                <!-- Last Update Metadata -->
                <div class="card-footer-meta">
                    <span><i class="fa-regular fa-clock"></i> อัปเดตล่าสุด: <strong id="lastDetectionTime">--:--:--</strong></span>
                    <span><i class="fa-solid fa-satellite-dish" style="color: #38ef7d;"></i> แหล่งข้อมูล: <strong style="color: #38ef7d;" id="waterSourceLabel">pathum-water.iaunn.com (ทางการ)</strong></span>
                </div>
            </div>

            <!-- Vertical Liquid Glass Water Gauge & Weather Duo Grid -->
            <div class="metrics-split-grid">
                
                <!-- Vertical Liquid Water Gauge -->
                <div class="glass-card gauge-card" id="waterGaugeCard">
                    <div class="card-header">
                        <h3 class="card-title-sm"><i class="fa-solid fa-water"></i> มาตรวัดระดับน้ำ</h3>
                        <span class="gauge-max-tag" id="gaugeMaxTag">3.00 ม.</span>
                    </div>
                    <div class="vertical-gauge-container">
                        <div class="gauge-scale" id="gaugeScaleContainer">
                            <span class="scale-point point-top" id="scalePointTop">3.00m</span>
                            <span class="scale-point point-crit" id="scalePointCrit">2.50m (วิกฤต)</span>
                            <span class="scale-point point-warn" id="scalePointWarn">2.20m (เตือนภัย)</span>
                            <span class="scale-point point-mid" id="scalePointMid">2.00m</span>
                            <span class="scale-point point-bot" id="scalePointBot">1.00m</span>
                        </div>
                        
                        <div class="gauge-glass-tube">
                            <!-- Reference horizontal lines -->
                            <div class="tube-ref-line line-critical" id="tubeRefCrit" style="bottom: 83.3%;"></div>
                            <div class="tube-ref-line line-warning" id="tubeRefWarn" style="bottom: 73.3%;"></div>
                            
                            <!-- Liquid Water Element with Sine Waves -->
                            <div class="liquid-water" id="liquidWater" style="height: 45%;">
                                <div class="water-wave wave-back"></div>
                                <div class="water-wave wave-front"></div>
                                <div class="water-reflection"></div>
                            </div>
                        </div>
                    </div>
                    <div class="gauge-card-footer" style="padding: 10px 16px 14px; font-size: 11px; color: var(--color-text-muted); display: flex; align-items: center; justify-content: space-between; border-top: 1px solid rgba(255,255,255,0.06); margin-top: auto;">
                        <span><i class="fa-solid fa-circle-check" style="color: #38ef7d;"></i> ข้อมูลทางการ</span>
                        <a href="https://pathum-water.iaunn.com/" target="_blank" rel="noopener" style="color: #38ef7d; font-weight: 500; text-decoration: none; display: inline-flex; align-items: center; gap: 4px;">
                            <span>iaunn.com</span> <i class="fa-solid fa-arrow-up-right-from-square" style="font-size: 9px;"></i>
                        </a>
                    </div>
                </div>

                <!-- Weather & Rainfall Card -->
                <div class="glass-card weather-card" id="weatherCard">
                    <div class="card-header">
                        <h3 class="card-title-sm"><i class="fa-solid fa-cloud-sun-rain"></i> สภาพอากาศ & ปริมาณฝน</h3>
                        <span class="weather-station-tag" id="weatherCityTag"><?php echo WEATHER_CITY; ?></span>
                    </div>

                    <div class="weather-content">
                        <!-- Big Rain Intensity Icon & Amount -->
                        <div class="weather-hero">
                            <div class="weather-icon-wrapper" id="weatherIconWrapper">
                                <i class="fa-solid fa-cloud-showers-heavy" id="weatherHeroIcon"></i>
                            </div>
                            <div class="rain-metric-display">
                                <span class="rain-metric-val" id="rainfallVal">0.0</span>
                                <span class="rain-metric-unit">มม.</span>
                                <span class="rain-status-text" id="rainStatusText">ไม่มีฝนตก</span>
                            </div>
                        </div>

                        <!-- Atmospheric Grid -->
                        <div class="weather-subgrid">
                            <div class="weather-sub-item">
                                <i class="fa-solid fa-temperature-half sub-icon"></i>
                                <div>
                                    <span class="sub-label">อุณหภูมิ</span>
                                    <strong class="sub-val" id="weatherTempVal">-- °C</strong>
                                </div>
                            </div>
                            <div class="weather-sub-item">
                                <i class="fa-solid fa-droplet sub-icon"></i>
                                <div>
                                    <span class="sub-label">ความชื้นสัมพัทธ์</span>
                                    <strong class="sub-val" id="weatherHumidityVal">-- %</strong>
                                </div>
                            </div>
                        </div>

                        <div class="weather-condition-note" id="weatherConditionNote">
                            <i class="fa-solid fa-circle-info"></i> <span id="weatherConditionText">กำลังตรวจสอบสภาพอากาศ...</span>
                        </div>

                        <!-- RainViewer Radar Map Shortcut Button -->
                        <a href="#twwLeafletMap" onclick="if(window.switchMobileTab) window.switchMobileTab('tab-map');" class="weather-radar-cta-btn" title="เปิดเรดาร์ตรวจฝนสด RainViewer บนแผนที่ GIS">
                            <i class="fa-solid fa-cloud-showers-water text-info"></i>
                            <span>ดูภาพเรดาร์ตรวจพบฝนสด RainViewer &rarr;</span>
                        </a>
                    </div>
                </div>

            </div>

            <!-- Recent Alert Events Timeline -->
            <div class="glass-card timeline-card" id="recentAlertsCard">
                <div class="card-header">
                    <div class="card-title-group">
                        <i class="fa-solid fa-clock-rotate-left card-icon"></i>
                        <h2 class="card-title">ประวัติการแจ้งเตือนล่าสุด (Recent Alerts)</h2>
                    </div>
                    <span class="badge-count" id="alertEventCount">0 รายการ</span>
                </div>
                <div class="timeline-list" id="alertTimelineList">
                    <div class="timeline-empty-state">
                        <i class="fa-solid fa-shield-heart"></i>
                        <p>ยังไม่มีรายงานเหตุการณ์เตือนภัย ระดับน้ำอยู่ในเกณฑ์ปกติ</p>
                    </div>
                </div>
            </div>

            <!-- Alert Snapshot Gallery Preview -->
            <div class="glass-card gallery-card" id="snapshotGalleryCard">
                <div class="card-header">
                    <div class="card-title-group">
                        <i class="fa-solid fa-images card-icon"></i>
                        <h2 class="card-title">ภาพหลักฐานระดับน้ำ (Evidence Snapshots)</h2>
                    </div>
                    <button class="glass-link-btn" id="btnViewAllSnapshots">ดูทั้งหมด <i class="fa-solid fa-chevron-right"></i></button>
                </div>
                <div class="snapshot-thumbnail-strip" id="snapshotGalleryStrip">
                    <div class="gallery-empty-state">
                        <i class="fa-solid fa-camera-retro"></i>
                        <span>ยังไม่มีภาพบันทึกเหตุการณ์เตือนภัย</span>
                    </div>
                </div>
            </div>

            <!-- System Diagnostics & Telemetry -->
            <div class="glass-card system-health-card" id="systemHealthCard">
                <div class="card-header">
                    <div class="card-title-group">
                        <i class="fa-solid fa-heart-pulse card-icon"></i>
                        <h3 class="card-title-sm">สถานะระบบ (System Diagnostics)</h3>
                    </div>
                    <span class="health-ok-pill" id="overallHealthPill"><i class="fa-solid fa-check"></i> พร้อมใช้งาน</span>
                </div>
                <div class="health-indicators-grid">
                    <div class="health-item">
                        <span class="health-dot" id="dotCctv"></span>
                        <span class="health-name">CCTV Stream:</span>
                        <strong class="health-val" id="valCctv">CONNECTING</strong>
                    </div>
                    <div class="health-item">
                        <span class="health-dot" id="dotAi"></span>
                        <span class="health-name">AI Vision Engine:</span>
                        <strong class="health-val" id="valAi">INITIALIZING</strong>
                    </div>
                    <div class="health-item">
                        <span class="health-dot" id="dotFirebase"></span>
                        <span class="health-name">Firebase DB:</span>
                        <strong class="health-val" id="valFirebase">READY</strong>
                    </div>
                    <div class="health-item">
                        <span class="health-dot" id="dotWeather"></span>
                        <span class="health-name">Weather API:</span>
                        <strong class="health-val" id="valWeather">READY</strong>
                    </div>
                    <div class="health-item">
                        <span class="health-dot" id="dotAudio"></span>
                        <span class="health-name">Audio Alert:</span>
                        <strong class="health-val" id="valAudio">STANDBY</strong>
                    </div>
                </div>
            </div>

        </section>

    </main>

    <!-- ================= THAILAND WATER WATCH & REGIONAL BASIN INTELLIGENCE ================= -->
    <section class="tww-basin-section glass-card" id="twwBasinSection" style="margin: 20px auto 40px; max-width: 1800px; width: calc(100% - 40px);">
        <div class="card-header tww-main-header">
            <div class="card-title-group">
                <i class="fa-solid fa-earth-asia card-icon text-info"></i>
                <div>
                    <h2 class="card-title">ศูนย์ติดตามสถานการณ์น้ำระดับชาติและลุ่มน้ำเจ้าพระยา (Thailand Water Watch)</h2>
                    <span class="card-subtitle">ข้อมูลตรวจวัดแบบเปิด Real-Time เชื่อมโยง สสน. (ThaiWater), กรมชลประทาน และ สำนักการระบายน้ำ กทม.</span>
                </div>
            </div>
            
            <div class="tww-header-meta">
                <div class="tww-live-tag">
                    <span class="status-indicator green" id="twwLiveDot"></span>
                    <span id="twwLiveStatusText">เชื่อมต่อ Thailand Water Watch...</span>
                </div>
                <span class="tww-countdown-tag"><i class="fa-solid fa-arrows-rotate"></i> ตรวจอีก <span id="twwCountdown">180s</span></span>
                <button class="glass-btn-sm" id="btnTwwRefresh" title="โหลดข้อมูลใหม่"><i class="fa-solid fa-rotate"></i> โหลดใหม่</button>
            </div>
        </div>

        <!-- KPI Strip -->
        <div class="tww-kpi-bar">
            <div class="tww-kpi-item">
                <span class="kpi-num" id="twwKpiTotal">--</span>
                <span class="kpi-label">สถานีตรวจวัดทั้งหมด</span>
            </div>
            <div class="tww-kpi-item">
                <span class="kpi-num text-success" id="twwKpiNormal">--</span>
                <span class="kpi-label">ระดับน้ำปกติ</span>
            </div>
            <div class="tww-kpi-item">
                <span class="kpi-num text-warning" id="twwKpiWarning">--</span>
                <span class="kpi-label">เกณฑ์เฝ้าระวัง</span>
            </div>
            <div class="tww-kpi-item">
                <span class="kpi-num text-danger" id="twwKpiCritical">--</span>
                <span class="kpi-label">วิกฤต / น้ำล้นตลิ่ง</span>
            </div>
        </div>

        <!-- Interactive Telemetry GIS Map & DWR 30 Ranking Split -->
        <div class="tww-map-panel">
            <div class="tww-map-toolbar">
                <div class="panel-subhead" style="margin-bottom: 0;">
                    <h3 class="panel-subhead-title"><i class="fa-solid fa-map-location-dot"></i> แผนที่เฝ้าระวังน้ำและกล้อง CCTV</h3>
                    <span class="badge-subhead" id="mapTotalStationsCount">กำลังโหลดจุดตรวจวัด 2,501 สถานี...</span>
                </div>

                <!-- Presets View Toolbar -->
                <!-- Presets View Toolbar -->
                <div class="map-presets-strip">
                    <span style="font-size: 11px; color: var(--color-text-muted); margin-right: 4px;">มุมมองด่วน:</span>
                    <button class="btn-map-preset active" data-preset="metropolitan"><i class="fa-solid fa-video"></i> กทม. และปริมณฑล</button>
                    <button class="btn-map-preset" data-preset="nonthaburi"><i class="fa-solid fa-location-dot"></i> นนทบุรี</button>
                    <button class="btn-map-preset" data-preset="thailand"><i class="fa-solid fa-earth-asia"></i> ประเทศไทย (ทั้งระบบ)</button>
                    <button class="btn-map-preset" data-preset="bangkok" style="border-color: rgba(255, 149, 0, 0.4);"><i class="fa-solid fa-city text-warning"></i> กทม. ครบ 50 เขต (307+ จุด)</button>
                    <button class="btn-map-preset" data-preset="pathumthani"><i class="fa-solid fa-crosshairs"></i> ปทุมธานี &amp; CCTV</button>
                    <button class="btn-map-preset" data-preset="basin"><i class="fa-solid fa-water"></i> ลุ่มน้ำเจ้าพระยา</button>
                </div>

                <div class="metro-workspace-actions">
                    <span><i class="fa-solid fa-circle-info"></i> คลิกหมุดกล้อง หรือเลือกจากรายชื่อ • สีหมุดแยกตามแหล่งข้อมูล</span>
                    <button type="button" class="glass-btn-sm" id="metroToggleList" aria-expanded="true" aria-controls="metroCameraPanel">ซ่อนรายชื่อกล้อง</button>
                    <button type="button" class="glass-btn-sm" id="metroToggleRanking" aria-expanded="false">อันดับระดับน้ำ</button>
                    <button type="button" class="glass-btn-sm" id="metroMapFullscreen"><i class="fa-solid fa-expand"></i> แผนที่เต็มจอ</button>
                    <a href="./" class="glass-btn-sm" style="border-color: #38bdf8; color: #fff; background: rgba(56, 189, 248, 0.22); font-weight: 600; text-decoration: none;"><i class="fa-solid fa-video"></i> เปิดศูนย์กล้อง (ใช้ง่ายกว่า)</a>
                </div>
                <details class="metro-map-options">
                    <summary><i class="fa-solid fa-layer-group"></i> ชั้นข้อมูลน้ำ ฝน และกล้องทั่วประเทศ</summary>
                <!-- Inline Layer Toggles & Status Filter -->
                <div class="map-filters-inline">
                    <label class="map-layer-check">
                        <input type="checkbox" id="toggleLayerCctv" checked>
                        <span><i class="fa-solid fa-video text-info"></i> กล้อง DWR (<span data-cctv-count="dwr">…</span> ตัว)</span>
                    </label>
                    <label class="map-layer-check">
                        <input type="checkbox" id="toggleLayerHighwayCctv" checked>
                        <span><i class="fa-solid fa-road" style="color: #f59e0b;"></i> กล้อง Longdo (<span data-cctv-count="longdo">…</span> ตัว)</span>
                    </label>
                    <label class="map-layer-check">
                        <input type="checkbox" id="toggleLayerBangkok" checked>
                        <span><i class="fa-solid fa-water text-warning"></i> ระดับน้ำคลอง กทม. ครบ 50 เขต (307 จุด)</span>
                    </label>
                    <label class="map-layer-check">
                        <input type="checkbox" id="toggleLayerBkkRain" checked>
                        <span><i class="fa-solid fa-cloud-showers-heavy" style="color: #38bdf8;"></i> วัดน้ำฝน กทม. (132 จุด)</span>
                    </label>
                    <label class="map-layer-check">
                        <input type="checkbox" id="toggleLayerStations" checked>
                        <span><i class="fa-solid fa-tower-broadcast text-success"></i> สถานีโทรมาตร DWR (2,501 จุด)</span>
                    </label>
                    <label class="map-layer-check">
                        <input type="checkbox" id="toggleLayerGistdaFlood" checked>
                        <span><i class="fa-solid fa-satellite" style="color: #00e5ff;"></i> น้ำท่วมดาวเทียม GISTDA (<span id="lblGistdaFloodZones">250 แปลง</span>)</span>
                    </label>
                    <label class="map-layer-check">
                        <input type="checkbox" id="toggleLayerDams" checked>
                        <span><i class="fa-solid fa-mountain-sun" style="color: #007aff;"></i> 35 เขื่อนหลัก RID</span>
                    </label>
                    <label class="map-layer-check">
                        <input type="checkbox" id="toggleLayerFlow" checked>
                        <span><i class="fa-solid fa-water" style="color: #00dcff;"></i> มวลน้ำหลาก C.2/C.13</span>
                    </label>

                    <!-- District Selector on Map -->
                    <select id="selMapBkkDistrict" class="tww-select" style="min-width: 175px; padding: 4px 8px; font-size: 11px; border-color: rgba(255, 149, 0, 0.4); color: #ffb020;">
                        <option value="">📍 เจาะลึกรายเขต กทม. (50 เขต)...</option>
                    </select>

                    <select id="mapFilterStatus" class="tww-select" style="min-width: 140px; padding: 4px 8px; font-size: 11px;">
                        <option value="all">ทุกระดับน้ำ (ทั้งหมด)</option>
                        <option value="overflow">เฉพาะล้นความจุ (≥100%)</option>
                        <option value="high">เฉพาะมาก (70-99%)</option>
                        <option value="normal">เฉพาะปกติ (30-69%)</option>
                        <option value="low">เฉพาะน้อย (10-29%)</option>
                        <option value="crit_low">เฉพาะน้ำวิกฤต (&lt;10%)</option>
                    </select>

                    <button class="glass-btn-sm" id="btnShowAllWaterStations" style="border-color: #10b981; color: #34d399; background: rgba(16, 185, 129, 0.16); font-weight: 700;">
                        <i class="fa-solid fa-water"></i> แสดงจุดวัดน้ำทั้งหมด (2,501+ จุด)
                    </button>
                    <button class="glass-btn-sm" id="btnOpenNationalCctvModal" style="border-color: #00dcff; color: #00dcff; background: rgba(0, 220, 255, 0.1);">
                        <i class="fa-solid fa-video"></i> กล้องน้ำ DWR (<span data-cctv-count="dwr">…</span> ตัว)
                    </button>
                    <button class="glass-btn-sm" id="btnOpenHighwayCctvModal" style="border-color: #f59e0b; color: #fbbf24; background: rgba(245, 158, 11, 0.12);">
                        <i class="fa-solid fa-road"></i> กล้อง Longdo (<span data-cctv-count="longdo">…</span> ตัว)
                    </button>
                </div>
                </details>
            </div>

            <!-- DWR GIS Map & Top 30 Ranking Split Layout -->
            <div class="dwr-map-layout-grid">
                <!-- Main Map Column -->
                <div class="dwr-map-main-column">
                    <div class="tww-map-container">
                        <aside class="metro-camera-panel" id="metroCameraPanel" aria-label="ค้นหาและเลือกกล้อง CCTV">
                            <div class="metro-panel-heading"><span class="metro-eyebrow">CCTV • กทม. และปริมณฑล</span><h3>เช็กภาพตามจุดเฝ้าระวัง</h3><span id="metroTotalCount">กำลังโหลดทะเบียนกล้อง…</span></div>
                            <div class="metro-camera-filters">
                                <label class="metro-search"><i class="fa-solid fa-magnifying-glass"></i><input id="metroCameraSearch" type="search" placeholder="ค้นหาจุด ถนน หรือรหัสกล้อง" aria-label="ค้นหากล้อง CCTV"></label>
                                <div class="metro-selects">
                                    <select id="metroCameraProvince" aria-label="จังหวัดของกล้อง"><option value="">ทุกจังหวัด</option><option value="กรุงเทพมหานคร">กรุงเทพมหานคร</option><option value="นนทบุรี">นนทบุรี</option><option value="ปทุมธานี">ปทุมธานี</option><option value="สมุทรปราการ">สมุทรปราการ</option><option value="สมุทรสาคร">สมุทรสาคร</option><option value="นครปฐม">นครปฐม</option></select>
                                    <select id="metroCameraProvider" aria-label="แหล่งข้อมูลกล้อง"><option value="">ทุกแหล่งข้อมูล</option><option value="floodbangkok">Flood Bangkok</option><option value="pakkret">ปากเกร็ด CCTV</option><option value="rangsit">รังสิต CCTV</option><option value="longdo">Longdo / iTIC</option><option value="dwr">กรมทรัพยากรน้ำ</option></select>
                                </div>
                                <div class="metro-filter-checks"><label><input type="checkbox" id="toggleLayerMetroCctv" checked> หมุดกล้อง</label><label><input type="checkbox" id="metroCameraInView" checked> เฉพาะในมุมมอง</label><button type="button" id="metroClearFilters">ล้าง</button></div>
                            </div>
                            <div class="metro-list-heading"><strong id="metroCameraCount" aria-live="polite">กำลังโหลด…</strong><button type="button" id="metroClearGroup" hidden>ดูทั้งหมด</button></div>
                            <div class="metro-camera-list" id="metroCameraList"><div class="metro-empty">กำลังโหลดพิกัดกล้อง…</div></div>
                            <div class="metro-pagination"><button type="button" id="metroCameraPrev" aria-label="กล้องหน้าก่อนหน้า">‹</button><span id="metroCameraPage">—</span><button type="button" id="metroCameraNext" aria-label="กล้องหน้าถัดไป">›</button></div>
                            <details class="metro-sources"><summary>แหล่ง CCTV เพิ่มเติม <span>8 ระบบ</span></summary><div id="metroSourceLinks"></div></details>
                            <div class="metro-registry"><span id="metroRegistryStatus" role="status">ทะเบียนพิกัด</span><button type="button" id="metroRefreshCameras" title="อัปเดตทะเบียนกล้อง"><i class="fa-solid fa-arrows-rotate"></i><span class="sr-only">อัปเดตทะเบียนกล้อง</span></button></div>
                        </aside>
                        <div id="twwLeafletMap"></div>
                        
                        <!-- RainViewer Weather Radar & Storm Center Floating Player Overlay -->
                        <div class="rainviewer-player-overlay" id="rainViewerPlayerOverlay">
                            <div class="rv-player-top">
                                <div class="rv-title-group" title="แตะเพื่อย่อ/ขยายแผง">
                                    <span class="rv-live-dot"></span>
                                    <strong class="rv-title"><i class="fa-solid fa-satellite-dish text-info"></i>
                                        <span class="rv-title-long">เรดาร์ฝน &amp; ศูนย์ติดตามพายุ</span>
                                        <span class="rv-title-short">เรดาร์ &amp; พายุ</span>
                                    </strong>
                                    <span class="rv-badge-time" id="rvFrameTimeBadge"><i class="fa-regular fa-clock"></i> โหลดข้อมูลเรดาร์...</span>
                                </div>
                                <button type="button" class="btn-rv-collapse" id="btnRvCollapse" aria-expanded="true" title="ย่อ/ขยายแผงเรดาร์–พายุ">
                                    <i class="fa-solid fa-chevron-down"></i>
                                </button>
                            </div>

                            <!-- แถบสลับชั้นข้อมูลสภาพอากาศ (เรดาร์ฝน / ดาวเทียม IR / ลมพื้น / ลมชั้นบน / เส้นทางพายุ / ปิดชั้น) ซ้อนทับได้อิสระ -->
                            <div class="rv-layer-control" id="rvLayerControl" role="group" aria-label="สลับชั้นข้อมูลสภาพอากาศ">
                                <button type="button" class="btn-rv-layer active" data-layer="radar" title="เรดาร์ฝนสด RainViewer (คลิกเพื่อเปิด/ปิด)">
                                    <i class="fa-solid fa-cloud-rain"></i> <span>เรดาร์ฝน</span>
                                </button>
                                <button type="button" class="btn-rv-layer" data-layer="satellite" title="ดาวเทียมอินฟราเรด Himawari-9 (คลิกเพื่อเปิด/ปิด)">
                                    <i class="fa-solid fa-satellite"></i> <span>ดาวเทียม IR</span>
                                </button>
                                <button type="button" class="btn-rv-layer" data-layer="wind10" title="สนามลมผิวพื้น 10 เมตร (คลิกเพื่อเปิด/ปิด)">
                                    <i class="fa-solid fa-wind"></i> <span>ลมพื้น</span>
                                </button>
                                <button type="button" class="btn-rv-layer" data-layer="wind250" title="ลมชั้นบน 250 hPa (เจ็ตสตรีม)">
                                    <i class="fa-solid fa-tornado"></i> <span>ลมชั้นบน</span>
                                </button>
                                <button type="button" class="btn-rv-layer" data-layer="cyclones" title="เส้นทางพายุหมุนเขตร้อน (GDACS)">
                                    <i class="fa-solid fa-hurricane"></i> <span>เส้นทางพายุ</span>
                                </button>
                                <button type="button" class="btn-rv-layer btn-rv-layer-off" data-layer="none" title="ปิดชั้นสภาพอากาศทั้งหมด (แสดงเฉพาะจุดวัดน้ำ)">
                                    <i class="fa-solid fa-eye-slash"></i> <span>ปิดชั้น</span>
                                </button>
                            </div>
                            <div class="rv-layer-control-hint" id="rvLayerControlHint">
                                <span class="rv-layer-count" id="rvLayerCount">
                                    <span class="rv-hint-dot" style="background:#00dcff; box-shadow: 0 0 8px #00dcff"></span>
                                    <span class="rv-hint-title">เรดาร์ฝน RainViewer</span>
                                    <span class="rv-hint-sep">·</span>
                                    <span class="rv-hint-desc">ตรวจวัดกลุ่มฝนสดแบบเรียลไทม์</span>
                                </span>
                            </div>

                            <!-- ระบบปรับความโปร่งใสชั้นสภาพอากาศ (เรดาร์/ลม/ดาวเทียม) เพื่อให้มองเห็นจุดวัดน้ำด้านล่างได้ชัดเจน -->
                            <div class="rv-opacity-control" id="rvOpacityControl">
                                <div class="rv-opacity-header">
                                    <span class="rv-opacity-title"><i class="fa-solid fa-circle-half-stroke"></i> ปรับความโปร่งใสชั้นสภาพอากาศ:</span>
                                    <span class="rv-opacity-val" id="rvOpacityValue">70%</span>
                                </div>
                                <div class="rv-opacity-row">
                                    <input type="range" class="rv-opacity-slider" id="rvOpacitySlider" min="10" max="100" value="70" step="5" aria-label="ปรับความโปร่งใสชั้นสภาพอากาศ">
                                    <div class="rv-opacity-quick-btns">
                                        <button type="button" class="btn-opacity-quick" data-op="35" title="โปร่งใสมาก (35%)">35%</button>
                                        <button type="button" class="btn-opacity-quick active" data-op="70" title="ค่าเริ่มต้น (70%)">70%</button>
                                        <button type="button" class="btn-opacity-quick" data-op="100" title="ทึบแสง 100%">100%</button>
                                    </div>
                                </div>
                            </div>

                            <div class="rv-storm-chips">
                                <span class="rv-storm-chip" id="rvStormInfo" style="display: none;"></span>
                                <button type="button" class="rv-storm-chip rv-storm-chip-clickable" id="rvCycloneAlert" style="display: none;"></button>
                                <span class="rv-zoom-hint" id="rvZoomHint" style="display: none;"></span>
                            </div>

                            <!-- แผงติดตามพายุหมุนเขตร้อน: รายชื่อพายุ + รายละเอียดลูกที่เลือก -->
                            <div class="rv-cyclone-panel" id="rvCyclonePanel" style="display: none;">
                                <div class="rv-cyclone-head">
                                    <span class="rv-cyclone-title"><i class="fa-solid fa-hurricane"></i> พายุหมุนเขตร้อน (GDACS)</span>
                                    <span class="rv-cyclone-summary" id="rvCycloneSummary">กำลังโหลดข้อมูลพายุ...</span>
                                </div>
                                <div class="rv-cyclone-list" id="rvCycloneList"></div>
                                <div class="rv-cyclone-detail" id="rvCycloneDetail"></div>
                            </div>

                            <div class="rv-player-controls">
                                <button type="button" class="btn-rv-ctrl" id="btnRvPlay" title="เล่น/หยุดภาพเคลื่อนไหว">
                                    <i class="fa-solid fa-play" id="iconRvPlay"></i>
                                </button>
                                <button type="button" class="btn-rv-ctrl" id="btnRvPrev" title="ย้อน 1 เฟรม">
                                    <i class="fa-solid fa-backward-step"></i>
                                </button>
                                <div class="rv-scrubber-wrap">
                                    <input type="range" class="rv-scrubber-slider" id="rvScrubberSlider" min="0" max="12" value="12" step="1" aria-label="แถบเวลาเรดาร์/พายุ">
                                    <div class="rv-scrubber-labels">
                                        <span id="rvLabelStart">ย้อนหลัง</span>
                                        <span class="rv-label-live" id="rvLabelLive">สด ปัจจุบัน</span>
                                        <span id="rvLabelEnd">คาดการณ์</span>
                                    </div>
                                </div>
                                <button type="button" class="btn-rv-ctrl" id="btnRvNext" title="ไป 1 เฟรม">
                                    <i class="fa-solid fa-forward-step"></i>
                                </button>
                            </div>

                            <div class="rv-intensity-legend" id="rvLegendBody">
                                <span class="rv-legend-label">ความแรงฝน (มม./ชม.)</span>
                                <div class="rv-legend-gradient rv-legend-gradient-rain"></div>
                                <div class="rv-legend-ticks">
                                    <span>เบา (เขียว)</span>
                                    <span>ปานกลาง (เหลือง)</span>
                                    <span>หนัก (ส้ม/แดง)</span>
                                    <span>รุนแรง (ม่วง)</span>
                                </div>
                            </div>
                        </div>

                        <!-- ปุ่มออกจากโหมดแผนที่เต็มจอ (แสดงเฉพาะเมื่อขยายแล้ว) -->
                        <button type="button" class="btn-exit-fullscreen" id="btnExitMapFullscreen" title="ออกจากโหมดเต็มจอ">
                            <i class="fa-solid fa-compress"></i> <span>ออกจากเต็มจอ</span>
                        </button>

                        <!-- Floating Controls on Map -->
                        <div class="dwr-floating-actions">
                            <button class="dwr-fab-btn" id="btnFabMapFullscreen" title="ขยายแผนที่เต็มจอ">
                                <i class="fa-solid fa-expand"></i>
                            </button>
                            <button class="dwr-fab-btn" id="btnFabBangkok" title="เจาะลึกสถานการณ์น้ำ กทม. ครบทุกเขต (50 เขต · 307 จุด)">
                                <i class="fa-solid fa-city"></i>
                                <span class="dwr-fab-badge" style="background: #ff9500;">50 เขต</span>
                            </button>
                            <button class="dwr-fab-btn" id="btnFabHighwayCctv" title="เปิดคลังกล้องทางหลวง Longdo ทั่วประเทศ">
                                <i class="fa-solid fa-road" style="color: #f59e0b;"></i>
                                <span class="dwr-fab-badge" style="background: #f59e0b;" data-cctv-count="longdo">…</span>
                            </button>
                            <button class="dwr-fab-btn" id="btnFabAllCctv" title="เปิดคลังกล้องน้ำ DWR ทั่วประเทศ">
                                <i class="fa-solid fa-video"></i>
                                <span class="dwr-fab-badge" data-cctv-count="dwr">…</span>
                            </button>
                            <button class="dwr-fab-btn" id="btnFabGistdaFlood" title="พื้นที่น้ำท่วมขังดาวเทียม GISTDA (3 วันล่าสุด)">
                                <i class="fa-solid fa-satellite" style="color: #00e5ff;"></i>
                                <span class="dwr-fab-badge" style="background: #00e5ff; color: #000;">GISTDA</span>
                            </button>
                            <button class="dwr-fab-btn" id="btnFabRidDams" title="35 เขื่อนหลัก กรมชลประทาน (RID)">
                                <i class="fa-solid fa-mountain-sun" style="color: #3b82f6;"></i>
                                <span class="dwr-fab-badge" style="background: #3b82f6;">35 เขื่อน</span>
                            </button>
                            <button class="dwr-fab-btn" id="btnFabResetThailand" title="ภาพรวมประเทศไทย (2,501 จุด)">
                                <i class="fa-solid fa-earth-asia"></i>
                            </button>
                        </div>
                    </div>

                    <!-- DWR Capacity Legend Bar matching exact screenshot -->
                    <div class="dwr-capacity-legend-bar">
                        <div class="dwr-legend-label">
                            <i class="fa-solid fa-gauge-high"></i> % ความจุลำน้ำ
                        </div>
                        <div class="dwr-legend-scale">
                            <div class="dwr-scale-segment seg-crit-low" title="น้อยกว่า 10%">
                                <span>น้ำวิกฤต (&lt;10%)</span>
                            </div>
                            <div class="dwr-scale-segment seg-low" title="10 - 29.9%">
                                <span>น้อย (10-29%)</span>
                            </div>
                            <div class="dwr-scale-segment seg-normal" title="30 - 69.9%">
                                <span>ปกติ (30-69%)</span>
                            </div>
                            <div class="dwr-scale-segment seg-high" title="70 - 99.9%">
                                <span>มาก (70-99%)</span>
                            </div>
                            <div class="dwr-scale-segment seg-overflow" title="100% ขึ้นไป">
                                <span>ล้นความจุ (≥100%)</span>
                            </div>
                        </div>
                        <!-- คำอธิบายแบบย่อสำหรับจอเล็กมาก (ซ่อนตัวเลขในแถบสีเพื่อไม่ให้อ่านยาก) -->
                        <div class="dwr-legend-caption-mobile">← น้ำวิกฤต · น้อย · ปกติ · มาก · ล้นความจุ →</div>
                        <div class="dwr-legend-cctv-hint">
                            <span class="dwr-cctv-legend-icon"><i class="fa-solid fa-video"></i></span>
                            <span>กล้อง DWR <span data-cctv-count="dwr">…</span> จุด</span>
                            <span style="opacity: 0.35;">|</span>
                            <span style="color: #ff9500; font-weight: 600;"><i class="fa-solid fa-water"></i> ระดับน้ำคลอง กทม. ครบ 50 เขต (307 จุด)</span>
                            <span style="opacity: 0.35;">|</span>
                            <span style="color: #38bdf8; font-weight: 600;"><i class="fa-solid fa-cloud-showers-heavy"></i> จุดวัดน้ำฝน กทม. (132 จุด)</span>
                        </div>
                    </div>
                </div>

                <!-- Right Sidebar: 30 อันดับสูงสุด % ความจุลำน้ำ matching user screenshot -->
                <div class="dwr-top30-sidebar">
                    <div class="top30-header">
                        <div class="top30-title-wrap">
                            <h3 class="top30-title"><i class="fa-solid fa-ranking-star text-warning"></i> 30 อันดับสูงสุด</h3>
                            <span class="top30-subtitle">% ความจุลำน้ำ</span>
                        </div>
                        <div class="top30-filter-dropdown">
                            <select id="selTopFilter" class="top30-select">
                                <option value="30">Top 30</option>
                                <option value="50">Top 50</option>
                                <option value="all_overflow">เฉพาะล้นความจุ (≥100%)</option>
                                <option value="all_high">ล้น &amp; มาก (≥70%)</option>
                            </select>
                        </div>
                    </div>

                    <div class="top30-search-box">
                        <i class="fa-solid fa-magnifying-glass top30-search-icon"></i>
                        <input type="text" id="top30SearchInput" placeholder="ค้นหาสถานี / จังหวัด..." class="top30-search-input">
                    </div>

                    <div class="top30-list-container" id="top30ListContainer">
                        <div class="top30-loading">
                            <i class="fa-solid fa-spinner fa-spin"></i> กำลังโหลด 30 อันดับสูงสุดจาก กรมทรัพยากรน้ำ...
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <!-- GISTDA Satellite Flood Detection & National Water Overview Banner -->
        <div class="gistda-flood-banner glass-panel" id="gistdaFloodBanner" style="margin-bottom: 24px; border-left: 4px solid #00e5ff; padding: 18px 20px;">
            <div class="panel-subhead" style="margin-bottom: 14px;">
                <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
                    <h3 class="panel-subhead-title" style="margin: 0; color: #00e5ff; font-size: 16px;">
                        <i class="fa-solid fa-satellite text-info"></i> รายงานพื้นที่น้ำท่วมขังตรวจวัดจากดาวเทียม (GISTDA 3 วันล่าสุด)
                    </h3>
                    <span class="badge-subhead" style="background: rgba(0, 229, 255, 0.15); color: #00e5ff; border: 1px solid rgba(0, 229, 255, 0.3);">
                        <i class="fa-solid fa-satellite-dish"></i> GISTDA Open API
                    </span>
                    <span class="badge-subhead" style="background: rgba(59, 130, 246, 0.15); color: #60a5fa; border: 1px solid rgba(59, 130, 246, 0.3);">
                        <i class="fa-solid fa-database"></i> กรมชลประทาน (RID)
                    </span>
                </div>
                <div style="display: flex; align-items: center; gap: 8px;">
                    <button type="button" class="glass-btn-sm" id="btnFocusFloodMap" style="border-color: #00e5ff; color: #00e5ff; background: rgba(0, 229, 255, 0.1); cursor: pointer;">
                        <i class="fa-solid fa-crosshairs"></i> ซูมดูจุดน้ำท่วมบนแผนที่
                    </button>
                    <button type="button" class="glass-btn-sm" id="btnOpenAllDamsModal" style="border-color: #3b82f6; color: #60a5fa; background: rgba(59, 130, 246, 0.1); cursor: pointer;">
                        <i class="fa-solid fa-mountain-sun"></i> ดูครบ 35 เขื่อนหลัก
                    </button>
                </div>
            </div>

            <div class="gistda-metrics-row" id="gistdaMetricsRow">
                <div class="gistda-metric-card">
                    <span class="gistda-m-label"><i class="fa-solid fa-draw-polygon" style="color: #00e5ff;"></i> พื้นที่น้ำท่วมสะสม</span>
                    <div class="gistda-m-val"><span id="gistdaTotalRai">5,576.9</span> <small>ไร่</small></div>
                    <span class="gistda-m-sub" id="gistdaTotalSqKm">≈ 8.92 ตร.กม.</span>
                </div>
                <div class="gistda-metric-card">
                    <span class="gistda-m-label"><i class="fa-solid fa-layer-group" style="color: #38bdf8;"></i> โซนน้ำท่วมขัง</span>
                    <div class="gistda-m-val"><span id="gistdaTotalZones">250</span> <small>แปลง</small></div>
                    <span class="gistda-m-sub">ตรวจพบจากภาพถ่ายดาวเทียม</span>
                </div>
                <div class="gistda-metric-card">
                    <span class="gistda-m-label"><i class="fa-solid fa-map-location-dot" style="color: #f59e0b;"></i> จังหวัดที่พบน้ำท่วม</span>
                    <div class="gistda-m-val"><span id="gistdaProvCount">5</span> <small>จังหวัด</small></div>
                    <span class="gistda-m-sub" id="gistdaProvList">บึงกาฬ, สกลนคร, หนองคาย, นครพนม, อุดรธานี</span>
                </div>
                <div class="gistda-metric-card">
                    <span class="gistda-m-label"><i class="fa-solid fa-mountain-sun" style="color: #3b82f6;"></i> ภาพรวม 35 เขื่อนหลัก (RID)</span>
                    <div class="gistda-m-val"><span id="ridDamStoragePct">70.4</span><small>%</small></div>
                    <span class="gistda-m-sub" id="ridDamStorageDesc">54,926 / 77,973 ล้าน ลบ.ม. (เฝ้าระวัง 12 เขื่อน)</span>
                </div>
            </div>

            <!-- Affected Provinces Chips -->
            <div class="gistda-provinces-chips" id="gistdaProvincesChips" style="margin-top: 14px; display: flex; flex-wrap: wrap; gap: 8px;">
                <!-- Populated by waterwatch.js / waterwatch-map.js -->
            </div>
        </div>

        <!-- 4 Major Dams & Central Flow Duo Grid -->
        <div class="tww-basin-split">
            <!-- Major Dams Panel -->
            <div class="tww-dams-panel">
                <div class="panel-subhead">
                    <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
                        <h3 class="panel-subhead-title"><i class="fa-solid fa-mountain-sun"></i> เขื่อนกักเก็บน้ำหลัก</h3>
                        <div class="dam-view-tabs" style="display: inline-flex; background: rgba(255,255,255,0.06); padding: 2px; border-radius: 20px; border: 1px solid rgba(255,255,255,0.1);">
                            <button type="button" class="btn-dam-tab active" id="tabDamsChaoPhraya" style="padding: 3px 10px; font-size: 11px; border-radius: 16px; border: none; background: #007aff; color: #fff; cursor: pointer;">4 เขื่อนเจ้าพระยา</button>
                            <button type="button" class="btn-dam-tab" id="tabDamsAll35" style="padding: 3px 10px; font-size: 11px; border-radius: 16px; border: none; background: transparent; color: #94a3b8; cursor: pointer;">35 เขื่อนหลัก RID</button>
                        </div>
                    </div>
                    <span class="badge-subhead" id="damSectionBadge">ปริมาตรน้ำ &amp; การระบาย</span>
                </div>
                <div class="tww-dams-grid" id="twwDamsGrid">
                    <!-- Populated by waterwatch.js -->
                </div>
            </div>

            <!-- Central River Flow & Top Rain -->
            <div class="tww-side-panel">
                <!-- Chao Phraya Flow points -->
                <div class="panel-subhead">
                    <h3 class="panel-subhead-title"><i class="fa-solid fa-water"></i> มวลน้ำหลากแม่น้ำเจ้าพระยา (River Flow)</h3>
                    <span class="badge-subhead">สถานี C.2 & C.13</span>
                </div>
                <div class="tww-flow-grid" id="twwFlowGrid">
                    <!-- Populated by waterwatch.js -->
                </div>

                <!-- 24-hr Rain Leaders -->
                <div class="panel-subhead" style="margin-top: 16px;">
                    <h3 class="panel-subhead-title"><i class="fa-solid fa-cloud-showers-heavy"></i> ปริมาณฝนสะสม 24 ชม. สูงสุด</h3>
                    <span class="badge-subhead">ภาคกลาง & กทม.-ปริมณฑล</span>
                </div>
                <div class="tww-rain-grid" id="twwRainGrid">
                    <!-- Populated by waterwatch.js -->
                </div>
            </div>
        </div>

        <!-- Watchlist Stations Table with Filters -->
        <div class="tww-stations-panel" style="margin-top: 24px;">
            <div class="tww-filter-toolbar">
                <div class="panel-subhead" style="margin-bottom: 0;">
                    <h3 class="panel-subhead-title"><i class="fa-solid fa-tower-broadcast"></i> จุดวัดระดับน้ำคลองและแม่น้ำ กทม. ครบ 50 เขต (307 จุด) & ปริมณฑล</h3>
                    <span class="badge-subhead" style="background: rgba(0, 220, 255, 0.15); color: #00dcff; border: 1px solid rgba(0, 220, 255, 0.3);">สำนักการระบายน้ำ กทม. (DDS BKK)</span>
                </div>

                <div class="tww-filters-group">
                    <div class="tww-search-box">
                        <i class="fa-solid fa-magnifying-glass"></i>
                        <input type="text" id="twwStationSearch" placeholder="พิมพ์ชื่อเขต, คลอง, หรือจุดวัดใน กทม. (เช่น สาทร, ดอนเมือง, ลาดกระบัง, แสนแสบ)...">
                    </div>
                    
                    <select id="twwFilterProvince" class="tww-select" style="min-width: 250px;">
                        <option value="bangkok" selected>กรุงเทพมหานคร (ครบทุกเขต 50 เขต · 307 จุด)</option>
                        <option value="all">ทุกพื้นที่ (กทม. &amp; ปริมณฑล ทั้งหมด)</option>
                        <option value="pathumthani">ปทุมธานี &amp; ริมเจ้าพระยา</option>
                    </select>

                    <select id="twwFilterStatus" class="tww-select">
                        <option value="all">ทุกสถานะ</option>
                        <option value="critical">🔴 เฉพาะวิกฤต/ล้นตลิ่ง</option>
                        <option value="warning">🟡 เฉพาะเฝ้าระวัง</option>
                        <option value="normal">🟢 เฉพาะปกติ</option>
                    </select>
                </div>
            </div>

            <!-- Quick District Filter Chips (Popular Bangkok Districts) -->
            <div class="bkk-district-chips" id="bkkQuickDistrictChips" style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 12px; margin-bottom: 12px; padding: 6px 12px; background: rgba(255, 255, 255, 0.02); border: 1px solid rgba(255, 255, 255, 0.05); border-radius: 8px;">
                <span style="font-size: 11px; color: var(--color-text-muted); font-weight: 600;"><i class="fa-solid fa-city text-warning"></i> เขตยอดนิยม:</span>
                <button type="button" class="btn-chip active" data-district="bangkok" style="padding: 3px 10px; font-size: 11px; border-radius: 20px; border: 1px solid rgba(255, 149, 0, 0.4); background: rgba(255, 149, 0, 0.15); color: #ffb020; cursor: pointer;">ทั้งหมด (50 เขต)</button>
                <button type="button" class="btn-chip" data-district="ดอนเมือง" style="padding: 3px 10px; font-size: 11px; border-radius: 20px; border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(255, 255, 255, 0.04); color: #ccc; cursor: pointer;">ดอนเมือง</button>
                <button type="button" class="btn-chip" data-district="ลาดกระบัง" style="padding: 3px 10px; font-size: 11px; border-radius: 20px; border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(255, 255, 255, 0.04); color: #ccc; cursor: pointer;">ลาดกระบัง</button>
                <button type="button" class="btn-chip" data-district="จตุจักร" style="padding: 3px 10px; font-size: 11px; border-radius: 20px; border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(255, 255, 255, 0.04); color: #ccc; cursor: pointer;">จตุจักร</button>
                <button type="button" class="btn-chip" data-district="บางเขน" style="padding: 3px 10px; font-size: 11px; border-radius: 20px; border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(255, 255, 255, 0.04); color: #ccc; cursor: pointer;">บางเขน</button>
                <button type="button" class="btn-chip" data-district="สาทร" style="padding: 3px 10px; font-size: 11px; border-radius: 20px; border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(255, 255, 255, 0.04); color: #ccc; cursor: pointer;">สาทร</button>
                <button type="button" class="btn-chip" data-district="พระนคร" style="padding: 3px 10px; font-size: 11px; border-radius: 20px; border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(255, 255, 255, 0.04); color: #ccc; cursor: pointer;">พระนคร</button>
                <button type="button" class="btn-chip" data-district="บางกะปิ" style="padding: 3px 10px; font-size: 11px; border-radius: 20px; border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(255, 255, 255, 0.04); color: #ccc; cursor: pointer;">บางกะปิ</button>
                <button type="button" class="btn-chip" data-district="คลองเตย" style="padding: 3px 10px; font-size: 11px; border-radius: 20px; border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(255, 255, 255, 0.04); color: #ccc; cursor: pointer;">คลองเตย</button>
                <button type="button" class="btn-chip" data-district="บางนา" style="padding: 3px 10px; font-size: 11px; border-radius: 20px; border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(255, 255, 255, 0.04); color: #ccc; cursor: pointer;">บางนา</button>
                <button type="button" class="btn-chip" data-district="หนองจอก" style="padding: 3px 10px; font-size: 11px; border-radius: 20px; border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(255, 255, 255, 0.04); color: #ccc; cursor: pointer;">หนองจอก</button>
                <button type="button" class="btn-chip" data-district="ภาษีเจริญ" style="padding: 3px 10px; font-size: 11px; border-radius: 20px; border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(255, 255, 255, 0.04); color: #ccc; cursor: pointer;">ภาษีเจริญ</button>
                <button type="button" class="btn-chip" data-district="ตลิ่งชัน" style="padding: 3px 10px; font-size: 11px; border-radius: 20px; border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(255, 255, 255, 0.04); color: #ccc; cursor: pointer;">ตลิ่งชัน</button>
            </div>

            <div id="twwStationsList">
                <!-- Table populated by waterwatch.js -->
            </div>
            
            <div class="tww-footer-note">
                <span id="twwLastUpdated">อัปเดตเมื่อ: --:--:--</span>
                <span class="source-credit">แหล่งข้อมูลอ้างอิง: <a href="https://thailandwaterwatch.investic.ai/" target="_blank" rel="noopener">Thailand Water Watch</a> | สำนักการระบายน้ำ กทม. | คลังข้อมูลน้ำแห่งชาติ ThaiWater</span>
            </div>
        </div>

        <!-- Additional CCTV Links for Bangkok and surrounding areas -->
        <div class="tww-external-links-panel glass-card" style="margin-top: 24px; border-left: 4px solid #ef3961; background: var(--glass-bg);">
            <div class="panel-subhead" style="margin-bottom: 16px; padding: 16px 20px; border-bottom: 1px solid rgba(255,255,255,0.05);">
                <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
                    <h3 class="panel-subhead-title" style="margin: 0; color: #ef3961; font-size: 16px;">
                        <i class="fa-solid fa-video" style="color: #ef3961;"></i> จุดเช็คกล้อง CCTV น้ำท่วม กทม. และปริมณฑล (รวมลิงก์ภายนอก)
                    </h3>
                </div>
            </div>
            
            <div class="external-links-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px; padding: 0 20px 20px;">
                <!-- Bangkok -->
                <div class="link-group-card" style="background: rgba(255,255,255,0.02); border: 1px solid rgba(255,255,255,0.05); border-radius: 12px; padding: 16px;">
                    <h4 style="color: #ffb020; font-size: 14px; margin-top: 0; margin-bottom: 12px; display: flex; align-items: center; gap: 8px;">
                        <i class="fa-solid fa-city"></i> กรุงเทพมหานคร (กทม.)
                    </h4>
                    <a href="https://floodbangkok.bangkok.go.th/" target="_blank" rel="noopener" class="glass-btn" style="display: flex; flex-direction: column; align-items: flex-start; text-align: left; margin-bottom: 10px; border-color: rgba(0, 122, 255, 0.3);">
                        <strong style="color: #5ac8fa;"><i class="fa-solid fa-water"></i> Flood Bangkok</strong>
                        <span style="font-size: 11px; color: var(--color-text-muted); margin-top: 4px; white-space: normal;">สำนักการระบายน้ำ กทม. ดูจุดน้ำท่วมถนนและข้อมูลกล้องในแผนที่</span>
                    </a>
                    <a href="https://cpudapp.bangkok.go.th/bmatraffic/" target="_blank" rel="noopener" class="glass-btn" style="display: flex; flex-direction: column; align-items: flex-start; text-align: left; margin-bottom: 10px; border-color: rgba(255, 149, 0, 0.3);">
                        <strong style="color: #ffb020;"><i class="fa-solid fa-car"></i> BMA Traffic CCTV</strong>
                        <span style="font-size: 11px; color: var(--color-text-muted); margin-top: 4px; white-space: normal;">กล้องจราจร กทม. ดูภาพถนนและทางแยกต่างๆ ทั่วกรุงเทพฯ</span>
                    </a>
                    <a href="https://world.tehx.dyndns.info/flood" target="_blank" rel="noopener noreferrer" class="glass-btn"><strong>World Flood CCTV</strong><span>เปิดระบบรวมกล้องเช็กน้ำท่วม</span></a>
                    <a href="https://traffic.longdo.com/" target="_blank" rel="noopener" class="glass-btn" style="display: flex; flex-direction: column; align-items: flex-start; text-align: left; margin-bottom: 10px; border-color: rgba(48, 209, 88, 0.3);">
                        <strong style="color: #30d158;"><i class="fa-solid fa-map"></i> Longdo Traffic</strong>
                        <span style="font-size: 11px; color: var(--color-text-muted); margin-top: 4px; white-space: normal;">แผนที่จราจร/รายงานน้ำท่วม เหตุการณ์บนถนน สภาพจราจร</span>
                    </a>
                    <a href="https://live.iticfoundation.org/" target="_blank" rel="noopener" class="glass-btn" style="display: flex; flex-direction: column; align-items: flex-start; text-align: left; border-color: rgba(255, 59, 48, 0.3);">
                        <strong style="color: #ff3b30;"><i class="fa-solid fa-video"></i> iTIC Live</strong>
                        <span style="font-size: 11px; color: var(--color-text-muted); margin-top: 4px; white-space: normal;">ดู CCTV และเหตุการณ์จราจรบนแผนที่</span>
                    </a>
                </div>

                <!-- Nonthaburi -->
                <div class="link-group-card" style="background: rgba(255,255,255,0.02); border: 1px solid rgba(255,255,255,0.05); border-radius: 12px; padding: 16px;">
                    <h4 style="color: #00dcff; font-size: 14px; margin-top: 0; margin-bottom: 12px; display: flex; align-items: center; gap: 8px;">
                        <i class="fa-solid fa-map-location-dot"></i> นนทบุรี
                    </h4>
                    <a href="https://www.thaiclouderp.com/CCTV_MONITOR/web/pakkred" target="_blank" rel="noopener" class="glass-btn" style="display: flex; flex-direction: column; align-items: flex-start; text-align: left; margin-bottom: 10px; border-color: rgba(0, 220, 255, 0.3);">
                        <strong style="color: #00dcff;"><i class="fa-solid fa-camera"></i> Pakkret CCTV</strong>
                        <span style="font-size: 11px; color: var(--color-text-muted); margin-top: 4px; white-space: normal;">เทศบาลนครปากเกร็ด (แจ้งวัฒนะ, ติวานนท์, ศรีสมาน)</span>
                    </a>
                    <a href="https://nkndatamap.nakornnont.go.th/public" target="_blank" rel="noopener" class="glass-btn" style="display: flex; flex-direction: column; align-items: flex-start; text-align: left; margin-bottom: 10px; border-color: rgba(0, 122, 255, 0.3);">
                        <strong style="color: #5ac8fa;"><i class="fa-solid fa-layer-group"></i> นครนนท์ GIS</strong>
                        <span style="font-size: 11px; color: var(--color-text-muted); margin-top: 4px; white-space: normal;">เทศบาลนครนนทบุรี แผนที่ข้อมูลเมือง CCTV</span>
                    </a>
                    <a href="https://traffic.longdo.com/" target="_blank" rel="noopener" class="glass-btn" style="display: flex; flex-direction: column; align-items: flex-start; text-align: left; border-color: rgba(48, 209, 88, 0.3);">
                        <strong style="color: #30d158;"><i class="fa-solid fa-map"></i> Longdo Traffic (นนทบุรี)</strong>
                        <span style="font-size: 11px; color: var(--color-text-muted); margin-top: 4px; white-space: normal;">ดู CCTV นอกเขตเทศบาล และรายงานน้ำท่วม</span>
                    </a>
                </div>

                <!-- Pathum Thani -->
                <div class="link-group-card" style="background: rgba(255,255,255,0.02); border: 1px solid rgba(255,255,255,0.05); border-radius: 12px; padding: 16px;">
                    <h4 style="color: #a259ff; font-size: 14px; margin-top: 0; margin-bottom: 12px; display: flex; align-items: center; gap: 8px;">
                        <i class="fa-solid fa-location-dot"></i> ปทุมธานี
                    </h4>
                    <a href="https://cdp.rangsitcity.go.th/" target="_blank" rel="noopener" class="glass-btn" style="display: flex; flex-direction: column; align-items: flex-start; text-align: left; margin-bottom: 10px; border-color: rgba(162, 89, 255, 0.3);">
                        <strong style="color: #a259ff;"><i class="fa-solid fa-video"></i> CCTV เทศบาลนครรังสิต</strong>
                        <span style="font-size: 11px; color: var(--color-text-muted); margin-top: 4px; white-space: normal;">เช็กสภาพพื้นที่รังสิตและถนนในเขตเทศบาล</span>
                    </a>
                    <a href="https://traffic.longdo.com/" target="_blank" rel="noopener" class="glass-btn" style="display: flex; flex-direction: column; align-items: flex-start; text-align: left; border-color: rgba(48, 209, 88, 0.3);">
                        <strong style="color: #30d158;"><i class="fa-solid fa-map"></i> Longdo Traffic (ปทุมธานี)</strong>
                        <span style="font-size: 11px; color: var(--color-text-muted); margin-top: 4px; white-space: normal;">รังสิต–นครนายก คลองหลวง ลำลูกกา และทางเชื่อม</span>
                    </a>
                </div>
            </div>
        </div>
    </section>

    <!-- Modal: Snapshot View & Detail -->
    <div class="glass-modal-backdrop" id="snapshotModal" style="display: none;">
        <div class="glass-modal-dialog">
            <div class="modal-header">
                <h3 class="modal-title"><i class="fa-solid fa-image"></i> ภาพหลักฐานการตรวจจับระดับน้ำ</h3>
                <button class="modal-close-btn" id="btnCloseSnapshotModal">&times;</button>
            </div>
            <div class="modal-body">
                <div class="modal-image-wrapper">
                    <img id="modalSnapshotImg" src="" alt="Snapshot Evidence">
                </div>
                <div class="modal-meta-grid">
                    <div class="modal-meta-item">
                        <span class="meta-label">เวลาที่ตรวจพบ:</span>
                        <strong class="meta-val" id="modalSnapshotTime">--</strong>
                    </div>
                    <div class="modal-meta-item">
                        <span class="meta-label">ระดับน้ำที่วัดได้:</span>
                        <strong class="meta-val text-warning" id="modalSnapshotLevel">--</strong>
                    </div>
                    <div class="modal-meta-item">
                        <span class="meta-label">สถานะการเตือนภัย:</span>
                        <strong class="meta-val" id="modalSnapshotStatus">--</strong>
                    </div>
                    <div class="modal-meta-item">
                        <span class="meta-label">ปริมาณน้ำฝนขณะนั้น:</span>
                        <strong class="meta-val" id="modalSnapshotRain">--</strong>
                    </div>
                </div>
            </div>
        </div>
    </div>

    <!-- Modal: Settings & Calibration (หน้าเดียวจบ ไม่ต้องไปหน้าอื่น) -->
    <div class="glass-modal-backdrop" id="adminSettingsModal" style="display: none;">
        <div class="glass-modal-dialog" style="max-width: 840px; width: 95%;">
            <div class="modal-header">
                <div style="display: flex; align-items: center; gap: 10px;">
                    <i class="fa-solid fa-sliders text-warning" style="font-size: 20px;"></i>
                    <h3 class="modal-title">ตั้งค่าระบบและการสอบเทียบ (Settings & Calibration)</h3>
                </div>
                <button class="modal-close-btn" id="btnCloseAdminModal">&times;</button>
            </div>
            <div class="modal-body" style="padding: 20px; max-height: 80vh; overflow-y: auto;">
                <!-- Tabs -->
                <div style="display: flex; gap: 8px; border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 12px; margin-bottom: 18px; flex-wrap: wrap;">
                    <button type="button" class="station-chip active" id="tabBtnCalib" style="padding: 6px 16px;"><i class="fa-solid fa-crosshairs"></i> สอบเทียบเสาวัด</button>
                    <button type="button" class="station-chip" id="tabBtnCameras" style="padding: 6px 16px;"><i class="fa-solid fa-video"></i> กล้อง 4 สถานี</button>
                    <button type="button" class="station-chip" id="tabBtnThresholds" style="padding: 6px 16px;"><i class="fa-solid fa-triangle-exclamation"></i> เกณฑ์เตือนภัย & ไซเรน</button>
                </div>

                <!-- Tab 1: Calibration -->
                <div id="tabContentCalib">
                    <p style="font-size: 13px; color: var(--color-text-secondary); margin-bottom: 14px;">
                        ปรับเทียบเส้นวัดระดับน้ำและพิกัดเสา ROI เพื่อให้ AI ตรวจจับผิวน้ำได้ตรงตามความเป็นจริง
                    </p>
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; font-size: 13px;">
                        <div class="form-group" style="display: flex; flex-direction: column; gap: 4px;">
                            <label style="color: var(--color-text-muted); font-size: 11px;">Pole X Min (ขอบซ้ายเสา px)</label>
                            <input type="number" id="cfgPoleXMin" value="286" style="background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.15); border-radius: 6px; padding: 8px; color: #fff; width: 100%;">
                        </div>
                        <div class="form-group" style="display: flex; flex-direction: column; gap: 4px;">
                            <label style="color: var(--color-text-muted); font-size: 11px;">Pole X Max (ขอบขวาเสา px)</label>
                            <input type="number" id="cfgPoleXMax" value="308" style="background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.15); border-radius: 6px; padding: 8px; color: #fff; width: 100%;">
                        </div>
                        <div class="form-group" style="display: flex; flex-direction: column; gap: 4px;">
                            <label style="color: var(--color-text-muted); font-size: 11px;">ROI Y Min (ยอดเสา px)</label>
                            <input type="number" id="cfgRoiYMin" value="210" style="background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.15); border-radius: 6px; padding: 8px; color: #fff; width: 100%;">
                        </div>
                        <div class="form-group" style="display: flex; flex-direction: column; gap: 4px;">
                            <label style="color: var(--color-text-muted); font-size: 11px;">ROI Y Max (ฐานเสา px)</label>
                            <input type="number" id="cfgRoiYMax" value="440" style="background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.15); border-radius: 6px; padding: 8px; color: #fff; width: 100%;">
                        </div>
                    </div>

                    <div style="margin-top: 16px; display: flex; gap: 10px; flex-wrap: wrap;">
                        <button type="button" class="glass-btn" id="btnQuickCalib220" style="background: rgba(0, 220, 255, 0.2); border-color: #00dcff; color: #fff;">
                            <i class="fa-solid fa-wand-magic-sparkles"></i> ⚡ ปรับเทียบตรงตามระดับน้ำจริง (2.20 ม. / Y=363)
                        </button>
                        <button type="button" class="glass-btn" id="btnTestCvDetect">
                            <i class="fa-solid fa-microchip"></i> ทดสอบตรวจจับ CV
                        </button>
                    </div>
                </div>

                <!-- Tab 2: Cameras -->
                <div id="tabContentCameras" style="display: none;">
                    <p style="font-size: 13px; color: var(--color-text-secondary); margin-bottom: 14px;">
                        สลับดูกล้องวงจรปิดหรือตรวจสอบการเชื่อมต่อสตรีมทั้ง 4 สถานี
                    </p>
                    <div style="display: flex; flex-direction: column; gap: 10px;">
                        <div style="background: rgba(255,255,255,0.04); padding: 12px 14px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.08); display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;">
                            <div>
                                <strong style="color: #fff; font-size: 14px;">สวนเทพปทุม (เทศบาลเมืองปทุมธานี)</strong>
                                <div style="font-size: 11px; color: var(--color-text-muted);">http://101.109.253.60:8999/playlist.m3u8 (Staff Gauge 640x480)</div>
                            </div>
                            <button type="button" class="glass-btn-sm active" onclick="if(window.StationsSwitcher){window.StationsSwitcher.selectStation('pathumthani');} document.getElementById('adminSettingsModal').style.display='none';">เลือกสถานีนี้</button>
                        </div>
                        <div style="background: rgba(255,255,255,0.04); padding: 12px 14px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.08); display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;">
                            <div>
                                <strong style="color: #fff; font-size: 14px;">รังสิต (ประตูระบายน้ำจุฬาลงกรณ์)</strong>
                                <div style="font-size: 11px; color: var(--color-text-muted);">https://ipcamlive.com/6ab688b9f0f7d (CCTV Live)</div>
                            </div>
                            <button type="button" class="glass-btn-sm" onclick="if(window.StationsSwitcher){window.StationsSwitcher.selectStation('rangsit');} document.getElementById('adminSettingsModal').style.display='none';">เลือกสถานีนี้</button>
                        </div>
                        <div style="background: rgba(255,255,255,0.04); padding: 12px 14px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.08); display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;">
                            <div>
                                <strong style="color: #fff; font-size: 14px;">สะพานปทุมธานี 1</strong>
                                <div style="font-size: 11px; color: var(--color-text-muted);">https://telemetry.dwr.go.th/reportCctv</div>
                            </div>
                            <button type="button" class="glass-btn-sm" onclick="if(window.StationsSwitcher){window.StationsSwitcher.selectStation('pathumbridge1');} document.getElementById('adminSettingsModal').style.display='none';">เลือกสถานีนี้</button>
                        </div>
                        <div style="background: rgba(255,255,255,0.04); padding: 12px 14px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.08); display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;">
                            <div>
                                <strong style="color: #fff; font-size: 14px;">สะพานปทุมธานี 2</strong>
                                <div style="font-size: 11px; color: var(--color-text-muted);">https://telemetry.dwr.go.th/reportCctv</div>
                            </div>
                            <button type="button" class="glass-btn-sm" onclick="if(window.StationsSwitcher){window.StationsSwitcher.selectStation('pathumbridge2');} document.getElementById('adminSettingsModal').style.display='none';">เลือกสถานีนี้</button>
                        </div>
                    </div>
                </div>

                <!-- Tab 3: Thresholds & Siren -->
                <div id="tabContentThresholds" style="display: none;">
                    <p style="font-size: 13px; color: var(--color-text-secondary); margin-bottom: 14px;">
                        กำหนดระดับน้ำสำหรับแจ้งเตือนภัยและทดสอบเสียงไซเรน
                    </p>
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; font-size: 13px;">
                        <div class="form-group" style="display: flex; flex-direction: column; gap: 4px;">
                            <label style="color: var(--color-text-muted); font-size: 11px;">ระดับเฝ้าระวัง WARNING (เมตร)</label>
                            <input type="number" step="0.01" id="cfgWarnLevel" value="2.20" style="background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.15); border-radius: 6px; padding: 8px; color: #ffb020; font-weight: bold; width: 100%;">
                        </div>
                        <div class="form-group" style="display: flex; flex-direction: column; gap: 4px;">
                            <label style="color: var(--color-text-muted); font-size: 11px;">ระดับวิกฤต CRITICAL (เมตร)</label>
                            <input type="number" step="0.01" id="cfgCritLevel" value="2.50" style="background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.15); border-radius: 6px; padding: 8px; color: #ff3b30; font-weight: bold; width: 100%;">
                        </div>
                    </div>

                    <div style="margin-top: 16px; display: flex; gap: 10px; flex-wrap: wrap;">
                        <button type="button" class="glass-btn" id="btnTestSoundWarn" style="border-color: #ffb020; color: #ffb020;">
                            <i class="fa-solid fa-volume-high"></i> ทดสอบเสียงเตือน Warning (Beep)
                        </button>
                        <button type="button" class="glass-btn" id="btnTestSoundCrit" style="border-color: #ff3b30; color: #ff3b30;">
                            <i class="fa-solid fa-bullhorn"></i> ทดสอบเสียงไซเรน Critical (Siren)
                        </button>
                    </div>
                </div>

                <!-- Footer Save & Feedback -->
                <div style="margin-top: 24px; padding-top: 16px; border-top: 1px solid rgba(255,255,255,0.1); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
                    <button type="button" class="glass-btn" id="btnSaveAdminSettings" style="background: linear-gradient(135deg, #007aff, #0051ba); border-color: #5ac8fa; color: #fff; padding: 8px 24px; font-weight: 600;">
                        <i class="fa-solid fa-floppy-disk"></i> บันทึกการตั้งค่าลงระบบ
                    </button>
                    <div id="adminModalFeedback" style="font-size: 13px;"></div>
                </div>
                <!-- สถานะการเข้าสู่ระบบผู้ดูแล (assets/js/admin-auth.js) -->
                <div id="adminAuthStatus" style="margin-top: 10px; font-size: 12px;"></div>
            </div>
        </div>
    </div>

    <!-- Modal: System Architecture Map (แผนผังระบบ) -->
    <div class="glass-modal-backdrop" id="systemMapModal" style="display: none;">
        <div class="glass-modal-dialog system-map-dialog">
            <div class="modal-header">
                <div class="modal-title-group" style="display: flex; align-items: center; gap: 10px;">
                    <i class="fa-solid fa-diagram-project card-icon text-info" style="font-size: 20px;"></i>
                    <div>
                        <h3 class="modal-title">แผนผังระบบตรวจวัดระดับน้ำและการเชื่อมโยงข้อมูล (System Architecture Map)</h3>
                        <span style="font-size: 11px; color: var(--color-text-muted);">Smart Flood Monitoring System + Thailand Water Watch Architecture Pipeline</span>
                    </div>
                </div>
                <button class="modal-close-btn" id="btnCloseSystemMapModal">&times;</button>
            </div>
            <div class="modal-body" style="padding: 20px;">
                <div class="arch-flow-diagram-container">
                    <svg viewBox="0 0 880 340" style="width: 100%; height: auto; min-width: 600px;" xmlns="http://www.w3.org/2000/svg">
                        <defs>
                            <linearGradient id="gradSource" x1="0" y1="0" x2="1" y2="1">
                                <stop offset="0%" stop-color="#0b2244" stop-opacity="0.9"/>
                                <stop offset="100%" stop-color="#07152b" stop-opacity="0.9"/>
                            </linearGradient>
                            <linearGradient id="gradEdge" x1="0" y1="0" x2="1" y2="1">
                                <stop offset="0%" stop-color="#142c4c" stop-opacity="0.9"/>
                                <stop offset="100%" stop-color="#0b1b33" stop-opacity="0.9"/>
                            </linearGradient>
                            <linearGradient id="gradBackend" x1="0" y1="0" x2="1" y2="1">
                                <stop offset="0%" stop-color="#192841" stop-opacity="0.9"/>
                                <stop offset="100%" stop-color="#0a1626" stop-opacity="0.9"/>
                            </linearGradient>
                            <linearGradient id="gradClient" x1="0" y1="0" x2="1" y2="1">
                                <stop offset="0%" stop-color="#004d80" stop-opacity="0.3"/>
                                <stop offset="100%" stop-color="#002b4d" stop-opacity="0.4"/>
                            </linearGradient>
                        </defs>

                        <!-- Layer Columns -->
                        <!-- 1. External Sources -->
                        <rect x="10" y="10" width="190" height="320" rx="12" fill="url(#gradSource)" stroke="rgba(255,255,255,0.15)"/>
                        <text x="105" y="36" fill="#5ac8fa" font-size="12" font-weight="bold" text-anchor="middle">1. แหล่งข้อมูลภายนอก (Data Sources)</text>
                        
                        <rect x="25" y="55" width="160" height="42" rx="8" fill="rgba(255,255,255,0.06)" stroke="#007aff"/>
                        <text x="105" y="75" fill="#fff" font-size="11" font-weight="bold" text-anchor="middle">Thailand Water Watch</text>
                        <text x="105" y="90" fill="#a0aec0" font-size="9" text-anchor="middle">thailandwaterwatch.investic.ai</text>

                        <rect x="25" y="108" width="160" height="42" rx="8" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.15)"/>
                        <text x="105" y="128" fill="#fff" font-size="11" font-weight="bold" text-anchor="middle">สสน. (ThaiWater)</text>
                        <text x="105" y="143" fill="#a0aec0" font-size="9" text-anchor="middle">คลังข้อมูลน้ำแห่งชาติ & เขื่อน</text>

                        <rect x="25" y="161" width="160" height="42" rx="8" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.15)"/>
                        <text x="105" y="181" fill="#fff" font-size="11" font-weight="bold" text-anchor="middle">สนน. กทม. & กรมชลฯ</text>
                        <text x="105" y="196" fill="#a0aec0" font-size="9" text-anchor="middle">โทรมาตรคลอง & มวลน้ำ C.2/C.13</text>

                        <rect x="25" y="214" width="160" height="42" rx="8" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.15)"/>
                        <text x="105" y="234" fill="#fff" font-size="11" font-weight="bold" text-anchor="middle">Open-Meteo Weather</text>
                        <text x="105" y="249" fill="#a0aec0" font-size="9" text-anchor="middle">พยากรณ์ฝน & ดัชนีสภาพอากาศ</text>

                        <rect x="25" y="267" width="160" height="48" rx="8" fill="rgba(255,59,48,0.12)" stroke="#ff3b30"/>
                        <text x="105" y="287" fill="#ff3b30" font-size="11" font-weight="bold" text-anchor="middle">CCTV Live Stream</text>
                        <text x="105" y="303" fill="#a0aec0" font-size="9" text-anchor="middle">101.109.253.60:8999 RTSP/HLS</text>

                        <!-- Arrows 1 -> 2 -->
                        <path d="M 190 76 L 230 76" stroke="#007aff" stroke-width="2" marker-end="url(#arrow)"/>
                        <path d="M 190 291 L 230 291" stroke="#ff3b30" stroke-width="2" marker-end="url(#arrow)"/>

                        <!-- 2. Edge Vision & Local Backend -->
                        <rect x="230" y="10" width="200" height="320" rx="12" fill="url(#gradEdge)" stroke="rgba(255,255,255,0.15)"/>
                        <text x="330" y="36" fill="#5ac8fa" font-size="12" font-weight="bold" text-anchor="middle">2. ประมวลผลและแคช (Edge / Server)</text>

                        <rect x="245" y="55" width="170" height="65" rx="8" fill="rgba(0,122,255,0.15)" stroke="#007aff"/>
                        <text x="330" y="77" fill="#fff" font-size="11" font-weight="bold" text-anchor="middle">api/waterwatch.php</text>
                        <text x="330" y="93" fill="#5ac8fa" font-size="9" text-anchor="middle">Local Cache (TTL 180s)</text>
                        <text x="330" y="107" fill="#a0aec0" font-size="8" text-anchor="middle">JSON Aggregator / 300+ Stations</text>

                        <rect x="245" y="132" width="170" height="50" rx="8" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.15)"/>
                        <text x="330" y="153" fill="#fff" font-size="11" font-weight="bold" text-anchor="middle">api/hls-proxy.php</text>
                        <text x="330" y="169" fill="#a0aec0" font-size="9" text-anchor="middle">CORS Proxy & HLS Chunks</text>

                        <rect x="245" y="194" width="170" height="65" rx="8" fill="rgba(0,220,255,0.12)" stroke="#00dcff"/>
                        <text x="330" y="215" fill="#00dcff" font-size="11" font-weight="bold" text-anchor="middle">AI Waterline Detection</text>
                        <text x="330" y="231" fill="#fff" font-size="9" text-anchor="middle">Dual-Mode: Surface Edge + Pole</text>
                        <text x="330" y="247" fill="#5ac8fa" font-size="8" text-anchor="middle">Calibrated at 2.36 M (Y=343px)</text>

                        <rect x="245" y="271" width="170" height="45" rx="8" fill="rgba(56,239,125,0.12)" stroke="#38ef7d"/>
                        <text x="330" y="291" fill="#38ef7d" font-size="10" font-weight="bold" text-anchor="middle">api/thaiwater.php (A002.1)</text>
                        <text x="330" y="305" fill="#a0aec0" font-size="8" text-anchor="middle">National Water Standard /Runoff</text>

                        <!-- Arrows 2 -> 3 -->
                        <path d="M 430 87 L 470 87" stroke="#007aff" stroke-width="2"/>
                        <path d="M 430 226 L 470 226" stroke="#00dcff" stroke-width="2"/>

                        <!-- 3. Cloud & State Management -->
                        <rect x="470" y="10" width="180" height="320" rx="12" fill="url(#gradBackend)" stroke="rgba(255,255,255,0.15)"/>
                        <text x="560" y="36" fill="#ffb020" font-size="12" font-weight="bold" text-anchor="middle">3. ฐานข้อมูลและแจ้งเตือน (Cloud)</text>

                        <rect x="485" y="55" width="150" height="65" rx="8" fill="rgba(255,176,32,0.12)" stroke="#ffb020"/>
                        <text x="560" y="77" fill="#ffb020" font-size="11" font-weight="bold" text-anchor="middle">Firebase Firestore</text>
                        <text x="560" y="93" fill="#fff" font-size="9" text-anchor="middle">Real-Time NoSQL DB</text>
                        <text x="560" y="107" fill="#a0aec0" font-size="8" text-anchor="middle">Water Readings & Alerts</text>

                        <rect x="485" y="132" width="150" height="50" rx="8" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.15)"/>
                        <text x="560" y="153" fill="#fff" font-size="11" font-weight="bold" text-anchor="middle">Firebase Storage</text>
                        <text x="560" y="169" fill="#a0aec0" font-size="9" text-anchor="middle">Evidence Snapshots</text>

                        <rect x="485" y="194" width="150" height="55" rx="8" fill="rgba(48,209,88,0.12)" stroke="#30d158"/>
                        <text x="560" y="215" fill="#30d158" font-size="11" font-weight="bold" text-anchor="middle">Line Notify Service</text>
                        <text x="560" y="231" fill="#a0aec0" font-size="9" text-anchor="middle">Webhook Push Alerts</text>

                        <rect x="485" y="261" width="150" height="55" rx="8" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.15)"/>
                        <text x="560" y="282" fill="#fff" font-size="10" font-weight="bold" text-anchor="middle">Web Audio Synthesizer</text>
                        <text x="560" y="298" fill="#a0aec0" font-size="8" text-anchor="middle">Critical Siren / Warning Beep</text>

                        <!-- Arrows 3 -> 4 -->
                        <path d="M 650 87 L 690 87" stroke="#007aff" stroke-width="2"/>
                        <path d="M 650 226 L 690 226" stroke="#00dcff" stroke-width="2"/>

                        <!-- 4. Client Dashboard Presentation -->
                        <rect x="690" y="10" width="180" height="320" rx="12" fill="url(#gradClient)" stroke="#00dcff"/>
                        <text x="780" y="36" fill="#00dcff" font-size="12" font-weight="bold" text-anchor="middle">4. ส่วนแสดงผล (Frontend UI)</text>

                        <rect x="705" y="55" width="150" height="50" rx="8" fill="rgba(0,220,255,0.15)" stroke="#00dcff"/>
                        <text x="780" y="76" fill="#00dcff" font-size="10" font-weight="bold" text-anchor="middle">Interactive GIS Map</text>
                        <text x="780" y="92" fill="#fff" font-size="8" text-anchor="middle">Leaflet + 300+ Pins + CCTV</text>

                        <rect x="705" y="115" width="150" height="50" rx="8" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.15)"/>
                        <text x="780" y="136" fill="#fff" font-size="10" font-weight="bold" text-anchor="middle">CCTV Live Stream & HUD</text>
                        <text x="780" y="152" fill="#5ac8fa" font-size="8" text-anchor="middle">Waterline Indicator 2.36 M</text>

                        <rect x="705" y="175" width="150" height="45" rx="8" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.15)"/>
                        <text x="780" y="195" fill="#fff" font-size="10" font-weight="bold" text-anchor="middle">4 Dams & River Flow</text>
                        <text x="780" y="209" fill="#a0aec0" font-size="8" text-anchor="middle">C.2 & C.13 Telemetry Cards</text>

                        <rect x="705" y="230" width="150" height="42" rx="8" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.15)"/>
                        <text x="780" y="250" fill="#fff" font-size="10" font-weight="bold" text-anchor="middle">Chart.js Visualizations</text>
                        <text x="780" y="263" fill="#a0aec0" font-size="8" text-anchor="middle">Real-time & Historical Trends</text>

                        <rect x="705" y="280" width="150" height="40" rx="8" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.15)"/>
                        <text x="780" y="299" fill="#fff" font-size="10" font-weight="bold" text-anchor="middle">Liquid Glass Interface</text>
                        <text x="780" y="312" fill="#a0aec0" font-size="8" text-anchor="middle">Desktop / Tablet / Mobile</text>
                    </svg>
                </div>

                <div class="arch-grid-cards">
                    <div class="arch-card">
                        <h4><i class="fa-solid fa-satellite-dish"></i> การบูรณาการข้อมูลระดับชาติ</h4>
                        <p>ระบบเชื่อมโยงข้อมูลเปิด (Open Data) จาก Thailand Water Watch, สสน., กรมชลประทาน และ สำนักการระบายน้ำ กทม. ผ่าน <code>api/waterwatch.php</code> และมาตรฐาน <code>api/thaiwater.php</code> (สสน. A002.1 /Runoff) พร้อมแคชอัตโนมัติ (TTL 180s)</p>
                    </div>
                    <div class="arch-card">
                        <h4><i class="fa-solid fa-eye"></i> ระบบ Edge Vision & AI ตรวจจับ</h4>
                        <p>ตรวจจับระดับน้ำจากกล้อง CCTV ท่าเรือเทศบาลเมืองปทุมธานี ด้วย Dual-Mode Sensing (ตรวจจับผิวน้ำตัดกับเสาโครงสร้างทางซ้าย + สแกนล่างขึ้นบน) สอบเทียบระดับน้ำแม่นยำที่ <strong>2.36 ม. (Y=343px)</strong> ตรงตามเส้นระดับน้ำจริง</p>
                    </div>
                    <div class="arch-card">
                        <h4><i class="fa-solid fa-cloud-arrow-down"></i> มาตรฐานข้อมูลน้ำแห่งชาติ สสน.</h4>
                        <p>รองรับการส่งออกข้อมูลระดับน้ำอัตโนมัติผ่าน REST API มาตรฐานสากลของ สสน. (API ID: A002.1 /Runoff) ในรูปแบบ Time Series Observation พร้อมแท็ก Quality Flag สำหรับเชื่อมโยงกับหน่วยงานภาครัฐ</p>
                    </div>
                    <div class="arch-card">
                        <h4><i class="fa-solid fa-bell"></i> ระบบการแจ้งเตือนและการซิงค์</h4>
                        <p>จัดเก็บข้อมูลประวัติและการตั้งค่าบน Firebase Firestore แบบเรียลไทม์ แจ้งเตือนผ่าน Line Notify Webhook และระบบเสียง Web Audio Synthesizer อัตโนมัติเมื่อระดับน้ำแตะเกณฑ์เฝ้าระวัง (2.20 ม.) หรือวิกฤต (2.50 ม.)</p>
                    </div>
                </div>
            </div>
        </div>
    </div>

    <!-- ThaiWater National Standard API Modal (standard.thaiwater.net) -->
    <div class="glass-modal-overlay" id="thaiWaterModal" style="display: none;">
        <div class="glass-modal-box arch-modal-box" style="max-width: 900px;">
            <div class="modal-header">
                <div class="modal-title-group">
                    <i class="fa-solid fa-cloud-arrow-down" style="color: #38ef7d;"></i>
                    <h3 class="modal-title">มาตรฐานข้อมูลน้ำแห่งชาติ — API สำหรับอ่านข้อมูลน้ำท่า (สสน. A002.1)</h3>
                </div>
                <button class="btn-close-modal" id="btnCloseThaiWaterModal"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <div class="modal-body" style="padding: 24px; max-height: 75vh; overflow-y: auto;">
                <div style="margin-bottom: 20px; background: rgba(56, 239, 125, 0.08); border: 1px solid rgba(56, 239, 125, 0.25); border-radius: 12px; padding: 16px;">
                    <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
                        <div>
                            <span style="background: #38ef7d; color: #000; font-weight: 700; font-size: 11px; padding: 2px 8px; border-radius: 4px;">มาตรฐานแห่งชาติ สสน. / DWR / RID</span>
                            <h4 style="margin: 6px 0 2px 0; color: #fff; font-size: 16px;">API สำหรับอ่านข้อมูลน้ำท่า — API ID: A002.1 (/Runoff)</h4>
                            <p style="margin: 0; color: #a0aec0; font-size: 13px;">เอกสารมาตรฐาน: <a href="https://standard.thaiwater.net/docs/%E0%B8%81%E0%B8%B2%E0%B8%A3%E0%B8%88%E0%B8%B1%E0%B8%94%E0%B8%97%E0%B8%B3%E0%B8%A1%E0%B8%B2%E0%B8%95%E0%B8%A3%E0%B8%90%E0%B8%B2%E0%B8%99%E0%B8%99%E0%B9%89%E0%B8%B3-%E0%B8%A3%E0%B8%B0%E0%B8%A2%E0%B8%B0/%E0%B8%81%E0%B8%B2%E0%B8%A3%E0%B9%80%E0%B8%8A%E0%B8%B7%E0%B9%88%E0%B8%AD%E0%B8%A1%E0%B9%82%E0%B8%A2%E0%B8%87%E0%B8%82%E0%B9%89%E0%B8%AD%E0%B8%A1%E0%B8%B9%E0%B8%A5-%E0%B8%81%E0%B8%B2%E0%B8%A3%E0%B9%81/%E0%B8%81%E0%B8%B2%E0%B8%A3%E0%B9%81%E0%B8%A5%E0%B8%81%E0%B9%80%E0%B8%9B%E0%B8%A5%E0%B8%B5%E0%B9%88%E0%B8%A2%E0%B8%99%E0%B8%82%E0%B9%89%E0%B8%AD%E0%B8%A1%E0%B8%B9%E0%B8%A5%E0%B8%94%E0%B9%89%E0%B8%B2/%E0%B8%81%E0%B8%B2%E0%B8%A3%E0%B9%81%E0%B8%A5%E0%B8%81%E0%B9%80%E0%B8%9B%E0%B8%A5%E0%B8%B5%E0%B9%88%E0%B8%A2%E0%B8%99%E0%B8%82%E0%B9%89%E0%B8%AD%E0%B8%A1%E0%B8%B9%E0%B8%A5-online-%E0%B8%9C%E0%B9%88/api-%E0%B8%AA%E0%B8%B3%E0%B8%AB%E0%B8%A3%E0%B8%B1%E0%B8%9A%E0%B8%AD%E0%B9%88%E0%B8%B2%E0%B8%99%E0%B8%82%E0%B9%89%E0%B8%AD%E0%B8%A1%E0%B8%B9%E0%B8%A5%E0%B8%99%E0%B9%89%E0%B8%B3%E0%B8%97%E0%B9%88/" target="_blank" style="color: #38ef7d; text-decoration: underline;">standard.thaiwater.net (สถาบันสารสนเทศทรัพยากรน้ำ องค์การมหาชน)</a></p>
                        </div>
                        <div style="display: flex; gap: 8px;">
                            <a href="./api/thaiwater.php?latest=true&provinceCode=13" target="_blank" class="glass-btn btn-thaiwater" style="background: rgba(56,239,125,0.2); border-color: #38ef7d; color: #fff;">
                                <i class="fa-solid fa-arrow-up-right-from-square"></i> เปิด JSON สดในแท็บใหม่
                            </a>
                        </div>
                    </div>
                </div>

                <!-- API Specs Table -->
                <div style="margin-bottom: 20px;">
                    <h5 style="color: #00dcff; margin-bottom: 10px; font-size: 14px;"><i class="fa-solid fa-table-list"></i> โครงสร้างการเชื่อมต่อ (API Parameters Specification)</h5>
                    <div style="overflow-x: auto;">
                        <table style="width: 100%; border-collapse: collapse; font-size: 13px; color: #e2e8f0; background: rgba(0,0,0,0.25); border-radius: 8px;">
                            <thead>
                                <tr style="border-bottom: 1px solid rgba(255,255,255,0.1); background: rgba(255,255,255,0.04); text-align: left;">
                                    <th style="padding: 10px 12px;">Parameter</th>
                                    <th style="padding: 10px 12px;">Type</th>
                                    <th style="padding: 10px 12px;">สถานะ</th>
                                    <th style="padding: 10px 12px;">ความหมายและตัวอย่าง</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr style="border-bottom: 1px solid rgba(255,255,255,0.05);">
                                    <td style="padding: 8px 12px; font-weight: 600; color: #5ac8fa;">interval</td>
                                    <td style="padding: 8px 12px;">string</td>
                                    <td style="padding: 8px 12px;"><span style="color:#ff3b30; font-size:11px; font-weight:700;">required</span></td>
                                    <td style="padding: 8px 12px; color: #a0aec0;">ความถี่การตรวจวัด เช่น <code>C-15</code> (15 นาที), <code>C-60</code> (1 ชม.)</td>
                                </tr>
                                <tr style="border-bottom: 1px solid rgba(255,255,255,0.05);">
                                    <td style="padding: 8px 12px; font-weight: 600; color: #5ac8fa;">latest</td>
                                    <td style="padding: 8px 12px;">boolean</td>
                                    <td style="padding: 8px 12px;"><span style="color:#ff3b30; font-size:11px; font-weight:700;">required</span></td>
                                    <td style="padding: 8px 12px; color: #a0aec0;"><code>true</code> ดึงค่าล่าสุด หรือ <code>false</code> ดึงตามช่วงเวลา</td>
                                </tr>
                                <tr style="border-bottom: 1px solid rgba(255,255,255,0.05);">
                                    <td style="padding: 8px 12px; font-weight: 600; color: #5ac8fa;">provinceCode</td>
                                    <td style="padding: 8px 12px;">string</td>
                                    <td style="padding: 8px 12px;"><span style="color:#a0aec0; font-size:11px;">optional</span></td>
                                    <td style="padding: 8px 12px; color: #a0aec0;">รหัสจังหวัด เช่น <code>13</code> (ปทุมธานี), <code>10</code> (กรุงเทพฯ)</td>
                                </tr>
                                <tr style="border-bottom: 1px solid rgba(255,255,255,0.05);">
                                    <td style="padding: 8px 12px; font-weight: 600; color: #5ac8fa;">stationCode</td>
                                    <td style="padding: 8px 12px;">string</td>
                                    <td style="padding: 8px 12px;"><span style="color:#a0aec0; font-size:11px;">optional</span></td>
                                    <td style="padding: 8px 12px; color: #a0aec0;">รหัสสถานี เช่น <code>PTM-CCTV01</code> (CCTV เทศบาลเมืองปทุมธานี)</td>
                                </tr>
                                <tr>
                                    <td style="padding: 8px 12px; font-weight: 600; color: #5ac8fa;">variable</td>
                                    <td style="padding: 8px 12px;">string</td>
                                    <td style="padding: 8px 12px;"><span style="color:#38ef7d; font-size:11px; font-weight:700;">Standard</span></td>
                                    <td style="padding: 8px 12px; color: #a0aec0;"><code>WaterLevel</code> (ระดับน้ำ ม.รทก.), <code>Discharge</code> (อัตราไหล ลบ.ม./วิ)</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>

                <!-- Live Response Preview Box -->
                <div>
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                        <h5 style="color: #00dcff; margin: 0; font-size: 14px;"><i class="fa-solid fa-terminal"></i> ตัวอย่าง Response JSON แบบเรียลไทม์จากระบบ (A002.1 Schema)</h5>
                        <button class="glass-btn btn-sm" id="btnCopyThaiWaterJson" style="padding: 4px 10px; font-size: 12px;">
                            <i class="fa-solid fa-copy"></i> คัดลอก JSON
                        </button>
                    </div>
                    <pre id="thaiWaterJsonPreview" style="background: #080d1a; border: 1px solid rgba(56,239,125,0.3); border-radius: 8px; padding: 14px; font-family: 'SF Mono', Monaco, Consolas, monospace; font-size: 12px; color: #38ef7d; max-height: 280px; overflow-y: auto; white-space: pre-wrap; word-break: break-all; margin: 0;">กำลังโหลดข้อมูลสด...</pre>
                </div>
            </div>
        </div>
    </div>

    <!-- 6. National DWR CCTV Camera Gallery Modal (127 Cameras) -->
    <div class="modal-overlay" id="nationalCctvModal">
        <div class="modal-container national-cctv-modal-container">
            <div class="modal-header">
                <div class="modal-title-group" style="display: flex; align-items: center; gap: 12px;">
                    <div class="modal-title-icon" style="width: 40px; height: 40px; border-radius: 10px; background: rgba(0, 220, 255, 0.15); display: flex; align-items: center; justify-content: center; color: #00dcff; font-size: 18px;">
                        <i class="fa-solid fa-video"></i>
                    </div>
                    <div>
                        <h3 class="modal-title" style="margin: 0; font-size: 17px;">คลังกล้องวงจรปิดระบบติดตามสถานการณ์น้ำทางไกลอัตโนมัติ (DWR CCTV Gallery)</h3>
                        <p class="modal-subtitle" style="font-size: 12px; color: var(--color-text-muted); margin: 3px 0 0 0;">
                            กรมทรัพยากรน้ำ · รวมกล้องวงจรปิดตรวจวัดน้ำแบบ Real-Time ทั้งหมด 127 จุดทั่วประเทศ
                        </p>
                    </div>
                </div>
                <button class="modal-close-btn" id="btnCloseNationalCctvModal">&times;</button>
            </div>
            <div class="modal-body" style="padding: 16px 20px; max-height: 80vh; overflow-y: auto;">
                <!-- CCTV Filter & Search Bar -->
                <div class="cctv-gallery-filter-bar">
                    <div class="cctv-search-box">
                        <i class="fa-solid fa-magnifying-glass"></i>
                        <input type="text" id="cctvGallerySearch" placeholder="ค้นหาชื่อกล้อง, รหัสสถานี (เช่น TC100224, ปทุมธานี, เสนา, สุพรรณบุรี)...">
                    </div>
                    <div class="cctv-filter-selects">
                        <select id="cctvFilterBasin" class="tww-select">
                            <option value="all">ทุกลุ่มน้ำ (All Basins)</option>
                        </select>
                        <select id="cctvFilterProvince" class="tww-select">
                            <option value="all">ทุกจังหวัด (All Provinces)</option>
                        </select>
                    </div>
                    <span class="cctv-count-badge" id="cctvVisibleCount">127 กล้อง</span>
                </div>

                <!-- CCTV Cards Grid -->
                <div class="cctv-gallery-grid" id="cctvGalleryGrid">
                    <div class="top30-loading">
                        <i class="fa-solid fa-spinner fa-spin fa-2x"></i>
                        <span>กำลังโหลดรายการกล้องวงจรปิด 127 ตัวทั่วประเทศ...</span>
                    </div>
                </div>
            </div>
        </div>
    </div>

    <!-- 6.5 Longdo Traffic Highway CCTV Camera Gallery Modal (258 Cameras) -->
    <div class="modal-overlay" id="highwayCctvModal">
        <div class="modal-container national-cctv-modal-container">
            <div class="modal-header" style="border-bottom: 1px solid rgba(245, 158, 11, 0.35);">
                <div class="modal-title-group" style="display: flex; align-items: center; gap: 12px;">
                    <div class="modal-title-icon" style="width: 40px; height: 40px; border-radius: 10px; background: rgba(245, 158, 11, 0.18); display: flex; align-items: center; justify-content: center; color: #fbbf24; font-size: 18px; border: 1px solid rgba(245, 158, 11, 0.3);">
                        <i class="fa-solid fa-road"></i>
                    </div>
                    <div>
                        <h3 class="modal-title" style="margin: 0; font-size: 17px; color: #fff;">คลังกล้องทางหลวงและจราจรทั่วประเทศ (Highway &amp; Longdo Traffic CCTV)</h3>
                        <p class="modal-subtitle" style="font-size: 12px; color: var(--color-text-muted); margin: 3px 0 0 0;">
                            กรมทางหลวง (DOH) &middot; มูลนิธิศูนย์ข้อมูลจราจรไทย (iTIC) &middot; รวมกล้องสด 258 จุดทั่วไทย จาก Longdo Traffic
                        </p>
                    </div>
                </div>
                <button class="modal-close-btn" id="btnCloseHighwayCctvModal">&times;</button>
            </div>
            <div class="modal-body" style="padding: 16px 20px; max-height: 80vh; overflow-y: auto;">
                <!-- Highway Filter & Search Bar -->
                <div class="cctv-gallery-filter-bar">
                    <div class="cctv-search-box">
                        <i class="fa-solid fa-magnifying-glass" style="color: #fbbf24;"></i>
                        <input type="text" id="highwayGallerySearch" placeholder="ค้นหาถนน, หมายเลขทางหลวง (เช่น 32, 1, 4, 347, วิภาวดี, มิตรภาพ, พหลโยธิน, อยุธยา, ปทุมธานี)...">
                    </div>
                    <div class="cctv-filter-selects">
                        <select id="highwayFilterOrg" class="tww-select">
                            <option value="all">ทุกหน่วยงาน (กรมทางหลวง &amp; iTIC)</option>
                            <option value="กรมทางหลวง">เฉพาะ กรมทางหลวง (70 ตัว)</option>
                            <option value="iTIC Motion">เฉพาะ iTIC Motion (188 ตัว)</option>
                        </select>
                        <select id="highwayFilterProvince" class="tww-select">
                            <option value="all">ทุกจังหวัด (All 38 Provinces)</option>
                        </select>
                    </div>
                    <span class="cctv-count-badge" id="highwayVisibleCount" style="background: rgba(245, 158, 11, 0.2); border-color: rgba(245, 158, 11, 0.4); color: #fbbf24;">258 กล้อง</span>
                </div>

                <!-- Highway CCTV Cards Grid -->
                <div class="cctv-gallery-grid" id="highwayCctvGalleryGrid">
                    <div class="top30-loading">
                        <i class="fa-solid fa-spinner fa-spin fa-2x" style="color: #f59e0b;"></i>
                        <span>กำลังโหลดรายการกล้องทางหลวง 258 ตัวทั่วประเทศ...</span>
                    </div>
                </div>
            </div>
        </div>
    </div>

    <!-- 6.8 All 35 Major Dams Gallery Modal (RID & EGAT) -->
    <div class="modal-overlay" id="allDamsModal">
        <div class="modal-container national-cctv-modal-container" style="max-width: 1200px;">
            <div class="modal-header" style="border-bottom: 1px solid rgba(59, 130, 246, 0.35);">
                <div class="modal-title-group" style="display: flex; align-items: center; gap: 12px;">
                    <div class="modal-title-icon" style="width: 40px; height: 40px; border-radius: 10px; background: rgba(59, 130, 246, 0.18); display: flex; align-items: center; justify-content: center; color: #60a5fa; font-size: 18px; border: 1px solid rgba(59, 130, 246, 0.3);">
                        <i class="fa-solid fa-mountain-sun"></i>
                    </div>
                    <div>
                        <h3 class="modal-title" style="margin: 0; font-size: 17px; color: #fff;">สถานการณ์น้ำ 35 เขื่อนหลักทั่วประเทศ (National Major Dams Overview)</h3>
                        <p class="modal-subtitle" style="font-size: 12px; color: var(--color-text-muted); margin: 3px 0 0 0;">
                            กรมชลประทาน (RID) &middot; การไฟฟ้าฝ่ายผลิตแห่งประเทศไทย (EGAT) &middot; ข้อมูลแบบ Real-Time พร้อมพิกัด GPS
                        </p>
                    </div>
                </div>
                <button class="modal-close-btn" id="btnCloseAllDamsModal">&times;</button>
            </div>
            <div class="modal-body" style="padding: 16px 20px; max-height: 80vh; overflow-y: auto;">
                <!-- Filter & Search Bar -->
                <div class="cctv-gallery-filter-bar">
                    <div class="cctv-search-box">
                        <i class="fa-solid fa-magnifying-glass" style="color: #60a5fa;"></i>
                        <input type="text" id="damGallerySearch" placeholder="ค้นหาชื่อเขื่อน, จังหวัด (เช่น ภูมิพล, สิริกิติ์, ขุนด่าน, ป่าสัก, กาญจนบุรี, เชียงใหม่)...">
                    </div>
                    <div class="cctv-filter-selects">
                        <select id="damFilterBasin" class="tww-select">
                            <option value="all">ทุกลุ่มน้ำ (All Basins)</option>
                        </select>
                        <select id="damFilterStatus" class="tww-select">
                            <option value="all">ทุกระดับน้ำ</option>
                            <option value="overflow">🔴 เกินความจุ (≥100%)</option>
                            <option value="warning">🟠 เฝ้าระวังสูง (80-99%)</option>
                            <option value="moderate">🟡 ปานกลาง (50-79%)</option>
                            <option value="normal">🟢 ปกติ (&lt;50%)</option>
                        </select>
                    </div>
                    <span class="cctv-count-badge" id="damVisibleCount" style="background: rgba(59, 130, 246, 0.2); border-color: rgba(59, 130, 246, 0.4); color: #60a5fa;">35 เขื่อน</span>
                </div>

                <!-- National KPI Strip -->
                <div class="gistda-metrics-row" style="margin-bottom: 16px;">
                    <div class="gistda-metric-card">
                        <span class="gistda-m-label"><i class="fa-solid fa-database" style="color:#60a5fa;"></i> ความจุน้ำรวมทั้งประเทศ</span>
                        <div class="gistda-m-val"><span id="modalDamTotalCap">77,973</span> <small>ล้าน ลบ.ม.</small></div>
                    </div>
                    <div class="gistda-metric-card">
                        <span class="gistda-m-label"><i class="fa-solid fa-water" style="color:#38bdf8;"></i> ปริมาตรน้ำกักเก็บปัจจุบัน</span>
                        <div class="gistda-m-val"><span id="modalDamTotalVol">54,926</span> <small>ล้าน ลบ.ม.</small></div>
                    </div>
                    <div class="gistda-metric-card">
                        <span class="gistda-m-label"><i class="fa-solid fa-chart-pie" style="color:#f59e0b;"></i> % กักเก็บเฉลี่ย</span>
                        <div class="gistda-m-val"><span id="modalDamStoragePct">70.4</span><small>%</small></div>
                    </div>
                    <div class="gistda-metric-card">
                        <span class="gistda-m-label"><i class="fa-solid fa-triangle-exclamation" style="color:#ef4444;"></i> เขื่อนที่ต้องเฝ้าระวัง (≥80%)</span>
                        <div class="gistda-m-val"><span id="modalDamCritCount" style="color:#ef4444;">12</span> <small>เขื่อน</small></div>
                    </div>
                </div>

                <!-- Dams Cards Grid -->
                <div class="tww-dams-grid" id="damGalleryGrid" style="grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 14px;">
                    <div class="top30-loading">
                        <i class="fa-solid fa-spinner fa-spin fa-2x" style="color: #3b82f6;"></i>
                        <span>กำลังโหลดข้อมูล 35 เขื่อนหลัก กรมชลประทาน...</span>
                    </div>
                </div>
            </div>
        </div>
    </div>

    <!-- 7. Live CCTV Stream & Snapshot Viewer Modal -->
    <div class="modal-overlay" id="cctvStreamModal" role="dialog" aria-modal="true" aria-labelledby="cctvViewerTitle">
        <div class="modal-container" style="max-width: 900px; width: 95vw; background: rgba(10, 16, 30, 0.97); border: 1px solid rgba(0, 220, 255, 0.3); border-radius: 16px;">
            <div class="modal-header">
                <div class="modal-title-group" style="display: flex; align-items: center; gap: 10px;">
                    <span class="dwr-fab-badge" style="position: static; background: #007aff;">CCTV</span>
                    <h3 class="modal-title" id="cctvViewerTitle" style="margin: 0; font-size: 16px;">ถ่ายทอดสดกล้องตรวจวัดระดับน้ำ</h3>
                </div>
                <button class="modal-close-btn" id="btnCloseCctvViewerModal" aria-label="ปิดภาพกล้อง">&times;</button>
            </div>
            <div class="modal-body" style="padding: 16px;">
                <!-- Video / Snapshot Player Screen -->
                <div style="position: relative; width: 100%; aspect-ratio: 16/9; background: #000; border-radius: 10px; overflow: hidden; display: flex; align-items: center; justify-content: center; border: 1px solid rgba(255, 255, 255, 0.1);">
                    <video id="cctvViewerVideo" controls autoplay muted playsinline hidden></video>
                    <img id="cctvViewerImage" src="" alt="CCTV Feed" style="width: 100%; height: 100%; object-fit: contain; display: none;">
                    <div id="cctvViewerLoader" style="color: #38bdf8; display: flex; flex-direction: column; align-items: center; gap: 8px;">
                        <i class="fa-solid fa-spinner fa-spin fa-2x"></i>
                        <span style="font-size: 13px;">กำลังเชื่อมต่อสัญญาณกล้อง CCTV...</span>
                    </div>
                </div>

                <div class="cctv-viewer-feedback"><span id="cctvViewerStatus" role="status" data-state="loading">กำลังเชื่อมต่อ</span><a id="cctvViewerSource" href="https://floodbangkok.bangkok.go.th/" target="_blank" rel="noopener noreferrer">เปิดเว็บไซต์ต้นทาง</a></div>
                <!-- Telemetry Meta Strip for this Camera -->
                <div style="margin-top: 14px; display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px;" id="cctvViewerMeta">
                    <!-- Populated dynamically -->
                </div>

                <!-- Action Controls -->
                <div style="margin-top: 14px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
                    <div style="display: flex; gap: 8px;">
                        <button class="glass-btn-sm" id="btnToggleCctvMode" style="border-color: #00dcff; color: #00dcff;">
                            <i class="fa-solid fa-rotate"></i> โหมดสตรีม MJPEG / ภาพนิ่ง HD
                        </button>
                        <button class="glass-btn-sm" id="btnRefreshCctvSnap">
                            <i class="fa-solid fa-arrows-rotate"></i> รีเฟรชภาพ
                        </button>
                    </div>
                    <button class="glass-btn-sm" id="btnLocateCctvOnMap" style="background: rgba(0, 122, 255, 0.2); border-color: #007aff; color: #fff;">
                        <i class="fa-solid fa-map-location-dot"></i> ระบุตำแหน่งบนแผนที่ GIS
                    </button>
                </div>
            </div>
        </div>
    </div>

    <!-- Mobile Fixed Bottom Navigation Bar (Thumb Friendly, Zero Cognitive Overload) -->
    <nav class="mobile-bottom-nav" id="mobileBottomNav" aria-label="เมนูหลักสำหรับโทรศัพท์">
        <button type="button" class="mob-nav-btn active" data-target="tab-cctv">
            <i class="fa-solid fa-video"></i>
            <span>กล้อง &amp; น้ำ</span>
        </button>
        <button type="button" class="mob-nav-btn" data-target="tab-map">
            <i class="fa-solid fa-cloud-showers-heavy"></i>
            <span>เรดาร์ &amp; แผนที่</span>
        </button>
        <button type="button" class="mob-nav-btn" data-target="tab-stations">
            <i class="fa-solid fa-city"></i>
            <span>กทม. 50 เขต</span>
        </button>
        <button type="button" class="mob-nav-btn" data-target="tab-dams">
            <i class="fa-solid fa-water"></i>
            <span>เขื่อน &amp; มวลน้ำ</span>
        </button>
        <button type="button" class="mob-nav-btn" data-target="tab-kmitl">
            <i class="fa-solid fa-graduation-cap"></i>
            <span>สจล.</span>
        </button>
    </nav>

    <!-- KMITL Dashboard Panel -->
    <section class="tww-basin-section glass-card" id="kmitlPanel" style="margin: 20px auto 40px; max-width: 1800px; width: calc(100% - 40px);">
        <div class="card-header tww-main-header">
            <div class="card-title-group">
                <i class="fa-solid fa-graduation-cap card-icon text-info"></i>
                <div>
                    <h2 class="card-title">ระดับน้ำ สจล. และ ลาดกระบัง (KMITL)</h2>
                    <span class="card-subtitle">ข้อมูลจากศูนย์บริหารจัดการภัยพิบัติและความปลอดภัย สจล.</span>
                </div>
            </div>
            <button class="glass-btn-sm" onclick="fetchKmitlData()"><i class="fa-solid fa-arrows-rotate"></i> อัปเดตข้อมูล</button>
        </div>
        <div class="card-body">
            <div id="kmitlDataContainer" class="kmitl-grid">
                <div class="kmitl-loading" style="text-align:center; padding:40px; color:var(--color-text-muted);"><i class="fa-solid fa-spinner fa-spin"></i> กำลังโหลดข้อมูล...</div>
            </div>
        </div>
    </section>

    <!-- Footer -->
    <footer class="app-footer" style="padding: 30px 20px; text-align: center; border-top: 1px solid rgba(255,255,255,0.05); margin-top: 40px; background: rgba(0,0,0,0.2);">
        <div class="footer-content" style="max-width: 1200px; margin: 0 auto;">
            <h3 class="footer-credit" style="color: #ef3961; font-size: 16px; margin-bottom: 12px; font-weight: 600;">
                <i class="fa-solid fa-code"></i> จัดทำโดย ชุมนุม iephoto by wasurat dev
            </h3>
            <div class="api-list" style="font-size: 12px; color: var(--color-text-muted); display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; align-items: center;">
                <span style="font-weight: 600; color: #fff;">API ที่ใช้งาน:</span> 
                <span class="api-tag" style="background: rgba(255,255,255,0.05); padding: 4px 10px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.1);"><i class="fa-solid fa-water text-info"></i> ศูนย์บริหารจัดการภัยพิบัติ สจล.</span>
                <span class="api-tag" style="background: rgba(255,255,255,0.05); padding: 4px 10px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.1);"><i class="fa-solid fa-city text-warning"></i> สำนักการระบายน้ำ กทม.</span>
                <span class="api-tag" style="background: rgba(255,255,255,0.05); padding: 4px 10px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.1);"><i class="fa-solid fa-cloud" style="color: #38bdf8;"></i> กรมอุตุนิยมวิทยา</span>
                <span class="api-tag" style="background: rgba(255,255,255,0.05); padding: 4px 10px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.1);"><i class="fa-solid fa-satellite-dish" style="color: #a259ff;"></i> สสน. (ThaiWater)</span>
                <span class="api-tag" style="background: rgba(255,255,255,0.05); padding: 4px 10px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.1);"><i class="fa-solid fa-camera" style="color: #30d158;"></i> Longdo Traffic</span>
                <span class="api-tag" style="background: rgba(255,255,255,0.05); padding: 4px 10px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.1);"><i class="fa-solid fa-satellite" style="color: #00e5ff;"></i> GISTDA Open API</span>
                <span class="api-tag" style="background: rgba(255,255,255,0.05); padding: 4px 10px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.1);"><i class="fa-solid fa-tower-broadcast" style="color: #00dcff;"></i> กรมทรัพยากรน้ำ (DWR)</span>
                <span class="api-tag" style="background: rgba(255,255,255,0.05); padding: 4px 10px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.1);"><i class="fa-solid fa-mountain-sun" style="color: #3b82f6;"></i> กรมชลประทาน (RID)</span>
            </div>
        </div>
    </footer>

    <!-- Hidden Canvas for CV Frame Extraction and Snapshot Generation -->
    <canvas id="cvProcessingCanvas" width="640" height="480" style="display: none;"></canvas>
    <canvas id="snapshotExportCanvas" width="640" height="480" style="display: none;"></canvas>

    <!-- Audio Elements (Fallback) -->
    <audio id="audioWarning" preload="auto" src="./assets/audio/warning.wav"></audio>
    <audio id="audioCritical" preload="auto" src="./assets/audio/critical.wav"></audio>

    <!-- External JavaScript Libraries (CDN) -->
    <!-- 1. HLS.js for Live Streaming -->
    <script src="https://cdn.jsdelivr.net/npm/hls.js@1.5.8/dist/hls.min.js"></script>
    
    <!-- 2. Chart.js for High Performance Real-Time & Historical Charts -->
    <script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.2/dist/chart.umd.min.js"></script>

    <!-- 3. Leaflet.js for Interactive GIS Map (Thailand Water Watch) -->
    <script src="https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js"></script>

    <!-- 4. Firebase SDKs (Compat version for pure browser CDN loading) -->
    <script src="https://www.gstatic.com/firebasejs/10.9.0/firebase-app-compat.js"></script>
    <script src="https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore-compat.js"></script>
    <script src="https://www.gstatic.com/firebasejs/10.9.0/firebase-storage-compat.js"></script>
    <script src="https://www.gstatic.com/firebasejs/10.9.0/firebase-auth-compat.js"></script>

    <!-- 5. OpenCV.js (WASM / pure JS asynchronous loader) -->
    <script>
        window.openCvReady = false;
        function onOpenCvReady() {
            window.openCvReady = true;
            console.log('[System] OpenCV.js Engine is loaded and ready.');
            
            const valAi = document.getElementById('valAi');
            const dotAi = document.getElementById('dotAi');
            if (valAi) valAi.textContent = 'OPENCV WASM (ONLINE)';
            if (dotAi) dotAi.className = 'health-dot green';

            const aiStatus = document.getElementById('aiVisionStatus');
            if (aiStatus) {
                const txt = aiStatus.querySelector('.status-text');
                if (txt) txt.textContent = 'AI: OPENCV (ACTIVE)';
                const ind = aiStatus.querySelector('.status-indicator');
                if (ind) ind.className = 'status-indicator green';
            }

            if (window.onOpenCvLoadedCallback) {
                window.onOpenCvLoadedCallback();
            }
        }
    </script>
    <script async src="https://docs.opencv.org/4.8.0/opencv.js" onload="onOpenCvReady();" type="text/javascript"></script>

    <!-- Core Application Configuration & Modules -->
    <script src="./assets/js/config.js"></script>
    <script src="./assets/js/firebase-config.js"></script>
    <script src="./assets/js/audio.js"></script>
    <script src="./assets/js/admin-auth.js?v=<?= filemtime(__DIR__ . '/assets/js/admin-auth.js') ?>"></script>
    <script src="./assets/js/calibration.js?v=<?= filemtime(__DIR__ . '/assets/js/calibration.js') ?>"></script>
    <script src="./assets/js/detection.js"></script>
    <script src="./assets/js/cctv.js"></script>
    <script src="./assets/js/weather.js"></script>
    <script src="./assets/js/photo-viewer.js"></script>
    <script src="./assets/js/charts.js"></script>
    <script src="./assets/js/alerts.js"></script>
    <script src="./assets/js/storm.js?v=<?= filemtime(__DIR__ . '/assets/js/storm.js') ?>"></script>
    <script src="./assets/js/cctv-viewer.js?v=<?= filemtime(__DIR__ . '/assets/js/cctv-viewer.js') ?>"></script>
    <script src="./assets/js/cctv-map.js?v=<?= filemtime(__DIR__ . '/assets/js/cctv-map.js') ?>"></script>
    <script src="./assets/js/waterwatch-map.js?v=<?= filemtime(__DIR__ . '/assets/js/waterwatch-map.js') ?>"></script>
    <script src="./assets/js/waterwatch.js?v=<?= filemtime(__DIR__ . '/assets/js/waterwatch.js') ?>"></script>
    <script src="./assets/js/stations-switcher.js?v=<?= filemtime(__DIR__ . '/assets/js/stations-switcher.js') ?>"></script>
    <script src="./assets/js/app.js?v=<?= filemtime(__DIR__ . '/assets/js/app.js') ?>"></script>
</body>
</html>
