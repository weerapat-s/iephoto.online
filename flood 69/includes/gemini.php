<?php
/**
 * เรียก Gemini จากปลายทางฝั่งเซิร์ฟเวอร์ (นอกเหนือจาก api/ai.php ซึ่งมีตัวเรียกของตัวเอง)
 *
 *   geminiKey()                 API key จาก includes/ai-secret.php (ไม่มี = '')  — ห้ามส่ง key ออกไปกับผลลัพธ์หรือบันทึกลง log
 *   geminiJson($body, $timeout, $models) ส่งคำขอ generateContent ที่ตอบเป็น JSON · ลองรุ่นถัดไปเมื่อรุ่นแรกแน่น/เกินโควตา ($models = ลำดับรุ่นที่จะลอง)
 *                               คืน ['ok' => bool, 'json' => ?array, 'model' => string, 'error' => string]
 *
 * ใช้ไฟล์สถานะรุ่นร่วมกับ api/ai.php (cache/ai/models.json) — รุ่นที่เพิ่งตอบว่าแน่นถูกข้ามทั้งสองที่
 */
const GEMINI_MODELS = ['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite'];

function geminiKey(): string {
    $file = __DIR__ . '/ai-secret.php';
    $secret = is_file($file) ? (array) (include $file) : [];
    return trim((string) ($secret['gemini_api_key'] ?? ''));
}

function geminiJson(array $body, int $timeout = 45, ?array $models = null): array {
    $models = $models ?: GEMINI_MODELS;
    $key = geminiKey();
    if ($key === '') return ['ok' => false, 'json' => null, 'model' => '', 'error' => 'ยังไม่ได้ตั้งค่า API key'];
    $dir = __DIR__ . '/../cache/ai';
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    $healthFile = "$dir/models.json";
    $health = json_decode((string) @file_get_contents($healthFile), true) ?: [];
    $ready = array_values(array_filter($models, fn($m) => ($health[$m] ?? 0) < time()));
    $error = 'ไม่มีรุ่นโมเดลที่ใช้ได้';
    foreach ($ready ?: $models as $model) {
        $ch = curl_init('https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode($model) . ':generateContent');
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true, CURLOPT_POST => true, CURLOPT_TIMEOUT => $timeout, CURLOPT_CONNECTTIMEOUT => 8,
            CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'x-goog-api-key: ' . $key],   // key ไปในหัวคำขอ ไม่อยู่ใน URL
            CURLOPT_POSTFIELDS => json_encode($body, JSON_UNESCAPED_UNICODE),
        ]);
        $raw = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        unset($ch);
        $res = is_string($raw) ? json_decode($raw, true) : null;
        if ($status !== 200 || !is_array($res)) {
            $error = "HTTP $status" . (isset($res['error']['status']) ? ' ' . $res['error']['status'] : '');
            // 404 = รุ่นถูกยกเลิก (พักยาว) · 429 = เกินโควตา · 5xx/หมดเวลา = แน่นชั่วคราว
            $health[$model] = time() + ($status === 404 ? 86400 : ($status === 429 ? 300 : 120));
            @file_put_contents($healthFile, json_encode($health), LOCK_EX);
            if (in_array($status, [400, 401, 403], true)) break;   // คำขอ/สิทธิ์ผิด — รุ่นอื่นก็ไม่ช่วย
            continue;
        }
        $text = '';
        foreach ($res['candidates'][0]['content']['parts'] ?? [] as $part) {
            if (isset($part['text']) && empty($part['thought'])) $text .= $part['text'];
        }
        $json = json_decode(preg_replace('/^```(?:json)?\s*|\s*```$/', '', trim($text)), true);
        if (!is_array($json)) { $error = 'โมเดลตอบไม่เป็น JSON'; continue; }
        return ['ok' => true, 'json' => $json, 'model' => $model, 'error' => ''];
    }
    return ['ok' => false, 'json' => null, 'model' => '', 'error' => $error];
}
