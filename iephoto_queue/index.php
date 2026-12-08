<?php 
require_once 'db.php'; 
// ดึงค่าการตั้งค่าระบบเพื่อเอามาแสดงชื่อหัวข้อ
$settings = getSystemSettings($conn);
?>
<!DOCTYPE html>
<html lang="th">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <title>จองคิวถ่ายรูป - <?php echo htmlspecialchars($settings['event_name']); ?></title>
    
    <!-- Icons & Fonts -->
    <link href="https://fonts.googleapis.com/css2?family=Prompt:wght@300;400;500;600;700&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
    
    <!-- Custom CSS -->
    <link rel="stylesheet" href="css/style.css">
    
    <!-- SweetAlert2 -->
    <script src="https://cdn.jsdelivr.net/npm/sweetalert2@11"></script>

    <style>
        /* --- Styles Definition --- */
        :root {
            /* Default (Standard Mode) Variables */
            --glass-bg: rgba(255, 255, 255, 0.75);
            --glass-border: rgba(255, 255, 255, 0.6);
            --app-bg: transparent; 
            --accent-gradient: linear-gradient(135deg, #007AFF, #00C6FF);
            --text-color: #1C1C1E;
            --shadow-card: 0 8px 32px 0 rgba(31, 38, 135, 0.1);
        }

        /* --- LITE MODE (โหมดประหยัดทรัพยากร) --- */
        body.lite-mode {
            background-color: #f0f2f5 !important; /* พื้นหลังสีทึบ */
            --glass-bg: #ffffff;
            --glass-border: #d1d5db; /* เส้นขอบชัดเจน */
            --app-bg: #f0f2f5;
            --shadow-card: 0 2px 5px rgba(0,0,0,0.05); /* เงาน้อยลง */
        }
        /* ปิด Animation ใน Lite Mode */
        body.lite-mode .mesh-bg, 
        body.lite-mode .orb { display: none !important; animation: none !important; }
        body.lite-mode .glass-card { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; border-radius: 12px; }
        body.lite-mode .app-container { box-shadow: none; border: none; background: transparent; }
        body.lite-mode .app-tab-bar { background: #ffffff; backdrop-filter: none; border-top: 1px solid #e5e7eb; }

        /* Common Styles */
        .glass-card {
            background: var(--glass-bg);
            backdrop-filter: blur(20px);
            -webkit-backdrop-filter: blur(20px);
            border: 1px solid var(--glass-border);
            box-shadow: var(--shadow-card);
        }

        /* Location Badge Update */
        .location-badge {
            background: rgba(0, 0, 0, 0.6);
            backdrop-filter: blur(10px);
            border: 1px solid rgba(255,255,255,0.2);
            font-weight: 500;
            padding: 8px 16px;
            border-radius: 30px;
            box-shadow: 0 4px 10px rgba(0,0,0,0.2);
            font-size: 0.85rem;
        }
        body.lite-mode .location-badge { background: #333; backdrop-filter: none; }

        /* Slider Styling */
        .slider-wrapper { 
            display: flex; overflow-x: auto; scroll-behavior: smooth; 
            -webkit-overflow-scrolling: touch; scroll-snap-type: x mandatory; 
            scrollbar-width: none; 
        }
        .slider-wrapper::-webkit-scrollbar { display: none; }
        .slide-item { min-width: 100%; flex-shrink: 0; scroll-snap-align: start; position: relative; }
        
        /* Gradient Arrows */
        .slider-arrow {
            position: absolute; top: 50%; transform: translateY(-50%);
            width: 45px; height: 45px; border-radius: 50%;
            display: flex; align-items: center; justify-content: center;
            cursor: pointer; z-index: 20; color: #1c1e21;
            background: rgba(255, 255, 255, 0.85);
            border: 1px solid rgba(255, 255, 255, 0.8);
            backdrop-filter: blur(10px);
            box-shadow: 0 4px 15px rgba(0,0,0,0.15);
            transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
        }
        .slider-arrow i {
            font-size: 1.2rem;
            background: var(--accent-gradient);
            background-clip: text;
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
        }
        .slider-arrow:active { transform: translateY(-50%) scale(0.95); }
        .slider-arrow.prev { left: 15px; }
        .slider-arrow.next { right: 15px; }
        
        body.lite-mode .slider-arrow {
            background: #fff; border: 1px solid #ccc; backdrop-filter: none;
        }
        body.lite-mode .slider-arrow i {
            background: none; -webkit-text-fill-color: #007AFF; color: #007AFF;
        }

        /* History Section */
        .history-btn-wrapper { margin-top: 15px; text-align: center; }
        .btn-history { 
            background: white; box-shadow: 0 4px 10px rgba(0,0,0,0.05);
            border: 1px solid rgba(0,0,0,0.05); color: #007AFF; 
            padding: 12px 24px; border-radius: 30px; font-size: 0.95rem; font-weight: 600;
            cursor: pointer; display: inline-flex; align-items: center; gap: 8px; transition: 0.3s;
        }
        .history-item { 
            background: white; border-radius: 16px; padding: 16px; margin-bottom: 12px; 
            display: flex; justify-content: space-between; align-items: center; 
            box-shadow: 0 2px 8px rgba(0,0,0,0.04);
            border: 1px solid #f0f0f0;
        }
        body.lite-mode .history-item { border: 1px solid #ddd; box-shadow: none; }
        
        .history-info strong { display: block; font-size: 1.1rem; color: #007AFF; }
        .history-info small { color: #8e8e93; }
        .btn-open-link { 
            background: linear-gradient(135deg, #34C759, #30B34C); 
            color: white; width: 40px; height: 40px; border-radius: 50%; 
            display: flex; align-items: center; justify-content: center; 
            text-decoration: none; box-shadow: 0 4px 10px rgba(52, 199, 89, 0.3);
        }
        body.lite-mode .btn-open-link { background: #34C759; box-shadow: none; }

        /* Mode Toggle Button */
        .mode-toggle-btn {
            position: absolute; top: 20px; right: 20px; z-index: 50;
            background: rgba(0,0,0,0.5); color: white;
            padding: 6px 12px; border-radius: 20px;
            font-size: 0.75rem; font-weight: 500;
            display: flex; align-items: center; gap: 5px;
            cursor: pointer; border: 1px solid rgba(255,255,255,0.3);
            backdrop-filter: blur(4px);
        }
        body.lite-mode .mode-toggle-btn {
            background: #fff; color: #333; border: 1px solid #ccc; box-shadow: 0 2px 5px rgba(0,0,0,0.1);
        }
        
        /* Guide Wrapper (New) */
        .guide-wrapper {
            position: absolute; top: 20px; right: 140px; z-index: 50;
        }

        /* Guide Button (Inside Wrapper) */
        .guide-btn-trigger {
            background: rgba(0,0,0,0.5); color: white;
            padding: 6px 12px; border-radius: 20px;
            font-size: 0.75rem; font-weight: 500;
            display: flex; align-items: center; gap: 5px;
            cursor: pointer; border: 1px solid rgba(255,255,255,0.3);
            backdrop-filter: blur(4px);
            transition: 0.2s;
        }
        body.lite-mode .guide-btn-trigger {
             background: #fff; color: #333; border: 1px solid #ccc;
        }
        .guide-btn-trigger:hover { transform: scale(1.05); }

        /* Mini Popup (New Style) */
        .guide-popup {
            position: absolute;
            top: 40px; /* Below the button */
            right: 0;
            width: 260px;
            background: rgba(255, 255, 255, 0.95);
            backdrop-filter: blur(15px);
            -webkit-backdrop-filter: blur(15px);
            border-radius: 16px;
            padding: 16px;
            box-shadow: 0 10px 30px rgba(0,0,0,0.15);
            border: 1px solid rgba(255,255,255,0.8);
            z-index: 60;
            transform-origin: top right;
            transform: scale(0.9);
            opacity: 0;
            pointer-events: none;
            transition: all 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275);
        }
        body.lite-mode .guide-popup {
            background: #fff; border: 1px solid #ccc;
        }
        .guide-popup.active {
            transform: scale(1);
            opacity: 1;
            pointer-events: auto;
        }
        /* Arrow for Popup */
        .guide-popup::before {
            content: '';
            position: absolute;
            top: -6px;
            right: 20px;
            width: 12px;
            height: 12px;
            background: inherit;
            transform: rotate(45deg);
            border-top: 1px solid rgba(255,255,255,0.5);
            border-left: 1px solid rgba(255,255,255,0.5);
        }
        body.lite-mode .guide-popup::before {
            border-top: 1px solid #ccc;
            border-left: 1px solid #ccc;
        }

        /* Popup Content Items */
        .mini-step {
            display: flex;
            align-items: flex-start;
            gap: 12px;
            margin-bottom: 12px;
            font-size: 0.85rem;
            color: #1C1C1E;
            line-height: 1.4;
        }
        .mini-step:last-child { margin-bottom: 0; }
        .mini-icon {
            color: white;
            background: linear-gradient(135deg, #007AFF, #0055ff);
            min-width: 24px;
            height: 24px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 0.7rem;
            margin-top: 2px;
            box-shadow: 0 2px 5px rgba(0, 122, 255, 0.3);
        }

        /* Modal Overlay */
        .custom-modal { position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.4); display: none; justify-content: center; align-items: center; z-index: 1000; backdrop-filter: blur(8px); }
        body.lite-mode .custom-modal { backdrop-filter: none; background: rgba(0,0,0,0.7); }
        .custom-modal.active { display: flex; animation: fadeIn 0.3s; }
        .custom-modal-content { background: #F2F2F7; width: 90%; max-width: 400px; max-height: 80vh; border-radius: 24px; padding: 24px; overflow-y: auto; position: relative; box-shadow: 0 25px 60px rgba(0,0,0,0.3); }
        .modal-close { position: absolute; top: 20px; right: 20px; background: #e5e5ea; width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; cursor: pointer; color: #8e8e93; transition: 0.2s; }

        @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
        
        /* Mobile Tweaks */
        @media (max-width: 480px) {
            .app-header { padding: 15px 20px; }
            .location-badge { font-size: 0.75rem; padding: 6px 12px; max-width: 80%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            .hero-card h2 { font-size: 1.3rem; }
            .slider-arrow { width: 36px; height: 36px; }
            .guide-wrapper { right: 130px; } /* Adjust for mobile spacing */
            /* Footer adjustments for 3 items */
            .app-tab-bar { justify-content: space-evenly; }
        }
    </style>
</head>
<body>

    <!-- Guide Wrapper (With Popup) -->
    <div class="guide-wrapper" id="guide-wrapper">
        <div class="guide-btn-trigger" onclick="toggleGuidePopup()">
            <i class="fas fa-question-circle"></i> <span>วิธีใช้งาน</span>
        </div>
        
        <!-- The Small Popup -->
        <div id="guide-popup" class="guide-popup">
            <h4 style="margin-bottom: 12px; color: #007AFF; font-size: 0.95rem;">ขั้นตอนง่ายๆ</h4>
            
            <div class="mini-step">
                <div class="mini-icon"><i class="fas fa-user-edit"></i></div>
                <div><strong>1. จองคิว</strong><br><span style="color:#666; font-size:0.8rem;">กรอกชื่อแล้วกดจอง</span></div>
            </div>
            
            <div class="mini-step">
                <div class="mini-icon"><i class="fas fa-clock"></i></div>
                <div><strong>2. รอเรียก</strong><br><span style="color:#666; font-size:0.8rem;">รอที่หน้าเว็บนี้ได้เลย</span></div>
            </div>

            <div class="mini-step">
                <div class="mini-icon"><i class="fas fa-camera"></i></div>
                <div><strong>3. รับรูป</strong><br><span style="color:#666; font-size:0.8rem;">รับลิงก์ Google Drive ทันที</span></div>
            </div>
        </div>
    </div>

    <!-- Toggle Mode Button -->
    <div class="mode-toggle-btn" onclick="toggleAppMode()">
        <i class="fas fa-bolt"></i> <span id="mode-text">Auto Mode</span>
    </div>

    <!-- Background Animation (Hidden in Lite Mode) -->
    <div class="mesh-bg">
        <div class="orb orb-1"></div>
        <div class="orb orb-2"></div>
        <div class="orb orb-3"></div>
    </div>

    <div class="app-container">
        <!-- Header -->
        <header class="app-header">
            <div class="brand-wrapper">
                <div class="brand-icon">
                    <i class="fas fa-camera"></i>
                </div>
                <div class="brand-info">
                    <!-- 1. ดึงชื่อจากฐานข้อมูล -->
                    <h1><?php echo isset($settings['event_name']) ? htmlspecialchars($settings['event_name']) : 'IE_PHOTO'; ?></h1>
                    <div class="status-indicator">
                        <span class="dot"></span> <span id="system-status">Checking...</span>
                    </div>
                </div>
            </div>
        </header>

        <main>
            <!-- 1. VIEW: BOOKING (หน้าจอง) -->
            <div id="booking-view" class="view-section hidden">
                <!-- Slider -->
                <div class="glass-card slider-card">
                    <div class="location-badge" style="z-index: 10;">
                        <i class="fas fa-map-marker-alt" style="color:#FF3B30"></i> IE Studio (ECC Building) หน้าลานมะเฟือง
                    </div>
                    
                    <!-- Slider Arrows -->
                    <div class="slider-arrow prev" id="slide-prev">
                        <i class="fas fa-chevron-left"></i>
                    </div>
                    <div class="slider-arrow next" id="slide-next">
                        <i class="fas fa-chevron-right"></i>
                    </div>

                    <div class="slider-wrapper" id="slider-wrapper">
                        <!-- รูปที่ 1 -->
                        <div class="slide-item"><img src="css/unnamed.jpg" alt="Photo 1" loading="lazy" onerror="this.src='https://via.placeholder.com/800x500?text=IE+Photo+Studio'"></div>
                        <!-- รูปที่ 2 -->
                        <div class="slide-item"><img src="css/IMG_2457.jpeg" alt="Photo 2" loading="lazy" onerror="this.src='https://via.placeholder.com/800x500?text=Atmosphere'"></div>
                    </div>
                    
                    <!-- Dots -->
                    <div class="slider-dots">
                        <div class="s-dot active"></div>
                        <div class="s-dot"></div>
                    </div>
                </div>

                <!-- Stats -->
                <div class="glass-card hero-card">
                    <h2>จองคิวถ่ายรูป</h2>
                    <p>ระบบจองคิวออนไลน์ สะดวก รวดเร็ว</p>
                    <div class="stats-grid" style="margin-top: 15px;">
                        <div class="stat-box">
                            <span class="stat-value" id="waiting-count">-</span>
                            <span class="stat-label">คิวรอขณะนี้</span>
                        </div>
                        <div class="stat-box">
                            <span class="stat-value" id="avg-wait-time">-</span>
                            <span class="stat-label">นาที/คิว</span>
                        </div>
                    </div>
                </div>

                <!-- Booking Form -->
                <div class="form-card">
                    <form id="booking-form">
                        <label>ชื่อเล่น และ เบอร์โทร</label>
                        <div class="input-wrapper">
                            <i class="far fa-user"></i>
                            <input type="text" id="customer_name" placeholder="กรอกชื่อของคุณและเบอร์โทร..." required maxlength="30">
                        </div>
                        <button type="submit" class="btn-apple-primary">จองคิวทันที</button>
                    </form>
                    
                    <div id="booking-history-area" class="history-btn-wrapper hidden">
                        <button onclick="openHistoryModal()" class="btn-history">
                            <i class="fas fa-history"></i> ประวัติรับรูป / คิวเก่า
                        </button>
                    </div>
                </div>
            </div>

            <!-- 2. VIEW: MY QUEUE -->
            <div id="my-queue-view" class="view-section hidden">
                <div class="glass-card ticket-card">
                    <div class="ticket-header">
                        <span>Ticket ID: #<span id="ticket-id">RUN</span></span>
                        <span class="live-badge">LIVE</span>
                    </div>

                    <div class="queue-number-display" id="my-queue-number">A---</div>
                    
                    <div id="status-display-box" class="status-bar">
                        <span id="my-queue-status">กำลังโหลด...</span>
                    </div>

                    <!-- เพิ่มข้อความแจ้งเตือนตามที่ขอ -->
                    <p class="info-text text-center" style="font-size: 0.85rem; color: #8E8E93; margin-top:-10px; margin-bottom:15px;">
                        <i class="fas fa-info-circle"></i> ภาพจะส่งในเว็บนี้ สามารถรอได้ผ่านเว็บนี้
                    </p>

                    <div class="queue-details">
                        <div class="detail-item">
                            <span>คิวปัจจุบัน</span>
                            <!-- แก้ไข ID ตรงนี้ให้ตรงกับ script.js -->
                            <strong id="current-serving-queue">-</strong> 
                        </div>
                        <div class="detail-item">
                            <span>คิวรอก่อนหน้า</span>
                            <strong id="queues-ahead-text">-</strong>
                        </div>
                        <div class="detail-item" style="width: 100%; margin-top: 15px; border-top: 1px dashed #ddd; padding-top: 15px;">
                            <span>เวลารอโดยประมาณ</span>
                            <strong id="est-wait-time" style="color:var(--accent-blue)">-</strong>
                        </div>
                    </div>
                </div>

                <!-- ปุ่ม Copy & Send Line -->
                <div style="margin-top: 10px;">
                    <button id="btn-copy-line" class="btn-line-share">
                        <i class="fab fa-line"></i> คัดลอก & ส่งไลน์
                    </button>
                </div>

                <div id="drive-area" class="glass-card hidden">
                    <a id="drive-link-btn" href="#" target="_blank" style="text-decoration: none; color: inherit;">
                        <div class="drive-card">
                            <div class="icon-circle"><i class="fab fa-google-drive"></i></div>
                            <div class="drive-text" style="flex:1">
                                <h3>รูปของคุณพร้อมแล้ว!</h3>
                                <p>แตะเพื่อเปิด Google Drive</p>
                            </div>
                            <div class="btn-icon-only"><i class="fas fa-chevron-right"></i></div>
                        </div>
                    </a>
                    <div style="margin-top: 10px; display: flex; gap: 10px;">
                        <button id="btn-share-link" class="btn-apple-primary" style="background: #34C759;">
                            <i class="fas fa-share-alt"></i> แชร์ลิงก์
                        </button>
                    </div>
                </div>

                <div id="rebook-area" class="hidden" style="margin-top: 10px;">
                    <button id="btn-rebook" class="btn-apple-primary" style="background: var(--text-secondary);">
                        <i class="fas fa-redo"></i> จองคิวใหม่ (ถ่ายซ้ำ)
                    </button>
                </div>
                
                <div id="my-queue-history-area" class="history-btn-wrapper hidden">
                    <button onclick="openHistoryModal()" class="btn-history">
                        <i class="fas fa-images"></i> ดูรูปจากคิวเก่า
                    </button>
                </div>

                <button id="cancel-queue-btn" class="btn-text-cancel">ยกเลิกคิว</button>
            </div>

            <!-- 3. VIEW: CLOSED -->
            <div id="closed-view" class="view-section hidden">
                <div class="glass-card" style="text-align: center; padding: 40px 20px;">
                    <div style="font-size: 3rem; color: #ff3b30; margin-bottom: 20px;"><i class="fas fa-door-closed"></i></div>
                    <h2>ระบบปิดรับคิวชั่วคราว</h2>
                </div>
            </div>
        </main>

        <!-- Footer -->
        <footer class="app-tab-bar">
            <!-- 2. เปลี่ยนปุ่มหน้าหลักเป็น Instagram -->
            <a href="https://www.instagram.com/ietech.photo/" target="_blank" class="tab-item" style="color: #E1306C;">
                <i class="fab fa-instagram"></i>
                <span>Instagram</span>
            </a>

            <div class="divider-vertical"></div>
            
            <a href="https://www.facebook.com/profile.php?id=100063490666788" target="_blank" class="tab-item">
                <i class="fab fa-facebook"></i>
                <span>Facebook</span>
            </a>
            
            <div class="divider-vertical"></div>

            <a href="https://lin.ee/6aBVMAV" target="_blank" class="tab-item" style="color: #00B900;">
                <i class="fab fa-line"></i>
                <span>Line</span>
            </a>
        </footer>
    </div>

    <!-- HISTORY MODAL (Keep as is) -->
    <div id="history-modal" class="custom-modal">
        <div class="custom-modal-content">
            <div class="modal-close" onclick="closeHistoryModal()"><i class="fas fa-times"></i></div>
            <h2 style="margin-bottom: 5px;">ประวัติรับรูป</h2>
            <p style="font-size: 0.85rem; color: #8e8e93; margin-bottom: 20px; line-height: 1.4;">
                <i class="fas fa-info-circle"></i> <strong>หมายเหตุ:</strong> หากท่านทำการจองคิวใหม่ ระบบจะแสดงคิวล่าสุดเป็นหลัก แต่ท่านยังสามารถกดลิงก์ดูรูปจากคิวเดิมได้ที่รายการด้านล่างนี้
            </p>
            <div id="history-list"></div>
        </div>
    </div>

    <!-- GUIDE MODAL REMOVED (Replaced by Inline Popup) -->

    <!-- Scripts -->
    <script src="js/script.js"></script>
    <script>
        // --- AUTO LITE MODE LOGIC ---
        document.addEventListener('DOMContentLoaded', () => {
            detectAndSetMode();
        });

        function detectAndSetMode() {
            // Check manual override first
            const savedMode = localStorage.getItem('ie_photo_mode');
            
            if (savedMode) {
                applyMode(savedMode === 'lite');
            } else {
                // Auto Detect Low-End Device or Slow Network
                let isLowEnd = false;

                // 1. Hardware Concurrency (Low CPU Cores)
                if (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) {
                    isLowEnd = true;
                }
                
                // 2. Device Memory (RAM < 4GB)
                if (navigator.deviceMemory && navigator.deviceMemory < 4) {
                    isLowEnd = true;
                }

                // 3. Network Speed (Slow Connection)
                const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
                if (connection) {
                    if (connection.saveData || connection.effectiveType === '2g' || connection.effectiveType === '3g') {
                        isLowEnd = true;
                    }
                }

                // Apply Mode automatically
                if (isLowEnd) {
                    applyMode(true);
                    console.log('Auto-detected low-end device/network. Enabled Lite Mode.');
                } else {
                    applyMode(false);
                }
            }
        }

        function applyMode(isLite) {
            const body = document.body;
            const modeText = document.getElementById('mode-text');
            
            if (isLite) {
                body.classList.add('lite-mode');
                modeText.innerText = 'Lite Mode (On)';
            } else {
                body.classList.remove('lite-mode');
                modeText.innerText = 'Standard Mode';
            }
        }

        function toggleAppMode() {
            const body = document.body;
            body.classList.toggle('lite-mode');
            
            const isLite = body.classList.contains('lite-mode');
            localStorage.setItem('ie_photo_mode', isLite ? 'lite' : 'standard');
            
            const modeText = document.getElementById('mode-text');
            modeText.innerText = isLite ? 'Lite Mode (On)' : 'Standard Mode';
        }

        function openHistoryModal() { document.getElementById('history-modal').classList.add('active'); }
        function closeHistoryModal() { document.getElementById('history-modal').classList.remove('active'); }
        
        // --- POPUP GUIDE LOGIC ---
        function toggleGuidePopup() {
            const popup = document.getElementById('guide-popup');
            popup.classList.toggle('active');
        }

        // Close popup when clicking outside
        document.addEventListener('click', (e) => {
            const wrapper = document.getElementById('guide-wrapper');
            if (wrapper && !wrapper.contains(e.target)) {
                document.getElementById('guide-popup').classList.remove('active');
            }
        });

        // Slider Navigation Logic
        const slider = document.getElementById('slider-wrapper');
        const prevBtn = document.getElementById('slide-prev');
        const nextBtn = document.getElementById('slide-next');

        if(prevBtn && nextBtn && slider) {
            prevBtn.addEventListener('click', () => {
                slider.scrollBy({ left: -slider.clientWidth, behavior: 'smooth' });
            });
            nextBtn.addEventListener('click', () => {
                slider.scrollBy({ left: slider.clientWidth, behavior: 'smooth' });
            });
            
            slider.addEventListener('scroll', () => {
                const index = Math.round(slider.scrollLeft / slider.clientWidth);
                document.querySelectorAll('.s-dot').forEach((dot, i) => {
                    if(i === index) dot.classList.add('active'); else dot.classList.remove('active');
                });
            });
        }
    </script>
</body>
</html>