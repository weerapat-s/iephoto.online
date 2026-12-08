<?php
/**
 * Pathum Thani Smart Water Level Monitoring System
 * Admin Login API Endpoint (same-origin only — no CORS headers)
 *
 * Routes:
 * - GET  /api/admin-auth.php                              -> { authenticated, configured, csrfToken? }
 * - POST /api/admin-auth.php {"action":"login","password"} -> { authenticated: true, csrfToken }
 * - POST /api/admin-auth.php {"action":"logout"}           -> { authenticated: false }
 */

require_once __DIR__ . '/../includes/admin-auth.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

$configured = adminPasswordHash() !== null;

if ($method !== 'POST') {
    $authenticated = adminIsAuthenticated();
    $status = ['authenticated' => $authenticated, 'configured' => $configured];
    if ($authenticated) $status['csrfToken'] = adminCsrfToken();
    adminJson($status);
}

if (!adminSameOrigin()) {
    adminJson(['error' => 'forbidden_origin', 'message' => 'ไม่อนุญาตให้เข้าสู่ระบบจากเว็บไซต์อื่น'], 403);
}

$payload = json_decode((string) file_get_contents('php://input'), true);
$action = is_array($payload) ? ($payload['action'] ?? '') : '';

if ($action === 'logout') {
    adminLogout();
    adminJson(['authenticated' => false, 'configured' => $configured]);
}

if ($action !== 'login') {
    adminJson(['error' => 'invalid_action', 'message' => 'คำสั่งไม่ถูกต้อง'], 400);
}

if (!$configured) {
    adminJson([
        'error' => 'not_configured',
        'message' => 'ยังไม่ได้ตั้งรหัสผ่านผู้ดูแลระบบบนเซิร์ฟเวอร์ (ดูวิธีตั้งใน README หัวข้อ "รหัสผ่านผู้ดูแลระบบ")'
    ], 503);
}

$password = $payload['password'] ?? '';
if (!is_string($password) || $password === '' || strlen($password) > 1024) {
    adminJson(['error' => 'invalid_password', 'message' => 'กรุณากรอกรหัสผ่าน'], 400);
}

$wait = adminLoginThrottle('attempt');
if ($wait > 0) {
    header('Retry-After: ' . $wait);
    adminJson([
        'error' => 'too_many_attempts',
        'message' => 'ใส่รหัสผ่านผิดหลายครั้งเกินไป กรุณารออีก ' . (int) ceil($wait / 60) . ' นาทีแล้วลองใหม่'
    ], 429);
}

$csrf = adminLogin($password);
if ($csrf === null) {
    adminJson(['error' => 'wrong_password', 'message' => 'รหัสผ่านไม่ถูกต้อง'], 401);
}

adminLoginThrottle('clear');
adminJson(['authenticated' => true, 'configured' => true, 'csrfToken' => $csrf]);
