<?php
/**
 * Pathum Thani Smart Water Level Monitoring System
 * History Entrypoint -> Redirects to Unified Single Page Application (index.php#realtimeChartCard)
 */
$station = preg_replace('/[^a-zA-Z0-9_\-]/', '', $_GET['station'] ?? 'pathumthani');
if (!in_array($station, ['pathumthani', 'rangsit', 'pathumbridge1', 'pathumbridge2'])) {
    $station = 'pathumthani';
}

$target = './index.php?station=' . urlencode($station) . '#realtimeChartCard';
header("Location: $target", true, 302);
?>
<!DOCTYPE html>
<html lang="th">
<head>
    <meta charset="UTF-8">
    <meta http-equiv="refresh" content="0;url=<?php echo htmlspecialchars($target); ?>">
    <title>กำลังเปลี่ยนเส้นทางไปกราฟระดับน้ำ...</title>
</head>
<body style="background:#070d19; color:#fff; font-family:sans-serif; text-align:center; padding-top:100px;">
    <h2>กำลังเปิดกราฟและสถิติระดับน้ำ...</h2>
    <p><a href="<?php echo htmlspecialchars($target); ?>" style="color:#5ac8fa;">คลิกที่นี่หากไม่เปลี่ยนเส้นทางโดยอัตโนมัติ</a></p>
    <script>window.location.replace(<?php echo json_encode($target); ?>);</script>
</body>
</html>
