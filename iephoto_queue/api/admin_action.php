<?php
// api/admin_action.php
session_start();
header('Content-Type: application/json');
require_once '../db.php';

$data = json_decode(file_get_contents('php://input'), true);
$action = isset($data['action']) ? $data['action'] : '';

// --- Login Check ---
if ($action == 'login') {
    if ($data['username'] === 'iephotoo_root' && $data['password'] === 'wasurat9119') {
        $_SESSION['admin_logged_in'] = true;
        echo json_encode(['success' => true]);
    } else {
        echo json_encode(['success' => false, 'message' => 'Login Failed']);
    }
    exit;
}

if (!isset($_SESSION['admin_logged_in'])) {
    echo json_encode(['success' => false, 'message' => 'Unauthorized']);
    exit;
}

try {
    // 1. Get All Queues
    if ($action == 'get_dashboard_data') {
        $stmt = $conn->query("SELECT * FROM queue_data WHERE status != 'cancelled' ORDER BY id ASC");
        $queues = $stmt->fetchAll();
        $settings = getSystemSettings($conn);
        echo json_encode(['success' => true, 'queues' => $queues, 'settings' => $settings]);
        exit;
    }

    // 2. Update Status
    if ($action == 'update_status') {
        $id = $data['id'];
        $status = $data['status'];
        
        $sql = "UPDATE queue_data SET status = ?";
        if ($status == 'processing') $sql .= ", service_start_time = NOW()";
        if ($status == 'completed') $sql .= ", service_end_time = NOW()";
        
        $sql .= " WHERE id = ?";
        $stmt = $conn->prepare($sql);
        $stmt->execute([$status, $id]);
        
        // Log
        $conn->prepare("INSERT INTO system_logs (action_type, details) VALUES (?, ?)")
             ->execute(['update_status', "Queue ID $id changed to $status"]);
        
        echo json_encode(['success' => true]);
        exit;
    }

    // 3. Auto Call Prepare (เรียกคิวถัดไปมาเตรียมตัว)
    if ($action == 'call_next_prepare') {
        // หาคิว Waiting ที่เก่าที่สุด (ID น้อยสุด)
        $stmt = $conn->query("SELECT id, queue_number FROM queue_data WHERE status = 'waiting' ORDER BY id ASC LIMIT 1");
        $nextQ = $stmt->fetch();

        if ($nextQ) {
            $conn->prepare("UPDATE queue_data SET status = 'preparing' WHERE id = ?")->execute([$nextQ['id']]);
            echo json_encode(['success' => true, 'message' => "Called {$nextQ['queue_number']} to Prepare"]);
        } else {
            echo json_encode(['success' => false, 'message' => 'No waiting queues']);
        }
        exit;
    }

    // 4. Update Link
    if ($action == 'update_drive_link') {
        $stmt = $conn->prepare("UPDATE queue_data SET google_drive_link = ? WHERE id = ?");
        $stmt->execute([$data['link'], $data['id']]);
        echo json_encode(['success' => true]);
        exit;
    }

    // 5. Save Settings
    if ($action == 'save_settings') {
        $stmt = $conn->prepare("UPDATE system_settings SET event_name = ?, theme_color = ?, is_active = ? WHERE id = 1");
        $stmt->execute([$data['event_name'], $data['theme_color'], $data['is_active']]);
        echo json_encode(['success' => true]);
        exit;
    }

    // 6. Logout / Reset
    if ($action == 'logout') { session_destroy(); echo json_encode(['success' => true]); exit; }
    if ($action == 'reset_system') { 
        $conn->exec("TRUNCATE TABLE queue_data"); 
        $conn->exec("TRUNCATE TABLE system_logs");
        echo json_encode(['success' => true]); 
        exit; 
    }

} catch (PDOException $e) {
    echo json_encode(['success' => false, 'message' => $e->getMessage()]);
}
?>