<?php
/**
 * Pathum Thani Smart Water Level Monitoring System
 * ตั้ง/เปลี่ยนรหัสผ่านผู้ดูแลระบบ (ใช้กับการบันทึกค่าสอบเทียบใน api/calibration.php)
 *
 * วิธีใช้ (รันบนเครื่องตัวเอง แล้วอัปโหลด includes/admin-secret.php ขึ้นโฮสต์ผ่าน FTP):
 *   php tools/set-admin-password.php            ถามรหัสผ่าน 2 ครั้ง (ไม่แสดงบนจอ)
 *   php tools/set-admin-password.php --stdin    อ่านรหัสผ่านจาก stdin 1 บรรทัด (สำหรับสคริปต์)
 *
 * ไฟล์ที่ได้เก็บเฉพาะค่า hash (bcrypt) ไม่มีรหัสผ่านจริง · เปลี่ยนรหัสผ่านแล้วผู้ที่เข้าสู่ระบบค้างไว้จะหลุดทั้งหมด
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

const MIN_LENGTH = 12;
$target = __DIR__ . '/../includes/admin-secret.php';

function readHidden(string $prompt): string {
    fwrite(STDERR, $prompt);
    $tty = function_exists('posix_isatty') && posix_isatty(STDIN);
    if ($tty) shell_exec('stty -echo');
    $line = fgets(STDIN);
    if ($tty) {
        shell_exec('stty echo');
        fwrite(STDERR, "\n");
    }
    return rtrim((string) $line, "\r\n");
}

if (in_array('--stdin', $argv, true)) {
    $password = rtrim((string) fgets(STDIN), "\r\n");
} else {
    $password = readHidden('รหัสผ่านผู้ดูแลระบบใหม่ (อย่างน้อย ' . MIN_LENGTH . ' ตัวอักษร): ');
    if ($password !== readHidden('พิมพ์รหัสผ่านอีกครั้ง: ')) {
        fwrite(STDERR, "รหัสผ่านสองครั้งไม่ตรงกัน — ยังไม่ได้เปลี่ยนอะไร\n");
        exit(1);
    }
}

if (mb_strlen($password) < MIN_LENGTH) {
    fwrite(STDERR, 'รหัสผ่านสั้นเกินไป ต้องยาวอย่างน้อย ' . MIN_LENGTH . " ตัวอักษร — ยังไม่ได้เปลี่ยนอะไร\n");
    exit(1);
}

$hash = password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]);
$php = "<?php\n// สร้างโดย tools/set-admin-password.php เมื่อ " . date('c') . " — เก็บเฉพาะ hash ของรหัสผ่านผู้ดูแลระบบ\n"
    . 'return ' . var_export(['password_hash' => $hash], true) . ";\n";

if (file_put_contents($target, $php, LOCK_EX) === false) {
    fwrite(STDERR, "เขียนไฟล์ includes/admin-secret.php ไม่ได้\n");
    exit(1);
}

fwrite(STDERR, "ตั้งรหัสผ่านผู้ดูแลระบบแล้ว: includes/admin-secret.php\n"
    . "อัปโหลดไฟล์นี้ขึ้นโฮสต์ (โฟลเดอร์ includes/) เพื่อให้เข้าสู่ระบบบนเว็บจริงได้\n");
