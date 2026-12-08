<?php
/**
 * Pathum Thani Smart Water Level Monitoring System
 * Camera Switcher Entrypoint -> Redirects to Unified Single Page (index.php#settings)
 */
$target = '../index.php#settings';
header("Location: $target", true, 302);
?>
<!DOCTYPE html>
<html lang="th">
<head>
    <meta charset="UTF-8">
    <meta http-equiv="refresh" content="0;url=<?php echo htmlspecialchars($target); ?>">
    <title>จัดการกล้องวงจรปิด | เทศบาลเมืองปทุมธานี</title>
</head>
<body style="background:#070d19; color:#fff; font-family:sans-serif; text-align:center; padding-top:100px;">
    <h2>กำลังเปิดเมนูกล้องวงจรปิด...</h2>
    <p><a href="<?php echo htmlspecialchars($target); ?>" style="color:#5ac8fa;">คลิกที่นี่หากไม่เปลี่ยนเส้นทางโดยอัตโนมัติ</a></p>
    <script>window.location.replace(<?php echo json_encode($target); ?>);</script>
</body>
</html>
