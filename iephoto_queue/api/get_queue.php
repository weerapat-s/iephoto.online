<?php
header('Content-Type: application/json');
header("Cache-Control: no-store, no-cache, must-revalidate, max-age=0");

// ตรวจสอบ path ของ db.php
if (file_exists('../db.php')) {
    require_once '../db.php';
} else {
    require_once 'db.php'; 
}

$token = isset($_GET['token']) ? $_GET['token'] : '';

try {
    $response = [];

    // 1. Settings (ดึงค่าสีและชื่องาน)
    if (function_exists('getSystemSettings')) {
        $response['system'] = getSystemSettings($conn);
    } else {
        // Fallback กรณีไม่มี function
        $stmtSet = $conn->query("SELECT * FROM system_settings WHERE is_active = 1 LIMIT 1");
        $response['system'] = $stmtSet->fetch(PDO::FETCH_ASSOC);
    }

    // 2. Stats
    $stmtWait = $conn->query("SELECT COUNT(*) as count FROM queue_data WHERE status = 'waiting'");
    $response['waiting_count'] = $stmtWait->fetch(PDO::FETCH_ASSOC)['count'];

    // 3. Current Queue (Processing/Uploading)
    $stmtCurr = $conn->query("SELECT * FROM queue_data WHERE status IN ('processing', 'uploading') ORDER BY service_start_time DESC LIMIT 1");
    $current = $stmtCurr->fetch(PDO::FETCH_ASSOC);
    $response['current_queue'] = $current ? $current['queue_number'] : '-';
    $response['current_queue_details'] = $current;

    // 4. Preparing Queue
    $stmtPrep = $conn->query("SELECT * FROM queue_data WHERE status = 'preparing' ORDER BY id ASC");
    $response['preparing_queues'] = $stmtPrep->fetchAll(PDO::FETCH_ASSOC);

    // 5. Next Queues (Waiting) - ** แก้ไข: เอา LIMIT ออกเพื่อให้แสดงทั้งหมด **
    $stmtNext = $conn->query("SELECT queue_number FROM queue_data WHERE status = 'waiting' ORDER BY id ASC"); 
    $response['next_queues'] = $stmtNext->fetchAll(PDO::FETCH_COLUMN);

    // 6. Skipped Queues
    $stmtSkip = $conn->query("SELECT queue_number FROM queue_data WHERE status = 'skipped' ORDER BY id ASC");
    $response['skipped_queues'] = $stmtSkip->fetchAll(PDO::FETCH_COLUMN);
    
    // เพิ่ม: นับจำนวนคิวทั้งหมดของวันนี้ (สำหรับจอ TV)
    $stmtTotal = $conn->query("SELECT COUNT(*) as total FROM queue_data WHERE DATE(booking_time) = CURDATE()");
    $response['total_count'] = $stmtTotal->fetch(PDO::FETCH_ASSOC)['total'];

    // 7. User Specific (สำหรับ Mobile App)
    if (!empty($token)) {
        // 7.1 คิวปัจจุบันที่ยังไม่เสร็จ
        $stmt = $conn->prepare("SELECT * FROM queue_data WHERE device_token = ? AND status != 'cancelled' ORDER BY id DESC LIMIT 1");
        $stmt->execute([$token]);
        $myQueue = $stmt->fetch(PDO::FETCH_ASSOC);

        if ($myQueue) {
            // คำนวณคิวที่รอ
            if ($myQueue['status'] == 'waiting' || $myQueue['status'] == 'preparing') {
                $stmtCount = $conn->prepare("SELECT COUNT(*) as ahead FROM queue_data WHERE (status = 'waiting' OR status = 'preparing') AND id < ?");
                $stmtCount->execute([$myQueue['id']]);
                $ahead = $stmtCount->fetch(PDO::FETCH_ASSOC)['ahead'];
                
                $myQueue['queues_ahead'] = $ahead;
                $myQueue['est_wait_time'] = $ahead * 5; // สมมติ 5 นาทีต่อคิว
            } else {
                $myQueue['queues_ahead'] = 0;
                $myQueue['est_wait_time'] = 0;
            }
            $response['my_queue'] = $myQueue;
        }

        // 7.2 ประวัติคิวที่เสร็จแล้ว (History)
        $stmtHist = $conn->prepare("SELECT * FROM queue_data WHERE device_token = ? AND status = 'completed' AND google_drive_link IS NOT NULL AND google_drive_link != '' ORDER BY id DESC");
        $stmtHist->execute([$token]);
        $response['history'] = $stmtHist->fetchAll(PDO::FETCH_ASSOC);
    }

    echo json_encode($response);

} catch (Exception $e) {
    echo json_encode(['error' => $e->getMessage()]);
}
?>