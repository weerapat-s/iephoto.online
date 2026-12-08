const API_URL = '../api/admin_action.php';
let currentQueues = [];
let editId = null;

document.addEventListener('DOMContentLoaded', () => {
    // Clock
    setInterval(() => {
        const now = new Date();
        const time = now.toLocaleTimeString('th-TH', {hour:'2-digit', minute:'2-digit'});
        const el = document.getElementById('clock');
        if(el) el.innerText = time;
    }, 1000);

    const loginForm = document.getElementById('login-form');
    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const u = document.getElementById('user').value;
            const p = document.getElementById('pass').value;
            const res = await fetch(API_URL, { method:'POST', body: JSON.stringify({action:'login', username:u, password:p}) });
            const d = await res.json();
            if(d.success) location.reload(); else alert(d.message);
        });
    } else {
        fetchData();
        setInterval(fetchData, 3000);
    }
});

async function fetchData() {
    // Prevent refresh if dragging or modal open (Simple check)
    if(document.getElementById('detail-modal') && document.getElementById('detail-modal').style.display === 'flex') return;

    try {
        const res = await fetch(API_URL, { method:'POST', body: JSON.stringify({action:'get_dashboard_data'}) });
        const data = await res.json();
        if(data.success) {
            currentQueues = data.queues;
            renderBoard(data.queues);
            renderStats(data.stats);
        } else if (data.message === 'Unauthorized') location.reload();
    } catch(e) { console.error(e); }
}

function renderStats(stats) {
    document.getElementById('stat-total').innerText = stats.total;
    document.getElementById('stat-waiting').innerText = stats.waiting;
    document.getElementById('stat-completed').innerText = stats.completed;
    document.getElementById('stat-skipped').innerText = stats.skipped;
}

function renderBoard(queues) {
    const cols = {
        waiting: document.getElementById('col-waiting'),
        skipped: document.getElementById('col-skipped'),
        processing: document.getElementById('col-processing'),
        completed: document.getElementById('col-completed')
    };
    
    // Clear
    Object.values(cols).forEach(c => c.innerHTML = '');

    queues.forEach(q => {
        const card = document.createElement('div');
        card.className = `q-card ${q.status} ${q.google_drive_link ? 'has-link' : ''}`;
        card.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center;">
                <strong style="font-size:1.2rem; color:var(--primary-color)">${q.queue_number}</strong>
                <small>${q.customer_name}</small>
            </div>
            <div style="font-size:0.8rem; color:#888; margin-top:5px;">
                <i class="far fa-clock"></i> ${q.booking_time.substring(11, 16)}
            </div>
        `;
        
        // Dynamic Buttons based on Column
        const actions = document.createElement('div');
        actions.className = 'q-actions';

        if (q.status === 'waiting') {
            actions.innerHTML = `
                <button class="q-btn btn-next" onclick="updateStatus(${q.id}, 'processing')">เรียกถ่าย</button>
                <button class="q-btn btn-skip" onclick="updateStatus(${q.id}, 'skipped')">ข้าม</button>
            `;
        } else if (q.status === 'skipped') {
            actions.innerHTML = `
                <button class="q-btn btn-next" onclick="updateStatus(${q.id}, 'processing')">เรียกใหม่</button>
                <button class="q-btn" onclick="cancelQ(${q.id})">ยกเลิก</button>
            `;
        } else if (q.status === 'processing') {
            actions.innerHTML = `
                <button class="q-btn btn-next" style="background:#00b894; color:white;" onclick="openDetail(${q.id})">ส่งงาน</button>
                <button class="q-btn btn-skip" onclick="updateStatus(${q.id}, 'waiting')">กลับไปรอ</button>
            `;
        } else if (q.status === 'completed') {
             card.onclick = () => openDetail(q.id);
        }

        if(q.status !== 'completed') card.appendChild(actions);
        if(cols[q.status]) cols[q.status].appendChild(card);
    });
}

async function updateStatus(id, status) {
    await fetch(API_URL, { method:'POST', body: JSON.stringify({action:'update_status', id, status}) });
    fetchData();
}

async function cancelQ(id) {
    if(!confirm('ลบคิวนี้?')) return;
    await fetch(API_URL, { method:'POST', body: JSON.stringify({action:'cancel_queue', id}) });
    fetchData();
}

// Modal Details
function openDetail(id) {
    editId = id;
    const q = currentQueues.find(x => x.id == id);
    document.getElementById('modal-title').innerText = `ส่งงาน: ${q.queue_number}`;
    document.getElementById('drive-link-input').value = q.google_drive_link || '';
    
    // ตั้งค่าปุ่มเปิด Drive (ถ้ายังไม่มีลิงก์ ให้ไปหน้าหลัก Drive เพื่ออัปโหลด)
    const driveBtn = document.getElementById('open-drive-btn');
    if (q.google_drive_link) {
        driveBtn.href = q.google_drive_link;
        driveBtn.innerHTML = '<i class="fas fa-check"></i> ตรวจสอบลิงก์ที่แนบแล้ว';
    } else {
        driveBtn.href = "https://drive.google.com/"; 
        driveBtn.innerHTML = '<i class="fas fa-cloud-upload-alt"></i> เปิด Drive เพื่อสร้างโฟลเดอร์/อัปโหลด';
    }

    document.getElementById('detail-modal').style.display = 'flex';
}

function closeModal() {
    document.getElementById('detail-modal').style.display = 'none';
    editId = null;
}

async function saveDetails() {
    const link = document.getElementById('drive-link-input').value;
    
    // 1. Save Link
    await fetch(API_URL, { method:'POST', body: JSON.stringify({action:'update_drive_link', id:editId, link}) });
    
    // 2. Mark Completed
    await fetch(API_URL, { method:'POST', body: JSON.stringify({action:'update_status', id:editId, status:'completed'}) });
    
    closeModal();
    fetchData();
}

async function confirmReset() {
    if(confirm('Warning: ล้างข้อมูลทั้งหมด?')) {
        const p = prompt('Password (wasurat9119):');
        if(p === 'wasurat9119') {
            await fetch(API_URL, { method:'POST', body: JSON.stringify({action:'reset_system'}) });
            location.reload();
        }
    }
}

async function logout() {
    await fetch(API_URL, { method:'POST', body: JSON.stringify({action:'logout'}) });
    location.reload();
}