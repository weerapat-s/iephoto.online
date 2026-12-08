// js/script.js
const API_URL = 'api';
let deviceToken = localStorage.getItem('iephoto_device_token');
let pollingInterval = null;
let currentDriveLink = ""; 
let currentQueueData = null; // เก็บข้อมูลคิวปัจจุบันไว้ใช้
let ignoredQueueId = sessionStorage.getItem('ignored_queue_id');

if (!deviceToken) {
    deviceToken = 'u_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
    localStorage.setItem('iephoto_device_token', deviceToken);
}

document.addEventListener('DOMContentLoaded', () => {
    updateQueueStatus();
    pollingInterval = setInterval(updateQueueStatus, 3000);

    const form = document.getElementById('booking-form');
    if(form) form.addEventListener('submit', handleBooking);
    
    const cancelBtn = document.getElementById('cancel-queue-btn');
    if(cancelBtn) cancelBtn.addEventListener('click', cancelQueue);

    const rebookBtn = document.getElementById('btn-rebook');
    if(rebookBtn) rebookBtn.addEventListener('click', handleRebook);

    const shareBtn = document.getElementById('btn-share-link');
    if(shareBtn) shareBtn.addEventListener('click', shareDriveLink);

    // ปุ่ม Copy & Line ใหม่
    const copyLineBtn = document.getElementById('btn-copy-line');
    if(copyLineBtn) copyLineBtn.addEventListener('click', copyAndSendToLine);
});

async function updateQueueStatus() {
    try {
        const res = await fetch(`${API_URL}/get_queue.php?token=${deviceToken}`);
        if (!res.ok) throw new Error("API Error");
        const data = await res.json();

        // System Status
        const statusBadge = document.getElementById('system-status');
        const dot = document.querySelector('.dot');
        if (data.system && data.system.is_active == 1) {
            statusBadge.innerText = "System Online";
            statusBadge.style.color = "#34C759";
            if(dot) dot.style.background = "#34C759";
        } else {
            statusBadge.innerText = "Offline";
            statusBadge.style.color = "#FF3B30";
            if(dot) dot.style.background = "#FF3B30";
        }

        // Stats
        if(document.getElementById('waiting-count')) document.getElementById('waiting-count').innerText = data.waiting_count;
        if(document.getElementById('avg-wait-time')) document.getElementById('avg-wait-time').innerText = data.avg_time_per_queue || 10;

        // --- HISTORY LOGIC ---
        const historyList = document.getElementById('history-list');
        const historyBtns = document.querySelectorAll('.history-btn-wrapper');
        
        if (data.history && data.history.length > 0) {
            historyBtns.forEach(el => el.classList.remove('hidden'));
            
            let html = '';
            data.history.forEach(h => {
                html += `
                    <div class="history-item">
                        <div class="history-info">
                            <strong>คิว: ${h.queue_number}</strong>
                            <small><i class="far fa-calendar"></i> ${h.booking_time}</small>
                        </div>
                        <a href="${h.google_drive_link}" target="_blank" class="btn-open-link">
                            <i class="fas fa-external-link-alt"></i>
                        </a>
                    </div>
                `;
            });
            if(historyList) historyList.innerHTML = html;
        } else {
            historyBtns.forEach(el => el.classList.add('hidden'));
            if(historyList) historyList.innerHTML = '<p style="text-align:center; color:#ccc;">ยังไม่มีประวัติการรับรูป</p>';
        }

        // --- ROUTER LOGIC ---
        if (data.my_queue && data.my_queue.id != ignoredQueueId) {
            showView('my-queue-view');
            currentQueueData = data.my_queue; // เก็บค่าไว้ใช้กับปุ่ม Share Line
            renderMyQueue(data.my_queue, data.current_queue);
        } else {
            if (data.system && data.system.is_active == 1) {
                showView('booking-view');
            } else {
                showView('closed-view');
            }
        }
    } catch (err) { console.error('Connection fail:', err); }
}

function renderMyQueue(q, currentQ) {
    document.getElementById('my-queue-number').innerText = q.queue_number;
    
    const statusEl = document.getElementById('my-queue-status');
    const statusBox = document.getElementById('status-display-box');
    const driveArea = document.getElementById('drive-area');
    const aheadText = document.getElementById('queues-ahead-text');
    const cancelBtn = document.getElementById('cancel-queue-btn');
    const rebookArea = document.getElementById('rebook-area');
    const currentServingEl = document.getElementById('current-serving-queue'); // ID ที่แก้ไขแล้ว
    
    statusBox.className = 'status-bar'; 
    driveArea.classList.add('hidden');
    rebookArea.classList.add('hidden');
    cancelBtn.classList.remove('hidden');

    let text = '';
    let waitTime = q.est_wait_time;

    if (q.status === 'skipped') {
        text = 'ถูกข้ามคิว (ติดต่อเจ้าหน้าที่)';
        statusBox.style.background = '#FFF3CD'; statusBox.style.color = '#D35400';
        waitTime = '-'; aheadText.innerText = '-';

    } else if (q.status === 'processing' || q.status === 'uploading') {
        text = 'เข้าห้องถ่ายภาพ';
        statusBox.className = 'status-bar active';
        statusBox.style.background = '#E8F5E9'; statusBox.style.color = '#2E7D32';
        statusBox.innerHTML = '<i class="fas fa-door-open"></i> เชิญเข้าห้องถ่ายภาพ';
        waitTime = '0'; aheadText.innerText = 'ถึงคิวแล้ว';
        cancelBtn.classList.add('hidden');
        
        if(!sessionStorage.getItem('notified_proc_'+q.id)) {
            Swal.fire({ title: 'เชิญเข้าห้องถ่ายภาพ', text: `คิว ${q.queue_number} เชิญด้านในครับ`, icon: 'success', timer: 5000, showConfirmButton: false });
            sessionStorage.setItem('notified_proc_'+q.id, '1');
        }

    } else if (q.status === 'preparing') {
        text = 'เตรียมตัว (คิวถัดไป)';
        statusBox.style.background = '#E3F2FD'; statusBox.style.color = '#1565C0'; statusBox.style.fontWeight = 'bold';
        statusBox.innerHTML = '<i class="fas fa-user-clock"></i> เตรียมตัวหน้าห้อง';
        aheadText.innerText = 'คิวถัดไป';
        
        if(!sessionStorage.getItem('notified_prep_'+q.id)) {
            Swal.fire({ title: 'เตรียมตัวนะครับ', text: 'คุณคือคิวถัดไป', icon: 'info', toast: true, position: 'top-end', timer: 3000, showConfirmButton: false });
            sessionStorage.setItem('notified_prep_'+q.id, '1');
        }

    } else if (q.status === 'waiting') {
        text = `รอเรียกคิว (${q.queues_ahead} คิว)`;
        statusBox.style.background = '#F2F2F7'; statusBox.style.color = '#8E8E93';
        aheadText.innerText = `${q.queues_ahead} คิว`;

    } else if (q.status === 'completed') {
        text = 'เสร็จสิ้น / รับรูป';
        statusBox.className = 'status-bar completed';
        statusBox.innerHTML = '<i class="fas fa-check-circle"></i> เสร็จสิ้น';
        waitTime = '0'; aheadText.innerText = '-';
        
        cancelBtn.classList.add('hidden');
        rebookArea.classList.remove('hidden');
        
        if (q.google_drive_link) {
            driveArea.classList.remove('hidden');
            document.getElementById('drive-link-btn').href = q.google_drive_link;
            currentDriveLink = q.google_drive_link;
        }
    }

    if(q.status === 'waiting' || q.status === 'skipped') statusEl.innerText = text;
    
    // อัปเดตคิวปัจจุบันและเวลารอ
    if(currentServingEl) currentServingEl.innerText = currentQ || '-';
    
    const timeEl = document.getElementById('est-wait-time');
    if(timeEl) {
        if(parseInt(waitTime) > 0) {
            timeEl.innerText = `~${waitTime} นาที`;
        } else {
            timeEl.innerText = (q.status === 'waiting') ? 'คำนวณ...' : '-';
        }
    }
}

// ฟังก์ชันใหม่: คัดลอกและส่งไลน์
function copyAndSendToLine() {
    if(!currentQueueData) return;

    const q = currentQueueData;
    let message = `🎫 คิวถ่ายรูป IE Photo\nคิวของคุณ: ${q.queue_number}\nสถานะ: ${document.getElementById('my-queue-status').innerText}\n\nติดตามคิวได้ที่นี่: ${window.location.href}`;
    
    // ถ้ามีลิงก์รูป ให้แนบไปด้วย
    if(q.google_drive_link) {
        message += `\n\n📂 รูปของคุณ: ${q.google_drive_link}`;
    }

    // Copy to Clipboard
    navigator.clipboard.writeText(message).then(() => {
        // Open Line Share
        const lineUrl = `https://line.me/R/msg/text/?${encodeURIComponent(message)}`;
        window.open(lineUrl, '_blank');
        
        Swal.fire({
            icon: 'success',
            title: 'คัดลอกและเปิดไลน์แล้ว',
            text: 'เลือกเพื่อนหรือกลุ่มที่ต้องการส่งได้เลย',
            timer: 2000,
            showConfirmButton: false
        });
    }).catch(err => {
        Swal.fire('Error', 'ไม่สามารถคัดลอกข้อความได้', 'error');
    });
}

function handleRebook() {
    Swal.fire({
        title: 'จองคิวใหม่?',
        text: "หน้าจอจะเปลี่ยนไปแสดงคิวใหม่ (ดูรูปเก่าได้ที่เมนูประวัติ)",
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'ใช่, จองใหม่',
        cancelButtonText: 'ยกเลิก'
    }).then((result) => {
        if (result.isConfirmed) {
            fetch(`${API_URL}/get_queue.php?token=${deviceToken}`)
            .then(res => res.json())
            .then(data => {
                if(data.my_queue) {
                    ignoredQueueId = data.my_queue.id;
                    sessionStorage.setItem('ignored_queue_id', ignoredQueueId);
                    updateQueueStatus();
                }
            });
        }
    });
}

async function shareDriveLink() {
    if (!currentDriveLink) return;
    if (navigator.share) {
        try { await navigator.share({ title: 'รูปถ่าย IE_PHOTO', text: 'รูปของคุณ:', url: currentDriveLink }); } catch (err) {}
    } else {
        navigator.clipboard.writeText(currentDriveLink);
        Swal.fire({ icon: 'success', title: 'คัดลอกลิงก์แล้ว', timer: 1500, showConfirmButton: false });
    }
}

async function handleBooking(e) {
    e.preventDefault();
    let name = document.getElementById('customer_name').value.trim();
    if (!name) name = "-"; 

    const btn = e.target.querySelector('button');
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> กำลังจอง...';
    btn.disabled = true;

    try {
        const res = await fetch(`${API_URL}/book_queue.php`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, token: deviceToken })
        });
        const result = await res.json();
        
        if(result.success) {
            ignoredQueueId = null;
            sessionStorage.removeItem('ignored_queue_id');
            Swal.fire({ title: 'จองสำเร็จ!', text: `คิว ${result.queue_number}`, icon: 'success', timer: 2000, showConfirmButton: false });
            updateQueueStatus();
        } else {
            Swal.fire('Error', result.message, 'error');
        }
    } catch(err) { Swal.fire('Error', 'Connection Failed', 'error'); } 
    finally { btn.innerHTML = 'จองคิวทันที'; btn.disabled = false; }
}

async function cancelQueue() {
    if ((await Swal.fire({ title: 'ยืนยันยกเลิก?', icon: 'warning', showCancelButton: true })).isConfirmed) {
        await fetch(`${API_URL}/book_queue.php`, {
            method: 'POST',
            body: JSON.stringify({ action: 'cancel', token: deviceToken })
        });
        location.reload();
    }
}

function showView(viewId) {
    document.querySelectorAll('.view-section').forEach(el => el.classList.add('hidden'));
    const target = document.getElementById(viewId);
    if(target) target.classList.remove('hidden');
}