<?php session_start(); ?>
<!DOCTYPE html>
<html lang="th">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>IE_PHOTO Admin Manager</title>
    <!-- Fonts -->
    <link href="https://fonts.googleapis.com/css2?family=Prompt:wght@300;400;500;600&display=swap" rel="stylesheet">
    <!-- Icons -->
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
    
    <style>
        :root {
            --bg-body: #f4f7f6;
            --bg-sidebar: #2c3e50;
            --text-sidebar: #ecf0f1;
            --accent: #3498db;
            --success: #27ae60;
            --danger: #e74c3c;
            --warning: #f39c12;
            --info: #9b59b6;
            --card-bg: #ffffff;
            --shadow: 0 4px 6px rgba(0,0,0,0.05);
        }

        * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Prompt', sans-serif; }
        
        body { 
            background: var(--bg-body); 
            height: 100vh; 
            display: flex; 
            overflow: hidden; 
        }

        /* --- LOGIN SCREEN --- */
        .login-wrapper {
            position: fixed; top: 0; left: 0; width: 100%; height: 100%;
            background: #34495e;
            display: flex; justify-content: center; align-items: center;
            z-index: 999;
        }
        .login-card {
            background: white; padding: 40px; border-radius: 12px;
            width: 350px; text-align: center;
            box-shadow: 0 15px 35px rgba(0,0,0,0.2);
        }
        .inp-form {
            width: 100%; padding: 12px;
            border: 2px solid #dfe6e9; border-radius: 8px;
            outline: none; margin-bottom: 15px; font-size: 1rem; transition: 0.3s;
        }
        .inp-form:focus { border-color: var(--accent); }
        .btn-login {
            width: 100%; padding: 12px;
            background: var(--accent); color: white;
            border: none; border-radius: 8px;
            font-weight: bold; cursor: pointer; transition: 0.2s;
        }
        .btn-login:hover { background: #2980b9; }

        /* --- MAIN LAYOUT --- */
        .sidebar {
            width: 260px;
            background: var(--bg-sidebar);
            color: var(--text-sidebar);
            display: flex; flex-direction: column;
            padding: 25px;
            flex-shrink: 0; 
            box-shadow: 2px 0 10px rgba(0,0,0,0.1);
        }
        .brand { 
            font-size: 1.4rem; margin-bottom: 40px; font-weight: 600; 
            display: flex; align-items: center; gap: 12px; color: white;
            padding-bottom: 20px; border-bottom: 1px solid rgba(255,255,255,0.1);
        }
        
        .menu-item {
            padding: 12px 15px;
            margin-bottom: 8px;
            border-radius: 8px;
            cursor: pointer;
            display: flex; align-items: center; gap: 12px;
            transition: all 0.2s;
            color: #bdc3c7; font-weight: 500;
        }
        .menu-item:hover, .menu-item.active { background: rgba(255,255,255,0.1); color: white; transform: translateX(5px); }
        .menu-item.logout { margin-top: auto; color: #e74c3c; }
        .menu-item.logout:hover { background: rgba(231, 76, 60, 0.1); color: #ff6b6b; }

        .main-content {
            flex: 1;
            display: flex;
            flex-direction: column;
            overflow: hidden;
            position: relative;
        }

        .top-bar {
            background: white;
            padding: 0 30px;
            border-bottom: 1px solid #dfe6e9;
            display: flex; justify-content: space-between; align-items: center;
            height: 70px;
            box-shadow: 0 2px 5px rgba(0,0,0,0.02);
        }
        .clock-badge {
            background: #f1f2f6; color: #2c3e50; padding: 5px 12px; 
            border-radius: 20px; font-size: 0.9rem; font-weight: 500;
            display: flex; align-items: center; gap: 8px;
        }

        /* --- KANBAN BOARD --- */
        .board-container {
            flex: 1;
            overflow-x: auto;
            overflow-y: hidden;
            padding: 25px;
            display: flex;
            gap: 20px;
        }
        
        .kanban-col {
            flex: 1;
            min-width: 280px;
            max-width: 380px;
            background: #dfe6e9;
            border-radius: 12px;
            display: flex; flex-direction: column;
            height: 100%;
            border-top: 5px solid transparent;
        }
        /* Color Coded Columns */
        .kanban-col.col-wait { border-top-color: var(--warning); background: #fdf6e3; }
        .kanban-col.col-prep { border-top-color: var(--info); background: #f4ecf7; }
        .kanban-col.col-skip { border-top-color: var(--danger); background: #fce4ec; max-width: 260px; }
        .kanban-col.col-proc { border-top-color: var(--accent); background: #eaf2f8; }
        .kanban-col.col-done { border-top-color: var(--success); background: #e9f7ef; }

        .col-header {
            padding: 15px 20px;
            font-weight: 600;
            font-size: 1.1rem;
            display: flex; justify-content: space-between; align-items: center;
            color: #555;
        }
        .count-badge {
            background: rgba(0,0,0,0.1); padding: 2px 10px; border-radius: 12px; font-size: 0.9rem;
        }

        .col-body {
            flex: 1;
            padding: 15px;
            overflow-y: auto;
            scrollbar-width: thin;
        }
        .empty-state {
            text-align: center; color: #aaa; margin-top: 50px; font-style: italic; font-size: 0.9rem;
        }

        /* --- CARDS --- */
        .q-card {
            background: var(--card-bg);
            padding: 16px;
            margin-bottom: 12px;
            border-radius: 10px;
            box-shadow: var(--shadow);
            transition: transform 0.2s, box-shadow 0.2s;
            border-left: 4px solid #ccc;
        }
        .q-card:hover { transform: translateY(-3px); box-shadow: 0 8px 15px rgba(0,0,0,0.1); }

        .q-card.status-waiting { border-left-color: var(--warning); }
        .q-card.status-preparing { border-left-color: var(--info); }
        .q-card.status-processing { border-left-color: var(--accent); }
        .q-card.status-completed { border-left-color: var(--success); opacity: 0.7; }
        .q-card.status-skipped { border-left-color: var(--danger); }

        .q-info { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
        .q-number { font-size: 1.3rem; font-weight: 700; color: #2c3e50; }
        .q-time { font-size: 0.8rem; color: #95a5a6; display: flex; align-items: center; gap: 4px; }
        .q-name { font-size: 0.95rem; color: #34495e; margin-bottom: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

        .q-actions { display: flex; gap: 8px; flex-wrap: wrap; }
        .btn-action {
            flex: 1; padding: 8px 10px;
            border: none; border-radius: 6px;
            font-size: 0.85rem; cursor: pointer; color: white;
            transition: 0.2s; display: flex; justify-content: center; align-items: center; gap: 5px;
        }
        .btn-action:hover { filter: brightness(0.9); }
        
        .btn-auto-call {
            background: linear-gradient(135deg, var(--info), #8e44ad);
            color: white; border: none; width: 100%; padding: 12px;
            border-radius: 8px; font-weight: 600; cursor: pointer;
            box-shadow: 0 4px 10px rgba(142, 68, 173, 0.3);
            margin-bottom: 10px; transition: 0.2s;
            display: flex; align-items: center; justify-content: center; gap: 8px;
        }
        .btn-auto-call:hover { transform: scale(1.02); }

        /* --- MODAL --- */
        .modal-overlay {
            position: fixed; top: 0; left: 0; width: 100%; height: 100%;
            background: rgba(0,0,0,0.5);
            display: none; justify-content: center; align-items: center;
            z-index: 1000; backdrop-filter: blur(3px);
            opacity: 0; transition: opacity 0.3s;
        }
        .modal-overlay.visible { display: flex; opacity: 1; }
        
        .modal-content {
            background: white; padding: 30px;
            border-radius: 16px; width: 90%; max-width: 500px;
            box-shadow: 0 20px 50px rgba(0,0,0,0.2);
            transform: scale(0.9); transition: transform 0.3s;
        }
        .modal-overlay.visible .modal-content { transform: scale(1); }
        
        .modal-header { font-size: 1.4rem; font-weight: 600; margin-bottom: 20px; color: #2c3e50; border-bottom: 1px solid #eee; padding-bottom: 15px; display: flex; justify-content: space-between; }
        .modal-footer { margin-top: 25px; display: flex; justify-content: flex-end; gap: 10px; }
        
        .flat-select, .flat-input { width: 100%; padding: 12px; border: 1px solid #dfe6e9; border-radius: 8px; margin-bottom: 15px; font-size: 1rem; }
        label { display: block; margin-bottom: 8px; font-weight: 500; color: #7f8c8d; }

        /* Guide Styles */
        .guide-step { display: flex; gap: 15px; margin-bottom: 20px; align-items: flex-start; }
        .step-icon { width: 40px; height: 40px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: white; flex-shrink: 0; font-size: 1.2rem; }
        .step-content h4 { margin-bottom: 5px; color: #2c3e50; }
        .step-content p { font-size: 0.9rem; color: #7f8c8d; line-height: 1.4; }

        /* Toast */
        #toast {
            visibility: hidden; min-width: 250px; background-color: #333; color: #fff; text-align: center; border-radius: 8px; padding: 16px; position: fixed; z-index: 1001; left: 50%; bottom: 30px; transform: translateX(-50%); font-size: 1rem; box-shadow: 0 5px 15px rgba(0,0,0,0.2);
        }
        #toast.show { visibility: visible; animation: fadein 0.5s, fadeout 0.5s 2.5s; }
        @keyframes fadein { from {bottom: 0; opacity: 0;} to {bottom: 30px; opacity: 1;} }
        @keyframes fadeout { from {bottom: 30px; opacity: 1;} to {bottom: 0; opacity: 0;} }

    </style>
</head>
<body>

    <?php if (!isset($_SESSION['admin_logged_in'])): ?>
    <!-- LOGIN PAGE -->
    <div class="login-wrapper">
        <form id="login-form" class="login-card">
            <h2 style="margin-bottom: 30px; color: #2c3e50;"><i class="fas fa-user-shield"></i> Admin Panel</h2>
            <input type="text" id="username" class="inp-form" placeholder="Username" required>
            <input type="password" id="password" class="inp-form" placeholder="Password" required>
            <button type="submit" class="btn-login">เข้าสู่ระบบ</button>
        </form>
    </div>
    <?php else: ?>
    
    <!-- DASHBOARD LAYOUT -->
    <div class="sidebar">
        <div class="brand">
            <i class="fas fa-camera-retro"></i> 
            <span>IE_PHOTO<br><small style="font-size:0.8rem; font-weight:400; opacity:0.7;">Manager</small></span>
        </div>
        
        <div class="menu-item active">
            <i class="fas fa-columns" style="width:20px"></i> จัดการคิว
        </div>
        
        <div class="menu-item" onclick="openSettings()">
            <i class="fas fa-sliders-h" style="width:20px"></i> ตั้งค่าระบบ
        </div>
        
        <div class="menu-item" onclick="window.open('../tv_display.php', '_blank')">
            <i class="fas fa-tv" style="width:20px"></i> จอทีวี
        </div>

        <div class="menu-item" onclick="openGuide()">
            <i class="fas fa-book-reader" style="width:20px"></i> คู่มือการใช้งาน
        </div>

        <div class="menu-item logout" onclick="logout()">
            <i class="fas fa-sign-out-alt" style="width:20px"></i> ออกจากระบบ
        </div>
    </div>

    <div class="main-content">
        <div class="top-bar">
            <div style="font-size: 1.2rem; font-weight: 600; color:#2c3e50;">Dashboard Overview</div>
            
            <div style="display:flex; gap:15px; align-items:center;">
                <div class="clock-badge">
                    <i class="far fa-clock"></i> <span id="clock">--:--</span>
                </div>
                <button onclick="confirmReset()" class="btn-action" style="background:#e74c3c; padding:8px 15px; width:auto;">
                    <i class="fas fa-trash-alt"></i> Reset System
                </button>
            </div>
        </div>

        <div class="board-container">
            <!-- COL 1: Waiting -->
            <div class="kanban-col col-wait">
                <div class="col-header" style="color:var(--warning)">
                    <span><i class="fas fa-user-clock"></i> รอเรียก (Waiting)</span>
                    <span id="count-wait" class="count-badge">0</span>
                </div>
                <div style="padding: 10px 15px 0 15px;">
                    <button class="btn-auto-call" onclick="autoCallPrepare()">
                        <i class="fas fa-magic"></i> เรียกเตรียมตัวอัตโนมัติ
                    </button>
                </div>
                <div id="col-waiting" class="col-body"></div>
            </div>

            <!-- COL 2: Preparing -->
            <div class="kanban-col col-prep">
                <div class="col-header" style="color:var(--info)">
                    <span><i class="fas fa-clipboard-check"></i> เตรียมตัว (Prep)</span>
                    <span id="count-prep" class="count-badge">0</span>
                </div>
                <div id="col-preparing" class="col-body"></div>
            </div>

             <!-- COL 3: Skipped -->
             <div class="kanban-col col-skip">
                <div class="col-header" style="color:var(--danger)">
                    <span><i class="fas fa-user-slash"></i> ข้าม (Skipped)</span>
                    <span id="count-skip" class="count-badge">0</span>
                </div>
                <div id="col-skipped" class="col-body"></div>
            </div>

            <!-- COL 4: Processing -->
            <div class="kanban-col col-proc">
                <div class="col-header" style="color:var(--accent)">
                    <span><i class="fas fa-camera"></i> สตูดิโอ (Studio)</span>
                    <span id="count-proc" class="count-badge">0</span>
                </div>
                <div id="col-processing" class="col-body"></div>
            </div>

            <!-- COL 5: Done -->
            <div class="kanban-col col-done">
                <div class="col-header" style="color:var(--success)">
                    <span><i class="fas fa-check-circle"></i> เสร็จสิ้น (Done)</span>
                    <span id="count-done" class="count-badge">0</span>
                </div>
                <div id="col-completed" class="col-body"></div>
            </div>
        </div>
    </div>

    <!-- MODAL: SETTINGS -->
    <div id="settings-modal" class="modal-overlay">
        <div class="modal-content">
            <div class="modal-header">
                <span><i class="fas fa-sliders-h"></i> ตั้งค่าระบบ</span>
                <i class="fas fa-times" style="cursor:pointer;" onclick="closeModal('settings-modal')"></i>
            </div>
            
            <label>ชื่องาน (Event Name):</label>
            <input type="text" id="set-name" class="flat-input" placeholder="เช่น IE_PHOTO Event">

            <label>สีธีม (Theme Color):</label>
            <div style="display:flex; gap:10px; align-items:center; margin-bottom:15px;">
                <input type="color" id="set-color" class="flat-input" style="height: 50px; width:100px; padding:5px; margin:0;">
                <span style="font-size:0.9rem; color:#888;">เลือกสีหลักที่จะแสดงบนหน้าจอ TV และมือถือ</span>
            </div>

            <label>สถานะระบบ:</label>
            <select id="set-active" class="flat-select">
                <option value="1">🟢 เปิดรับคิว (Online)</option>
                <option value="0">🔴 ปิดรับคิว (Offline)</option>
            </select>

            <div class="modal-footer">
                <button onclick="closeModal('settings-modal')" class="btn-action" style="background:#bdc3c7; width:auto; color:#333;">ยกเลิก</button>
                <button onclick="saveSettings()" class="btn-action" style="background:var(--success); width:auto; padding:10px 25px;">บันทึก</button>
            </div>
        </div>
    </div>

    <!-- MODAL: GUIDE -->
    <div id="guide-modal" class="modal-overlay">
        <div class="modal-content">
            <div class="modal-header">
                <span><i class="fas fa-book"></i> ขั้นตอนการทำงาน</span>
                <i class="fas fa-times" style="cursor:pointer;" onclick="closeModal('guide-modal')"></i>
            </div>
            
            <div class="guide-step">
                <div class="step-icon" style="background:var(--warning)">1</div>
                <div class="step-content">
                    <h4>Waiting (รอเรียก)</h4>
                    <p>คิวที่ลูกค้าจองเข้ามาจะมาอยู่ที่นี่ กด <strong>"เตรียมตัว"</strong> หรือปุ่ม <strong>"Auto Call"</strong> เพื่อเรียกคิวไปเตรียมความพร้อม (จอ TV จะประกาศ)</p>
                </div>
            </div>

            <div class="guide-step">
                <div class="step-icon" style="background:var(--info)">2</div>
                <div class="step-content">
                    <h4>Preparing (เตรียมตัว)</h4>
                    <p>ลูกค้ากำลังเตรียมตัวหน้าห้อง เมื่อพร้อมแล้วกด <strong>"เข้าห้อง"</strong> เพื่อส่งลูกค้าเข้าสตูดิโอ</p>
                </div>
            </div>

            <div class="guide-step">
                <div class="step-icon" style="background:var(--accent)">3</div>
                <div class="step-content">
                    <h4>Studio (กำลังถ่าย)</h4>
                    <p>กำลังถ่ายภาพ หากลูกค้าไม่สนใจเสียงเรียก กด <strong>"เรียกซ้ำ"</strong> เมื่อถ่ายเสร็จกด <strong>"จบงาน"</strong> เพื่อแนบลิงก์รูปภาพ</p>
                </div>
            </div>

            <div class="guide-step">
                <div class="step-icon" style="background:var(--danger)">X</div>
                <div class="step-content">
                    <h4>Skipped (ข้าม)</h4>
                    <p>คิวที่ไม่อยู่หรือถูกข้าม สามารถกด <strong>"เรียกเตรียม"</strong> เพื่อดึงกลับมาใหม่ได้</p>
                </div>
            </div>

            <div class="modal-footer">
                <button onclick="closeModal('guide-modal')" class="btn-action" style="background:var(--accent); width:100%;">เข้าใจแล้ว</button>
            </div>
        </div>
    </div>

    <!-- MODAL: DRIVE LINK -->
    <div id="drive-modal" class="modal-overlay">
        <div class="modal-content">
            <div class="modal-header">
                <span><i class="fas fa-check-circle"></i> จบงาน / ส่งรูป</span>
                <i class="fas fa-times" style="cursor:pointer;" onclick="closeModal('drive-modal')"></i>
            </div>
            <p style="margin-bottom:20px; font-size:1.1rem;">กำลังจบงานคิวที่: <strong id="drive-q-num" style="color:var(--accent); font-size:1.3rem;">-</strong></p>
            
            <label>ลิงก์ Google Drive (ถ้ามี):</label>
            <input type="text" id="drive-link" class="flat-input" placeholder="วาง URL ที่นี่ (เช่น https://drive.google.com/...)">
            
            <div style="background:#f8f9fa; padding:15px; border-radius:8px; margin-bottom:20px;">
                <small style="color:#7f8c8d; display:block; margin-bottom:5px;"><i class="fas fa-info-circle"></i> คำแนะนำ:</small>
                <a href="https://drive.google.com/" target="_blank" style="text-decoration:none; color:var(--accent); font-weight:600;">
                    <i class="fas fa-external-link-alt"></i> เปิด Google Drive เพื่ออัปโหลด
                </a>
            </div>

            <div class="modal-footer">
                <button onclick="closeModal('drive-modal')" class="btn-action" style="background:#bdc3c7; width:auto; color:#333;">ยกเลิก</button>
                <button onclick="saveDriveAndComplete()" class="btn-action" style="background:var(--success); width:auto; padding:10px 25px;">ยืนยันจบงาน</button>
            </div>
        </div>
    </div>

    <!-- Toast Notification -->
    <div id="toast">ข้อความแจ้งเตือน</div>

    <?php endif; ?>

    <script>
        const API_URL = '../api/admin_action.php';
        let currentEditId = null;
        let systemSettings = {};

        document.addEventListener('DOMContentLoaded', () => {
            // Clock
            setInterval(() => {
                const clock = document.getElementById('clock');
                if(clock) clock.innerText = new Date().toLocaleTimeString('th-TH', {hour:'2-digit', minute:'2-digit'});
            }, 1000);

            // Login Handler
            const loginForm = document.getElementById('login-form');
            if(loginForm) {
                loginForm.addEventListener('submit', async (e) => {
                    e.preventDefault();
                    const u = document.getElementById('username').value;
                    const p = document.getElementById('password').value;
                    try {
                        const res = await fetch(API_URL, {
                            method: 'POST', body: JSON.stringify({action:'login', username:u, password:p})
                        });
                        const data = await res.json();
                        if(data.success) location.reload();
                        else showToast('Login Failed: ' + data.message);
                    } catch(err) { showToast('Connection Error'); }
                });
            } else {
                fetchData();
                setInterval(fetchData, 3000);
            }
        });

        // --- CORE FUNCTIONS ---
        async function fetchData() {
            if(document.querySelector('.modal-overlay.visible')) return;

            try {
                const res = await fetch(API_URL, { method: 'POST', body: JSON.stringify({action: 'get_dashboard_data'}) });
                const data = await res.json();
                
                if(data.success) {
                    renderBoard(data.queues);
                    systemSettings = data.settings;
                } else if(data.message === 'Unauthorized') {
                    location.reload();
                }
            } catch(e) { console.error(e); }
        }

        async function autoCallPrepare() {
            try {
                const res = await fetch(API_URL, { method: 'POST', body: JSON.stringify({action: 'call_next_prepare'}) });
                const data = await res.json();
                if(data.success) {
                    showToast('เรียกคิวถัดไปเรียบร้อย ✅');
                    fetchData();
                } else {
                    showToast('ไม่มีคิวที่รออยู่ ⚠️');
                }
            } catch(e) { console.error(e); }
        }

        function renderBoard(queues) {
            const cols = {
                waiting: document.getElementById('col-waiting'),
                preparing: document.getElementById('col-preparing'),
                skipped: document.getElementById('col-skipped'),
                processing: document.getElementById('col-processing'),
                completed: document.getElementById('col-completed')
            };
            
            const counts = { waiting:0, preparing:0, skipped:0, processing:0, completed:0 };

            // Clear Columns
            Object.values(cols).forEach(c => c.innerHTML = '');

            queues.forEach(q => {
                const card = document.createElement('div');
                card.className = `q-card status-${q.status}`;
                
                // --- Button Logic ---
                let btns = '';
                if(q.status === 'waiting') {
                    counts.waiting++;
                    btns = `<button class="btn-action" style="background:var(--info)" onclick="updateStatus(${q.id}, 'preparing')"><i class="fas fa-bullhorn"></i> เตรียมตัว</button>
                            <button class="btn-action" style="background:var(--danger)" onclick="updateStatus(${q.id}, 'skipped')"><i class="fas fa-times"></i> ข้าม</button>`;
                } 
                else if(q.status === 'preparing') { 
                    counts.preparing++;
                    btns = `<button class="btn-action" style="background:var(--accent)" onclick="updateStatus(${q.id}, 'processing')"><i class="fas fa-camera"></i> เข้าห้อง</button>
                            <button class="btn-action" style="background:var(--danger)" onclick="updateStatus(${q.id}, 'skipped')"><i class="fas fa-times"></i> ข้าม</button>`;
                }
                else if(q.status === 'skipped') {
                    counts.skipped++;
                    btns = `<button class="btn-action" style="background:var(--info)" onclick="updateStatus(${q.id}, 'preparing')"><i class="fas fa-redo"></i> เรียกเตรียม</button>`;
                } 
                else if(q.status === 'processing') {
                    counts.processing++;
                    btns = `
                        <button class="btn-action" style="background:#555; margin-bottom:5px; width:100%;" onclick="updateStatus(${q.id}, 'processing')"><i class="fas fa-volume-up"></i> เรียกซ้ำ</button>
                        <div style="display:flex; gap:5px; width:100%;">
                            <button class="btn-action" style="background:var(--success)" onclick="openDriveModal(${q.id}, '${q.queue_number}', '${q.google_drive_link||''}')"><i class="fas fa-check"></i> จบงาน</button>
                            <button class="btn-action" style="background:var(--warning)" onclick="updateStatus(${q.id}, 'preparing')"><i class="fas fa-undo"></i> ย้อน</button>
                        </div>
                    `;
                } 
                else if(q.status === 'completed') {
                    counts.completed++;
                    card.style.cursor = 'pointer';
                    card.onclick = () => openDriveModal(q.id, q.queue_number, q.google_drive_link||'');
                }

                card.innerHTML = `
                    <div class="q-info">
                        <span class="q-number">${q.queue_number}</span>
                        <span class="q-time"><i class="far fa-clock"></i> ${q.booking_time.substring(11,16)}</span>
                    </div>
                    <div class="q-name">${q.customer_name || '-'}</div>
                    ${q.status !== 'completed' ? `<div class="q-actions">${btns}</div>` : ''}
                `;

                if(cols[q.status]) cols[q.status].appendChild(card);
            });

            // Empty State
            Object.keys(cols).forEach(key => {
                if(counts[key] === 0) cols[key].innerHTML = `<div class="empty-state">ไม่มีรายการ</div>`;
            });

            // Update Counts
            document.getElementById('count-wait').innerText = counts.waiting;
            document.getElementById('count-prep').innerText = counts.preparing;
            document.getElementById('count-skip').innerText = counts.skipped;
            document.getElementById('count-proc').innerText = counts.processing;
            document.getElementById('count-done').innerText = counts.completed;
        }

        async function updateStatus(id, status) {
            await fetch(API_URL, {
                method: 'POST', body: JSON.stringify({action: 'update_status', id, status})
            });
            showToast('อัปเดตสถานะเรียบร้อย 👍');
            fetchData();
        }

        // --- MODAL HANDLERS ---
        function openSettings() {
            if(systemSettings) {
                document.getElementById('set-name').value = systemSettings.event_name;
                document.getElementById('set-color').value = systemSettings.theme_color;
                document.getElementById('set-active').value = systemSettings.is_active;
            }
            document.getElementById('settings-modal').classList.add('visible');
        }

        function openGuide() {
            document.getElementById('guide-modal').classList.add('visible');
        }

        async function saveSettings() {
            const data = {
                action: 'save_settings',
                event_name: document.getElementById('set-name').value,
                theme_color: document.getElementById('set-color').value,
                is_active: document.getElementById('set-active').value
            };
            await fetch(API_URL, { method: 'POST', body: JSON.stringify(data) });
            showToast('บันทึกการตั้งค่าแล้ว 💾');
            closeModal('settings-modal');
            fetchData();
        }

        function openDriveModal(id, qNum, link) {
            currentEditId = id;
            document.getElementById('drive-q-num').innerText = qNum;
            document.getElementById('drive-link').value = link;
            document.getElementById('drive-modal').classList.add('visible');
        }

        async function saveDriveAndComplete() {
            const link = document.getElementById('drive-link').value;
            await fetch(API_URL, { method: 'POST', body: JSON.stringify({action: 'update_drive_link', id: currentEditId, link}) });
            await fetch(API_URL, { method: 'POST', body: JSON.stringify({action: 'update_status', id: currentEditId, status: 'completed'}) });
            showToast('จบงานเรียบร้อย 🎉');
            closeModal('drive-modal');
            fetchData();
        }

        function closeModal(id) {
            document.getElementById(id).classList.remove('visible');
            currentEditId = null;
        }

        // --- UTILS ---
        function showToast(message) {
            const x = document.getElementById("toast");
            x.innerText = message;
            x.className = "show";
            setTimeout(function(){ x.className = x.className.replace("show", ""); }, 3000);
        }

        async function confirmReset() {
            if(confirm('คำเตือน: การกระทำนี้จะลบข้อมูลคิวทั้งหมด!\nต้องการเริ่มงานใหม่ใช่หรือไม่?')) {
                const p = prompt('กรุณาใส่รหัสผ่านแอดมิน (wasurat9119):');
                if(p === 'wasurat9119') {
                    await fetch(API_URL, { method: 'POST', body: JSON.stringify({action: 'reset_system'}) });
                    location.reload();
                } else {
                    showToast('รหัสผ่านไม่ถูกต้อง ❌');
                }
            }
        }

        async function logout() {
            if(confirm('ต้องการออกจากระบบ?')) {
                await fetch(API_URL, { method: 'POST', body: JSON.stringify({action: 'logout'}) });
                location.reload();
            }
        }
    </script>
</body>
</html>