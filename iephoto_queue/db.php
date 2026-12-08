<?php
// db.php
header("Access-Control-Allow-Origin: *");
date_default_timezone_set("Asia/Bangkok");

$host = "localhost";
$dbname = "iephotoo_root";
$username = "iephotoo_root";
$password = "wasurat9119";

try {
    $conn = new PDO("mysql:host=$host;dbname=$dbname;charset=utf8mb4", $username, $password);
    // ตั้งค่า Error Mode ให้แสดง Exception เมื่อมีปัญหา
    $conn->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    // ตั้งค่าการดึงข้อมูลเป็นแบบ Associative Array
    $conn->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
} catch(PDOException $e) {
    die("Connection failed: " . $e->getMessage());
}

// ฟังก์ชันดึงค่า Config ระบบ (เรียกใช้ได้ทุกหน้า)
function getSystemSettings($conn) {
    $stmt = $conn->prepare("SELECT * FROM system_settings WHERE id = 1");
    $stmt->execute();
    return $stmt->fetch();
}
?>