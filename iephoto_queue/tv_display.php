<?php 
require_once 'db.php'; 
$settings = getSystemSettings($conn); 

// --- Function: จัดรูปแบบค่า EXIF ---
function formatExifData($file) {
    $data = ['date' => 'ไม่ระบุเวลา', 'camera' => '', 'settings' => ''];
    $ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
    if (in_array($ext, ['jpg', 'jpeg'])) {
        $exif = @exif_read_data($file);
        if ($exif) {
            if (!empty($exif['DateTimeOriginal'])) {
                $dateObj = DateTime::createFromFormat('Y:m:d H:i:s', $exif['DateTimeOriginal']);
                if ($dateObj) $data['date'] = $dateObj->format('d/m/Y H:i');
            }
            if (!empty($exif['Model'])) $data['camera'] = trim($exif['Model']);
            
            $settingsParts = [];
            if (!empty($exif['FNumber'])) {
                $f = eval("return " . $exif['FNumber'] . ";");
                $settingsParts[] = "f/" . round($f, 1);
            }
            if (!empty($exif['ExposureTime'])) $settingsParts[] = $exif['ExposureTime'] . "s";
            if (!empty($exif['ISOSpeedRatings'])) $settingsParts[] = "ISO " . $exif['ISOSpeedRatings'];
            $data['settings'] = implode('  |  ', $settingsParts);
        }
    }
    return $data;
}

// --- อ่านรูปภาพ ---
$slideImages = [];
$imgDir = 'img_loop';
if (is_dir($imgDir)) {
    $files = scandir($imgDir);
    foreach ($files as $file) {
        $ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
        if (in_array($ext, ['jpg', 'jpeg', 'png', 'gif', 'webp'])) {
            $filePath = "$imgDir/$file";
            $exifData = formatExifData($filePath);
            $slideImages[] = [
                'url' => $filePath,
                'date' => $exifData['date'],
                'camera' => $exifData['camera'],
                'settings' => $exifData['settings']
            ];
        }
    }
}
$totalImages = count($slideImages);
?>
<!DOCTYPE html>
<html lang="th">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>TV Display - <?php echo htmlspecialchars($settings['event_name']); ?></title>
    
    <link href="https://fonts.googleapis.com/css2?family=Prompt:wght@300;400;500;600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
    
    <style>
        :root {
            --bg-color: #eef2f6;       
            --card-bg: #ffffff;        
            --text-primary: #2d3436;   
            --accent-color: <?php echo $settings['theme_color']; ?>;   
            --success: #00b894;        
            --warning: #fdcb6e;        
            --danger: #d63031;         
            --info: #6c5ce7;
            --total: #2d3436;
        }

        * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Prompt', sans-serif; }

        body {
            background-color: var(--bg-color);
            height: 100vh;
            overflow: hidden;
            display: grid;
            grid-template-rows: 85px 1fr 60px;
        }

        /* HEADER */
        header {
            background: #ffffff; padding: 0 30px; display: flex; align-items: center; justify-content: space-between;
            box-shadow: 0 2px 15px rgba(0,0,0,0.05); z-index: 10;
        }
        .brand { font-size: 1.8rem; font-weight: 800; color: var(--accent-color); display: flex; align-items: center; gap: 15px; }
        
        .header-right { display: flex; align-items: center; gap: 25px; }
        .queue-stats { 
            display: flex; gap: 15px; background: #f1f3f6; padding: 8px 25px; border-radius: 30px;
        }
        .stat-item { font-size: 1.1rem; font-weight: 600; color: #636e72; display: flex; align-items: center; gap: 10px; }
        .stat-item span { color: var(--text-primary); font-weight: 800; font-size: 1.4rem; }
        .time { font-size: 2.5rem; font-weight: 800; color: var(--text-primary); min-width: 140px; text-align: right; }

        /* CONTENT */
        .content-grid {
            display: grid; grid-template-columns: 55% 22% 23%; gap: 20px; padding: 20px;
        }
        
        /* Current Queue */
        .current-queue-card {
            background: var(--card-bg); border-radius: 25px; 
            display: flex; flex-direction: column; align-items: center; justify-content: center;
            box-shadow: 0 10px 30px rgba(0,0,0,0.08); border: 6px solid var(--accent-color);
            position: relative; overflow: hidden;
        }
        .status-label { font-size: 2.5rem; color: #636e72; font-weight: 700; margin-bottom: -10px; z-index: 2; }
        .current-number { font-size: 18vw; font-weight: 800; line-height: 1; color: var(--text-primary); z-index: 2; text-shadow: 5px 5px 0px rgba(0,0,0,0.05); }
        .current-number.animate { animation: popIn 0.6s cubic-bezier(0.175, 0.885, 0.32, 1.275); color: var(--accent-color); }
        .location-info { font-size: 2rem; background: var(--bg-color); padding: 10px 40px; border-radius: 50px; font-weight: 700; color: var(--text-primary); z-index: 2; }

        /* Lists */
        .col-wrapper { display: flex; flex-direction: column; height: 100%; overflow: hidden; }
        .panel-header { color: white; font-size: 1.4rem; font-weight: 700; padding: 12px; border-radius: 15px; text-align: center; margin-bottom: 15px; box-shadow: 0 4px 10px rgba(0,0,0,0.1); display: flex; justify-content: center; align-items: center; gap: 10px; }
        
        .prep-card { background: white; border-radius: 15px; flex: 1; margin-bottom: 15px; display: flex; align-items: center; justify-content: center; font-size: 4.5rem; font-weight: 800; color: var(--text-primary); border-left: 12px solid var(--info); box-shadow: 0 5px 15px rgba(0,0,0,0.05); position: relative; }
        .prep-card::after { content: 'PREPARE'; position: absolute; bottom: 10px; font-size: 0.8rem; color: #b2bec3; font-weight: 600; letter-spacing: 2px; }

        /* Auto Scroll List Container */
        .list-container { 
            flex: 1; 
            overflow-y: hidden; /* ซ่อน Scrollbar แต่ยังเลื่อนได้ด้วย JS */
            position: relative;
        }
        
        .next-card { background: rgba(255,255,255,0.8); border-radius: 12px; min-height: 60px; display: flex; align-items: center; justify-content: space-between; padding: 0 20px; font-size: 1.6rem; font-weight: 700; margin-bottom: 8px; color: #636e72; border-left: 5px solid transparent; transition: 0.3s; }
        .next-card.active { background: white; border-left: 5px solid var(--warning); color: var(--text-primary); box-shadow: 0 2px 5px rgba(0,0,0,0.05); }

        /* FOOTER */
        footer { background: #2d3436; color: white; display: flex; align-items: center; overflow: hidden; }
        .marquee-tag { background: var(--danger); padding: 0 30px; height: 100%; display: flex; align-items: center; font-weight: 800; font-size: 1.2rem; z-index: 10; }
        .marquee-content { white-space: nowrap; font-size: 1.6rem; font-weight: 500; padding-left: 30px; animation: marquee 60s linear infinite; flex: 1; }
        .slideshow-trigger { background: var(--accent-color); color: white; height: 100%; padding: 0 20px; display: flex; align-items: center; gap: 10px; font-size: 1rem; font-weight: 600; cursor: pointer; transition: 0.2s; white-space: nowrap; }

        /* MODAL */
        #slideshow-modal {
            position: fixed; top: 0; left: 0; width: 100%; height: 100%;
            background: #000; z-index: 2000; display: none; flex-direction: column; justify-content: center; align-items: center;
        }
        #slideshow-modal.active { display: flex; animation: fadeInModal 0.6s; }
        
        .slide-container { width: 100%; height: 100%; display: flex; justify-content: center; align-items: center; position: relative; overflow: hidden; }
        .slide-img { max-width: 100%; max-height: 100%; object-fit: contain; animation: slideZoom 10s infinite alternate; }

        .meta-overlay {
            position: absolute; bottom: 0; left: 0; width: 100%;
            background: linear-gradient(to top, rgba(0,0,0,0.9), rgba(0,0,0,0));
            padding: 40px 40px 20px 40px; color: white;
            display: flex; justify-content: space-between; align-items: flex-end;
        }
        .meta-info h3 { font-size: 1.5rem; font-weight: 600; margin-bottom: 5px; color: #dfe6e9; }
        .meta-info p { font-size: 1.2rem; font-weight: 300; opacity: 0.8; }
        .meta-tech { text-align: right; font-family: monospace; font-size: 1.1rem; color: #fab1a0; background: rgba(0,0,0,0.5); padding: 5px 15px; border-radius: 5px; }

        .sample-label {
            position: absolute; top: 30px; left: 30px;
            background: rgba(255, 255, 255, 0.15); border: 2px solid rgba(255,255,255,0.4);
            color: rgba(255,255,255,0.8); padding: 5px 20px; font-weight: 700;
            font-size: 1.5rem; letter-spacing: 3px; border-radius: 4px;
            transform: rotate(-5deg); backdrop-filter: blur(2px);
        }
        .slide-counter-badge {
            position: absolute; top: 30px; right: 100px; /* Moved left to make room for close button */
            background: rgba(0,0,0,0.6); color: white; padding: 5px 15px; 
            border-radius: 20px; font-size: 1.2rem; backdrop-filter: blur(5px);
        }
        
        /* Close Button Styles */
        .close-modal-btn {
            position: absolute; top: 25px; right: 30px; z-index: 2005;
            color: rgba(255,255,255,0.7); font-size: 3.5rem; cursor: pointer;
            transition: 0.2s;
        }
        .close-modal-btn:hover { color: rgba(255,255,255,1); transform: scale(1.1); }

        @keyframes popIn { 0% { transform: scale(0.8); opacity:0; } 60% { transform: scale(1.1); } 100% { transform: scale(1); opacity:1; } }
        @keyframes marquee { 0% { transform: translateX(0); } 100% { transform: translateX(-100%); } }
        @keyframes fadeInModal { from { opacity: 0; } to { opacity: 1; } }
        @keyframes slideZoom { from { transform: scale(1); } to { transform: scale(1.05); } }
        .blink { animation: blink 1.5s infinite; } @keyframes blink { 50% { opacity: 0.4; } }
        
        #unlock-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.7); display: flex; justify-content: center; align-items: center; z-index: 9999; backdrop-filter: blur(5px); }
        .unlock-msg { background: white; padding: 40px 60px; border-radius: 20px; font-size: 1.5rem; font-weight: bold; color: var(--accent-color); cursor: pointer; box-shadow: 0 10px 40px rgba(0,0,0,0.2); }
    </style>
</head>
<body>

    <header>
        <div class="brand">
            <i class="fas fa-camera-retro"></i> 
            <div><?php echo htmlspecialchars($settings['event_name']); ?></div>
        </div>
        
        <div class="header-right">
            <div class="queue-stats">
                <div class="stat-item" title="รอเตรียมตัว">
                    <i class="fas fa-user-clock" style="color:var(--info)"></i>
                    <span id="stat-prep">0</span>
                </div>
                <div style="width:1px; height:20px; background:#ccc;"></div>
                <div class="stat-item" title="รอคิวทั้งหมด">
                    <i class="fas fa-users" style="color:var(--warning)"></i>
                    <span id="stat-wait">0</span>
                </div>
                <div style="width:1px; height:20px; background:#ccc;"></div>
                <div class="stat-item" title="คิวทั้งหมดในระบบ">
                    <i class="fas fa-clipboard-list" style="color:var(--total)"></i>
                    <span id="stat-total">0</span>
                </div>
            </div>
            <div class="time" id="clock-time">--:--</div>
        </div>
    </header>

    <div class="content-grid">
        <!-- Current -->
        <div class="current-queue-card">
            <div class="status-label blink" id="status-text">NOW SERVING</div>
            <div class="current-number" id="tv-current">-</div>
            <div class="location-info"><i class="fas fa-door-open"></i> เชิญเข้าห้องถ่ายภาพ</div>
        </div>

        <!-- Preparing -->
        <div class="col-wrapper">
            <div class="panel-header" style="background:var(--info)">
                <i class="fas fa-bell"></i> เตรียมตัว
            </div>
            <div id="prep-list" class="col-wrapper"></div>
        </div>

        <!-- Waiting List -->
        <div class="col-wrapper">
            <div class="panel-header" style="background:var(--warning)">
                <i class="fas fa-list-ol"></i> คิวถัดไป (ทั้งหมด)
            </div>
            <div id="next-list" class="list-container"></div>
        </div>
    </div>

    <footer>
        <div class="marquee-tag">ประกาศ</div>
        <div class="marquee-content" id="tv-marquee">กำลังเชื่อมต่อข้อมูล...</div>
        
        <?php if ($totalImages > 0): ?>
        <div class="slideshow-trigger" onclick="forceOpenSlideshow()">
            <i class="fas fa-play-circle"></i> เล่นสไลด์โชว์ (<?php echo $totalImages; ?> ภาพ)
        </div>
        <?php endif; ?>
    </footer>

    <!-- MODAL -->
    <div id="slideshow-modal">
        <!-- Close Button -->
        <div class="close-modal-btn" onclick="manualCloseSlideshow()"><i class="fas fa-times-circle"></i></div>

        <div class="slide-container">
            <div class="sample-label">ภาพตัวอย่าง (SAMPLE)</div>
            <div class="slide-counter-badge" id="slide-counter-text">1 / <?php echo $totalImages; ?></div>
            
            <img id="active-slide-img" src="" class="slide-img" alt="Slideshow">
            
            <div class="meta-overlay">
                <div class="meta-info">
                    <h3 id="meta-date"><i class="far fa-clock"></i> -</h3>
                    <p id="meta-camera"><i class="fas fa-camera"></i> -</p>
                </div>
                <div class="meta-tech" id="meta-settings">ISO - | f/- | 1/-s</div>
            </div>
        </div>
    </div>
    
    <div id="unlock-overlay"><div class="unlock-msg"><i class="fas fa-volume-up"></i> คลิกเพื่อเริ่มใช้งาน</div></div>
    <audio id="chime-sound" src="https://actions.google.com/sounds/v1/alarms/beep_short.ogg"></audio>

    <script>
        // --- CONFIG ---
        const slideImages = <?php echo json_encode($slideImages); ?>;
        const SLIDE_DURATION_MS = 7000;    // 7 วินาที
        const IMAGES_PER_ROUND = 5;        // 5 รูป
        const BREAK_DURATION_MS = 12000;   // พัก 12 วินาที
        const SCROLL_SPEED = 25;           // ยิ่งน้อยยิ่งเร็ว (ms per px)

        // --- VARS ---
        let slideIndex = 0;
        let imagesShownCount = 0;          
        let slideInterval = null;          
        let breakTimer = null;             
        let isSlideshowActive = false;     
        let isManualMode = false;
        
        let lastQueue = null;
        let lastUpdateTime = null;
        let scrollInterval = null;

        // Init Clock
        setInterval(() => document.getElementById('clock-time').innerText = new Date().toLocaleTimeString('th-TH', {hour:'2-digit',minute:'2-digit'}), 1000);
        document.getElementById('unlock-overlay').addEventListener('click', () => {
            document.getElementById('chime-sound').play().then(() => document.getElementById('unlock-overlay').style.display='none');
            if(slideImages.length > 0) startSlideshowCycle(); 
        });

        // ==========================================
        //       AUTO SCROLL LOGIC
        // ==========================================
        function startAutoScroll() {
            const container = document.getElementById('next-list');
            if (scrollInterval) clearInterval(scrollInterval);
            
            // ถ้าเนื้อหาน้อยกว่ากล่อง ไม่ต้องเลื่อน
            if (container.scrollHeight <= container.clientHeight) return;

            scrollInterval = setInterval(() => {
                // ถ้าเลื่อนถึงล่างสุด
                if (container.scrollTop + container.clientHeight >= container.scrollHeight) {
                     // หยุดแปปนึง แล้วดีดกลับไปบนสุด หรือจะทำให้เนียนกว่านี้ก็ได้
                     // ในที่นี้ให้ดีดกลับไปบนสุด
                     container.scrollTop = 0;
                } else {
                    container.scrollTop += 1;
                }
            }, SCROLL_SPEED);
        }

        // ==========================================
        //       SLIDESHOW LOGIC
        // ==========================================
        function startSlideshowCycle() {
            if (isSlideshowActive || isManualMode) return;
            imagesShownCount = 0;
            openModal();
            runSlideSequence();
        }

        function runSlideSequence() {
            clearInterval(slideInterval);
            updateSlideView(); // Show 1st image
            imagesShownCount++;

            slideInterval = setInterval(() => {
                if (!isManualMode && imagesShownCount >= IMAGES_PER_ROUND) {
                    pauseForBreak();
                } else {
                    slideIndex = (slideIndex + 1) % slideImages.length;
                    updateSlideView();
                    imagesShownCount++;
                }
            }, SLIDE_DURATION_MS);
        }

        function pauseForBreak() {
            clearInterval(slideInterval);
            closeModalUI();
            
            clearTimeout(breakTimer);
            breakTimer = setTimeout(() => {
                slideIndex = (slideIndex + 1) % slideImages.length; 
                startSlideshowCycle();
            }, BREAK_DURATION_MS);
        }

        function openModal() {
            isSlideshowActive = true;
            document.getElementById('slideshow-modal').classList.add('active');
        }

        function closeModalUI() {
            isSlideshowActive = false;
            document.getElementById('slideshow-modal').classList.remove('active');
        }

        function updateSlideView() {
            const currentImg = slideImages[slideIndex];
            const imgEl = document.getElementById('active-slide-img');
            
            // Restart Animation
            imgEl.style.animation = 'none';
            imgEl.offsetHeight; 
            imgEl.style.animation = 'slideZoom 10s infinite alternate';
            
            imgEl.src = currentImg.url;
            document.getElementById('slide-counter-text').innerText = `${slideIndex + 1} / ${slideImages.length}`;
            document.getElementById('meta-date').innerHTML = `<i class="far fa-clock"></i> ${currentImg.date}`;
            document.getElementById('meta-camera').innerHTML = `<i class="fas fa-camera"></i> ${currentImg.camera || '-'}`;
            document.getElementById('meta-settings').innerText = currentImg.settings || '';
        }

        function forceOpenSlideshow() {
            isManualMode = true;
            clearTimeout(breakTimer);
            clearInterval(slideInterval);
            openModal();
            updateSlideView();
            slideInterval = setInterval(() => {
                slideIndex = (slideIndex + 1) % slideImages.length;
                updateSlideView();
            }, SLIDE_DURATION_MS);
        }

        // New function for manual closing
        function manualCloseSlideshow() {
            isManualMode = false;
            clearInterval(slideInterval);
            closeModalUI();
            
            // Treat as taking a break, then resume auto cycle
            clearTimeout(breakTimer);
            breakTimer = setTimeout(() => {
                if(slideImages.length > 0) startSlideshowCycle();
            }, BREAK_DURATION_MS);
        }

        // ==========================================
        //       DATA FETCHING
        // ==========================================
        async function fetchTVData() {
            try {
                const res = await fetch('api/get_queue.php');
                const data = await res.json();

                // 1. Current Queue
                const currentQ = data.current_queue || '-';
                const updateTime = data.current_queue_details ? data.current_queue_details.service_start_time : null;
                let hasUpdate = false;

                document.getElementById('tv-current').innerText = currentQ;

                if(currentQ !== '-') {
                    document.getElementById('status-text').innerText = "NOW SERVING";
                    document.getElementById('status-text').style.color = "#00b894";
                    
                    if(currentQ !== lastQueue || updateTime !== lastUpdateTime) {
                        hasUpdate = true;
                        if(lastQueue !== null || updateTime !== lastUpdateTime) playAnnouncement(currentQ, 'call');
                        
                        const el = document.getElementById('tv-current');
                        el.classList.remove('animate'); void el.offsetWidth; el.classList.add('animate');
                        
                        lastQueue = currentQ; lastUpdateTime = updateTime;
                    }
                } else {
                    document.getElementById('status-text').innerText = "WAITING";
                    document.getElementById('status-text').style.color = "#636e72";
                }

                // 2. Render Lists
                updateList('prep-list', data.preparing_queues, 'prep-card');
                updateNextList(data.next_queues);

                // 3. Stats
                document.getElementById('stat-prep').innerText = (data.preparing_queues || []).length;
                document.getElementById('stat-wait').innerText = (data.next_queues || []).length;
                if(data.total_count) document.getElementById('stat-total').innerText = data.total_count;

                // 4. Update Trigger -> Close Slideshow
                if (hasUpdate) {
                    clearInterval(slideInterval);
                    clearTimeout(breakTimer);
                    closeModalUI();
                    isManualMode = false;
                    // รอ 15 วินาทีหลังมีคิวใหม่ แล้วค่อยเริ่ม Loop Slideshow ใหม่
                    breakTimer = setTimeout(startSlideshowCycle, 15000);
                }

                // Marquee
                const skipped = data.skipped_queues || [];
                let msg = `ขณะนี้คิวที่ ${currentQ} กำลังถ่ายภาพ | กรุณาเตรียมบัตรคิว...`;
                if (skipped.length > 0) msg += `   🔴 เรียกข้าม: [ ${skipped.join(' , ')} ] ติดต่อเจ้าหน้าที่`;
                document.getElementById('tv-marquee').innerText = msg;

            } catch(e) { console.error(e); }
        }

        function updateList(elementId, items, className) {
            const container = document.getElementById(elementId);
            container.innerHTML = '';
            if(!items || items.length === 0) {
                 container.innerHTML = `<div class="${className}" style="opacity:0.3; background:transparent; box-shadow:none;">-</div>`;
                 return;
            }
            items.forEach(q => {
                const d = document.createElement('div');
                d.className = className;
                d.innerText = (typeof q === 'object') ? q.queue_number : q;
                container.appendChild(d);
            });
        }

        function updateNextList(items) {
            const container = document.getElementById('next-list');
            
            // Generate HTML
            let html = '';
            if(items && items.length > 0) {
                items.forEach((q, index) => {
                    html += `<div class="${index === 0 ? 'next-card active' : 'next-card'}"><span>${index + 1}.</span> <span>${q}</span></div>`;
                });
            }

            // Update only if changed (simple check)
            // ถ้าข้อมูลเปลี่ยน หรือ container ว่างอยู่
            if (container.innerHTML !== html) {
                container.innerHTML = html;
                startAutoScroll(); // เริ่ม Scroll ใหม่เมื่อข้อมูลเปลี่ยน
            }
        }

        // Audio
        function playAnnouncement(text, type='call') {
            window.speechSynthesis.cancel();
            const chime = document.getElementById('chime-sound');
            chime.currentTime = 0; 
            chime.play().catch(()=>{});
            setTimeout(() => {
                const spokenText = text.split('').join(' ');
                const sentence = (type === 'call') ? `ขอเชิญคิวที่, ${spokenText}, เข้าห้องถ่ายภาพค่ะ` : `คิวที่, ${spokenText}, เตรียมตัวค่ะ`;
                const ut = new SpeechSynthesisUtterance(sentence);
                ut.lang = 'th-TH'; ut.rate = 0.9;
                const thVoice = window.speechSynthesis.getVoices().find(v => v.lang.includes('th'));
                if(thVoice) ut.voice = thVoice;
                window.speechSynthesis.speak(ut);
            }, 1000);
        }
        
        // Start
        setInterval(fetchTVData, 3000);
        fetchTVData();
        
        setTimeout(() => {
            if(!isSlideshowActive && slideImages.length > 0) startSlideshowCycle();
        }, 5000);

    </script>
</body>
</html>