<?php
/**
 * Pathum Thani Smart Water Level Monitoring System
 * Station Directory Router -> Redirects to Unified Single Page (index.php)
 */
$uri = $_SERVER['REQUEST_URI'] ?? '';
$station = 'pathumthani';
if (preg_match('#/s/([a-zA-Z0-9_\-]+)#', $uri, $matches)) {
    $station = $matches[1];
} elseif (!empty($_GET['station'])) {
    $station = $_GET['station'];
}
if (!in_array($station, ['pathumthani', 'rangsit', 'pathumbridge1', 'pathumbridge2'])) {
    $station = 'pathumthani';
}

$target = '../index.php?station=' . urlencode($station);
header("Location: $target", true, 302);
?>
<!DOCTYPE html>
<html lang="th">
<head>
    <meta charset="UTF-8">
    <meta http-equiv="refresh" content="0;url=<?php echo htmlspecialchars($target); ?>">
    <title>กำลังเปลี่ยนเส้นทางไปหน้าตรวจวัด...</title>
</head>
<body style="background:#070d19; color:#fff; font-family:sans-serif; text-align:center; padding-top:100px;">
    <h2>กำลังเปิดสถานี <?php echo htmlspecialchars($station); ?>...</h2>
    <p><a href="<?php echo htmlspecialchars($target); ?>" style="color:#38ef7d;">คลิกที่นี่หากไม่เปลี่ยนเส้นทางโดยอัตโนมัติ</a></p>
    <script>window.location.replace(<?php echo json_encode($target); ?>);</script>
</body>
</html>
