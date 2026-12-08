<?php
// api/book_queue.php
header('Content-Type: application/json');
require_once '../db.php';

// รับข้อมูล JSON
$data = json_decode(file_get_contents('php://input'), true);

if (!$data) {
    echo json_encode(['success' => false, 'message' => 'Invalid input']);
    exit;
}

$token = isset($data['token']) ? $data['token'] : '';
$name = isset($data['name']) ? $data['name'] : '';
$action = isset($data['action']) ? $data['action'] : 'book';

if (empty($token)) {
    echo json_encode(['success' => false, 'message' => 'Token required']);
    exit;
}

try {
    // 1. ตรวจสอบว่าระบบเปิดอยู่ไหม
    $settings = getSystemSettings($conn);
    if ($settings['is_active'] == 0 && $action == 'book') {
        echo json_encode(['success' => false, 'message' => 'System Closed']);
        exit;
    }

    if ($action == 'cancel') {
        // ยกเลิกคิว
        $stmt = $conn->prepare("UPDATE queue_data SET status = 'cancelled' WHERE device_token = ? AND status NOT IN ('completed', 'cancelled')");
        $stmt->execute([$token]);
        
        // Log การยกเลิก
        $conn->prepare("INSERT INTO system_logs (action_type, details) VALUES (?, ?)")
             ->execute(['cancel_queue', "User Cancelled: Token $token"]);

        echo json_encode(['success' => true]);
        exit;
    }

    // 2. ตรวจสอบว่า user นี้มีคิวค้างอยู่ไหม
    $stmt = $conn->prepare("SELECT id, queue_number FROM queue_data WHERE device_token = ? AND status NOT IN ('completed', 'cancelled')");
    $stmt->execute([$token]);
    $existing = $stmt->fetch();
    
    if ($existing) {
        // ส่งคืนข้อมูลคิวเดิมด้วย เพื่อให้ Frontend แสดงผลได้ถูกต้อง
        echo json_encode(['success' => false, 'message' => 'You already have a queue', 'current_queue' => $existing['queue_number']]);
        exit;
    }

    // 3. รันเลขคิว (Logic: A001, A002...)
    $stmt = $conn->query("SELECT queue_number FROM queue_data ORDER BY id DESC LIMIT 1");
    $lastQueue = $stmt->fetch();
    
    $nextNumber = 1;
    if ($lastQueue) {
        $lastNumStr = preg_replace('/[^0-9]/', '', $lastQueue['queue_number']);
        $nextNumber = intval($lastNumStr) + 1;
    }
    
    $newQueueNumber = 'A' . str_pad($nextNumber, 3, '0', STR_PAD_LEFT);

    // 4. บันทึกลงฐานข้อมูล
    $stmt = $conn->prepare("INSERT INTO queue_data (queue_number, customer_name, device_token, status) VALUES (?, ?, ?, 'waiting')");
    $stmt->execute([$newQueueNumber, $name, $token]);

    // ** เพิ่มประวัติ (History Log) **
    // บันทึก Log อย่างละเอียด
    $logMsg = "New Booking: $newQueueNumber by Name: $name (Token: " . substr($token, 0, 10) . "...)";
    $conn->prepare("INSERT INTO system_logs (action_type, details) VALUES (?, ?)")
         ->execute(['new_booking', $logMsg]);

    echo json_encode(['success' => true, 'queue_number' => $newQueueNumber]);

} catch (PDOException $e) {
    echo json_encode(['success' => false, 'message' => $e->getMessage()]);
}
?>