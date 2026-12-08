<?php
/**
 * Pathum Thani Smart Water Level Monitoring System
 * Admin Authentication Helper (PHP session)
 *
 * Used by the endpoints in /api that change data on the server.
 * - The password hash lives in includes/admin-secret.php
 *   (create it with: php tools/set-admin-password.php)
 * - Without that file nobody can log in, so every write endpoint answers 401.
 * - The session cookie is HttpOnly + SameSite=Strict; writes also need the
 *   session's CSRF token in the X-CSRF-Token header and a same-origin request.
 */

require_once __DIR__ . '/../config/config.php';

const ADMIN_SESSION_NAME = 'PTTFLOODADMIN';
const ADMIN_SESSION_IDLE_SEC = 7200;   // ไม่ใช้งานเกิน 2 ชั่วโมง = ต้องเข้าสู่ระบบใหม่
const ADMIN_LOGIN_MAX_FAILS = 5;       // ใส่รหัสผิดได้ 5 ครั้ง ...
const ADMIN_LOGIN_WINDOW_SEC = 900;    // ... ต่อ 15 นาที ต่อ IP

/** Password hash from includes/admin-secret.php, or null when no password has been set. */
function adminPasswordHash(): ?string {
    $file = __DIR__ . '/admin-secret.php';
    if (!is_file($file)) return null;
    // อ่านเป็นข้อความ ไม่ include — รหัสผ่านใหม่มีผลทันทีโดยไม่ต้องรอ opcache
    if (!preg_match("/'password_hash'\s*=>\s*'([^']+)'/", (string) @file_get_contents($file), $m)) return null;
    return password_get_info($m[1])['algo'] === null ? null : $m[1];
}

function adminIsHttps(): bool {
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || strtolower((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https';
}

function adminSessionStart(): void {
    if (session_status() === PHP_SESSION_ACTIVE) return;
    session_name(ADMIN_SESSION_NAME);
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    ini_set('session.use_trans_sid', '0');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => adminIsHttps(),
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
    session_start();
}

function adminLogout(): void {
    if (session_status() !== PHP_SESSION_ACTIVE) {
        if (empty($_COOKIE[ADMIN_SESSION_NAME])) return;
        adminSessionStart();
    }
    $_SESSION = [];
    $p = session_get_cookie_params();
    setcookie(session_name(), '', [
        'expires' => time() - 42000,
        'path' => $p['path'],
        'domain' => $p['domain'],
        'secure' => $p['secure'],
        'httponly' => $p['httponly'],
        'samesite' => $p['samesite'],
    ]);
    session_destroy();
}

/** True when the request carries a live admin session. Never creates a session for anonymous visitors. */
function adminIsAuthenticated(): bool {
    if (empty($_COOKIE[ADMIN_SESSION_NAME])) return false;
    $hash = adminPasswordHash();
    adminSessionStart();
    $s = $_SESSION[ADMIN_SESSION_KEY] ?? null;
    $valid = $hash !== null
        && is_array($s)
        && !empty($s['csrf'])
        && time() - (int) ($s['seen'] ?? 0) <= ADMIN_SESSION_IDLE_SEC
        // เปลี่ยนรหัสผ่านแล้ว session เดิมใช้ไม่ได้
        && hash_equals(hash('sha256', $hash), (string) ($s['pw'] ?? ''));
    if (!$valid) {
        adminLogout();
        return false;
    }
    $_SESSION[ADMIN_SESSION_KEY]['seen'] = time();
    return true;
}

function adminCsrfToken(): string {
    return (string) ($_SESSION[ADMIN_SESSION_KEY]['csrf'] ?? '');
}

/** Check the password and open an admin session. Returns the CSRF token, or null when the password is wrong. */
function adminLogin(string $password): ?string {
    $hash = adminPasswordHash();
    if ($hash === null || !password_verify($password, $hash)) return null;
    adminSessionStart();
    session_regenerate_id(true);
    $csrf = bin2hex(random_bytes(32));
    $_SESSION[ADMIN_SESSION_KEY] = [
        'csrf' => $csrf,
        'pw' => hash('sha256', $hash),
        'since' => time(),
        'seen' => time(),
    ];
    return $csrf;
}

/**
 * Failed-login limiter, per client address (cache/admin_login_throttle.json).
 * 'attempt' records one try and returns 0, or returns the seconds to wait when the limit is reached.
 * 'clear' forgets this client's tries after a successful login.
 */
function adminLoginThrottle(string $op): int {
    $addr = (string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown');
    // IPv6: นับทั้งบล็อก /64 เป็นผู้ใช้เดียว
    if (strpos($addr, ':') !== false && ($bin = @inet_pton($addr)) !== false) $addr = bin2hex(substr($bin, 0, 8));
    $key = hash('sha256', $addr);

    $fh = @fopen(__DIR__ . '/../cache/admin_login_throttle.json', 'c+');
    if (!$fh) return 0;
    flock($fh, LOCK_EX);
    $all = json_decode((string) stream_get_contents($fh), true);
    if (!is_array($all)) $all = [];

    $now = time();
    foreach ($all as $k => $times) {
        $times = array_values(array_filter((array) $times, fn($t) => $now - (int) $t < ADMIN_LOGIN_WINDOW_SEC));
        if ($times) $all[$k] = $times; else unset($all[$k]);
    }

    $wait = 0;
    if ($op === 'clear') {
        unset($all[$key]);
    } else {
        $fails = $all[$key] ?? [];
        if (count($fails) >= ADMIN_LOGIN_MAX_FAILS) {
            $wait = max(1, ADMIN_LOGIN_WINDOW_SEC - ($now - min($fails)));
        } else {
            $all[$key][] = $now;
        }
    }
    if (count($all) > 2000) $all = array_slice($all, -2000, null, true);

    ftruncate($fh, 0);
    rewind($fh);
    fwrite($fh, json_encode($all));
    flock($fh, LOCK_UN);
    fclose($fh);
    return $wait;
}

/** False when a browser says the request comes from another site. Requests without Origin (curl, scripts) pass. */
function adminSameOrigin(): bool {
    $origin = (string) ($_SERVER['HTTP_ORIGIN'] ?? '');
    if ($origin === '') {
        $site = (string) ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '');
        return $site === '' || $site === 'same-origin' || $site === 'none';
    }
    $host = parse_url($origin, PHP_URL_HOST);
    if (!$host) return false;
    $port = parse_url($origin, PHP_URL_PORT);
    return strcasecmp($host . ($port ? ':' . $port : ''), (string) ($_SERVER['HTTP_HOST'] ?? '')) === 0;
}

/** JSON answer for the admin endpoints: never cached and never CORS-enabled. */
function adminJson(array $data, int $status = 200): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

/** Guard for write endpoints: admin session + same origin + CSRF token, otherwise answer 401/403 and stop. */
function adminRequireWrite(): void {
    if (!adminIsAuthenticated()) {
        adminJson(['error' => 'unauthorized', 'message' => 'ต้องเข้าสู่ระบบผู้ดูแลก่อนจึงจะบันทึกข้อมูลได้'], 401);
    }
    if (!adminSameOrigin()) {
        adminJson(['error' => 'forbidden_origin', 'message' => 'ไม่อนุญาตให้บันทึกข้อมูลจากเว็บไซต์อื่น'], 403);
    }
    $token = (string) ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? '');
    if ($token === '' || !hash_equals(adminCsrfToken(), $token)) {
        adminJson(['error' => 'invalid_csrf_token', 'message' => 'เซสชันไม่ถูกต้อง กรุณาโหลดหน้าใหม่แล้วเข้าสู่ระบบอีกครั้ง'], 403);
    }
    session_write_close();
}
