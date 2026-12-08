<?php
/**
 * Pathum Thani Smart Water Level Monitoring System
 * Calibration Entrypoint -> Redirects to Unified Single Page Calibration Modal (index.php#settings)
 */
$target = '../index.php#settings';
header("Location: $target", true, 302);
?>
<!DOCTYPE html>
<html lang="th">
<head>
    <meta charset="UTF-8">
    <meta http-equiv="refresh" content="0;url=<?php echo htmlspecialchars($target); ?>">
    <title>ระบบสอบเทียบระดับน้ำ | เทศบาลเมืองปทุมธานี</title>
</head>
<body style="background:#070d19; color:#fff; font-family:sans-serif; text-align:center; padding-top:100px;">
    <h2>กำลังเปิดหน้าสอบเทียบระดับน้ำ (หน้าเดียว)...</h2>
    <p><a href="<?php echo htmlspecialchars($target); ?>" style="color:#38ef7d;">คลิกที่นี่หากไม่เปลี่ยนเส้นทางโดยอัตโนมัติ</a></p>
    <script>window.location.replace(<?php echo json_encode($target); ?>);</script>
</body>
</html>
