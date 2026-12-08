<?php
// reset_system.php
// ไฟล์นี้ใช้สำหรับล้างฐานข้อมูลแบบ Manual (Emergency Use)
// วิธีใช้งาน: เรียกผ่าน Browser โดยใส่รหัสผ่าน -> reset_system.php?pass=wasurat9119

header('Content-Type: text/html; charset=utf-8');
require_once 'db.php';

// รับรหัสผ่านจาก URL
$pass = isset($_GET['pass']) ? $_GET['pass'] : '';
$confirm_password = 'wasurat9119'; // รหัสผ่านเดียวกับ Admin

// ระบบความปลอดภัย: ป้องกันคนอื่นกดเล่น
if ($pass !== $confirm_password) {
    echo "<div style='font-family: sans-serif; text-align: center; margin-top: 50px;'>";
    echo "<h1 style='color: red;'>⛔ Access Denied</h1>";
    echo "<p>คุณไม่มีสิทธิ์เข้าถึงหน้านี้</p>";
    echo "<p>กรุณาระบุรหัสผ่านใน URL เช่น <code>reset_system.php?pass=รหัสผ่าน</code></p>";
    echo "</div>";
    exit;
}

try {
    // 1. ล้างข้อมูลคิวทั้งหมด 
    // ใช้คำสั่ง TRUNCATE เพื่อลบข้อมูลทั้งหมดและรีเซ็ต ID กลับไปเริ่มที่ 1 ใหม่
    $sql = "TRUNCATE TABLE queue_data";
    $conn->exec($sql);

    // แสดงผลลัพธ์
    ?>
    <!DOCTYPE html>
    <html lang="th">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>System Reset</title>
        <link href="https://fonts.googleapis.com/css2?family=Prompt:wght@300;400&display=swap" rel="stylesheet">
        <style>
            body { font-family: 'Prompt', sans-serif; text-align: center; padding: 50px; background: #f8f9fa; }
            .success-box { background: white; padding: 40px; border-radius: 20px; box-shadow: 0 10px 30px rgba(0,0,0,0.1); display: inline-block; }
            h1 { color: #28a745; margin-bottom: 10px; }
            .icon { font-size: 60px; color: #28a745; margin-bottom: 20px; }
            a { text-decoration: none; color: #007bff; margin: 0 10px; font-weight: bold; }
            a:hover { text-decoration: underline; }
        </style>
    </head>
    <body>
        <div class="success-box">
            <div class="icon">✅</div>
            <h1>ล้างระบบเรียบร้อยแล้ว!</h1>
            <p>ข้อมูลคิวทั้งหมดถูกลบ และตัวนับคิวถูกรีเซ็ตเป็น 1 แล้ว</p>
            <hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;">
            <a href="index.php">ไปหน้าจองคิว (ลูกค้า)</a>
            <a href="admin/index.php">ไปหน้าจัดการ (Admin)</a>
        </div>
    </body>
    </html>
    <?php

} catch (PDOException $e) {
    echo "<h1>Error:</h1> " . $e->getMessage();
}
?>