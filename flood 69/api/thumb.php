<?php
/**
 * ภาพย่อของรูปที่ประชาชนแนบมากับเรื่องร้องเรียน Traffy Fondue
 *
 *   ?u=<URL ของรูป>&w=96|320|640
 *
 * รูปต้นฉบับจากโทรศัพท์ใหญ่ได้ถึงหลาย MB (ถอดรหัสแล้วกินหน่วยความจำหลายสิบ MB ต่อรูป) — แสดงเป็นหมุดหรือตารางรูปบนโทรศัพท์โดยตรงไม่ได้
 * ไฟล์นี้ดึงรูปต้นฉบับครั้งเดียว ย่อด้วย GD แล้วเก็บไว้ใน cache/thumbs 3 วัน
 *
 * รับเฉพาะ URL ของที่เก็บรูปสาธารณะของ Traffy Fondue (storage.googleapis.com/traffy_public_bucket/attachment/…) เท่านั้น
 * จึงใช้เป็นตัวดึงหน้าเว็บอื่นแทนผู้เรียกไม่ได้
 */
@ini_set('display_errors', '0');

const THUMB_PREFIX = 'https://storage.googleapis.com/traffy_public_bucket/attachment/';
const THUMB_MAX_BYTES = 12 * 1024 * 1024;

function thumbFail(int $code): void {
    http_response_code($code);
    header('Content-Type: text/plain; charset=utf-8');
    header('Cache-Control: public, max-age=300');
    exit;
}

$url = (string) ($_GET['u'] ?? '');
$w = (int) ($_GET['w'] ?? 320);
if (!in_array($w, [96, 320, 640], true)) $w = 320;
// ชื่อไฟล์ของ Traffy เป็นตัวอักษร ตัวเลข ขีด จุด เท่านั้น — ไม่รับ query string หรือ path แปลก ๆ
if (!str_starts_with($url, THUMB_PREFIX) || !preg_match('~^[A-Za-z0-9_\-./]+\.(jpe?g|png|webp)$~i', substr($url, strlen(THUMB_PREFIX))) || str_contains($url, '..')) thumbFail(400);
if (!function_exists('imagecreatefromstring')) { header('Location: ' . $url, true, 302); exit; }

$dir = __DIR__ . '/../cache/thumbs';
if (!is_dir($dir)) @mkdir($dir, 0755, true);
$file = $dir . '/' . md5($url) . "_$w.jpg";

function thumbSend(string $file): void {
    header('Content-Type: image/jpeg');
    header('Cache-Control: public, max-age=259200, immutable');
    header('Content-Length: ' . filesize($file));
    readfile($file);
    exit;
}
if (is_file($file) && filesize($file) > 0) thumbSend($file);
if (is_file($file . '.fail') && time() - filemtime($file . '.fail') < 3600) thumbFail(404);

$body = '';
$ch = curl_init($url);
curl_setopt_array($ch, [
    CURLOPT_TIMEOUT => 20, CURLOPT_CONNECTTIMEOUT => 6, CURLOPT_FOLLOWLOCATION => false, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
    CURLOPT_USERAGENT => 'WaterWatch69/1.0 (thumbnail cache)',
    CURLOPT_WRITEFUNCTION => function ($ch, string $chunk) use (&$body) {
        $body .= $chunk;
        return strlen($body) > THUMB_MAX_BYTES ? 0 : strlen($chunk);
    },
]);
curl_exec($ch);
$ok = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE) === 200 && $body !== '' && strlen($body) <= THUMB_MAX_BYTES;
unset($ch);

$info = $ok ? @getimagesizefromstring($body) : false;
// รูปที่ใหญ่เกิน 40 ล้านจุดภาพจะใช้หน่วยความจำของเซิร์ฟเวอร์มากเกินไป — ไม่ย่อ
if (!$info || $info[0] < 1 || $info[1] < 1 || $info[0] * $info[1] > 40000000) { @touch($file . '.fail'); thumbFail(404); }
@ini_set('memory_limit', '256M');
// รูปจากโทรศัพท์มักบันทึกแนวนอนแล้วระบุการหมุนไว้ใน EXIF — อ่านค่าไว้ แล้วหมุนให้ตรงก่อนย่อ
$orient = 1;
if ($info[2] === IMAGETYPE_JPEG && function_exists('exif_read_data')) {
    $mem = fopen('php://memory', 'r+');
    fwrite($mem, $body); rewind($mem);
    $exif = @exif_read_data($mem);
    fclose($mem);
    $orient = (int) ($exif['Orientation'] ?? 1);
}
$src = @imagecreatefromstring($body);
unset($body);
if (!$src) { @touch($file . '.fail'); thumbFail(404); }
$turn = [3 => 180, 6 => -90, 8 => 90][$orient] ?? 0;
if ($turn && ($rotated = @imagerotate($src, $turn, 0))) $src = $rotated;

$sw = imagesx($src); $sh = imagesy($src);
$tw = min($w, $sw); $th = max(1, (int) round($sh * $tw / $sw));
$dst = imagecreatetruecolor($tw, $th);
imagefill($dst, 0, 0, imagecolorallocate($dst, 255, 255, 255));
imagecopyresampled($dst, $src, 0, 0, 0, 0, $tw, $th, $sw, $sh);
imagejpeg($dst, $file . '.tmp', $w <= 96 ? 70 : 78);
@rename($file . '.tmp', $file);

// ลบภาพย่อที่เก่ากว่า 3 วันเป็นครั้งคราว
if (random_int(1, 60) === 1) {
    foreach (glob($dir . '/*') ?: [] as $old) if (time() - filemtime($old) > 259200) @unlink($old);
}
if (!is_file($file)) thumbFail(500);
thumbSend($file);
