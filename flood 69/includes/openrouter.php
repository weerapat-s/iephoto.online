<?php
/**
 * OpenRouter (https://openrouter.ai) และตัวเรียก AI รวม — ใช้โดย api/events.php และเป็นทางสำรองของ api/ai.php
 *
 *   openrouterKeys()                       key จาก includes/ai-secret.php ('openrouter_api_keys') — ห้ามส่งออกไปกับผลลัพธ์หรือบันทึกลง log
 *   openrouterJson($system, $user, $o)     ขอคำตอบเป็น JSON จาก OpenRouter · ลองทีละรุ่น/ทีละ key (ข้ามคู่ที่เพิ่งเกินโควตา)
 *   aiJson($o)                             ลอง Gemini ก่อน (ถ้ามี key) ไม่ได้จึงใช้ OpenRouter — คืน ['ok','json','model','provider','error']
 *                                          $o = ['system','user','schema' (รูปแบบของ Gemini),'maxTokens','timeout','geminiModels','prefer' => 'gemini'|'openrouter']
 *
 * รุ่นของ OpenRouter: 'openrouter_models' ใน ai-secret.php ถ้าระบุ ไม่งั้นใช้รายการด้านล่าง และถ้าทุกรุ่นถูกถอดออก
 * จะถามรายการรุ่นจาก OpenRouter (ไม่ต้องใช้ key) แล้วเลือกรุ่นฟรีที่ตอบ JSON ได้ — จำไว้ 1 วัน
 */
require_once __DIR__ . '/gemini.php';

const OPENROUTER_MODELS = ['nvidia/nemotron-3-super-120b-a12b:free', 'dots-studio/dots-3-note-preview:free', 'google/gemma-4-31b-it:free', 'qwen/qwen3.8-27b:free'];

function openrouterSecret(): array {
    static $s = null;
    if ($s === null) { $file = __DIR__ . '/ai-secret.php'; $s = is_file($file) ? (array) (include $file) : []; }
    return $s;
}
function openrouterKeys(): array {
    return array_values(array_filter(array_map('trim', (array) (openrouterSecret()['openrouter_api_keys'] ?? [])), fn($k) => preg_match('/^sk-or-[A-Za-z0-9_-]{20,}$/', $k)));
}
function openrouterModels(array $health): array {
    $custom = array_values(array_filter((array) (openrouterSecret()['openrouter_models'] ?? []), fn($m) => is_string($m) && preg_match('#^[a-z0-9._-]+/[A-Za-z0-9._:-]+$#', $m)));
    if ($custom) return $custom;
    $alive = array_values(array_filter(OPENROUTER_MODELS, fn($m) => ($health['gone'][$m] ?? 0) < time()));
    if ($alive) return $alive;
    // ทุกรุ่นในรายการถูกถอดออกแล้ว — หาเองจากรายการรุ่นปัจจุบัน
    $file = __DIR__ . '/../cache/ai/openrouter_models.json';
    $found = json_decode((string) @file_get_contents($file), true);
    if (!is_array($found) || ($found['at'] ?? 0) < time() - 86400) {
        $ch = curl_init('https://openrouter.ai/api/v1/models');
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15, CURLOPT_CONNECTTIMEOUT => 6]);
        $list = json_decode((string) curl_exec($ch), true)['data'] ?? [];
        unset($ch);
        $free = array_values(array_filter($list, fn($m) => str_ends_with((string) ($m['id'] ?? ''), ':free') && in_array('response_format', (array) ($m['supported_parameters'] ?? []), true) && ($m['context_length'] ?? 0) >= 32000));
        usort($free, fn($a, $b) => ($b['context_length'] ?? 0) <=> ($a['context_length'] ?? 0));
        $found = ['at' => time(), 'models' => array_slice(array_column($free, 'id'), 0, 4)];
        @file_put_contents($file, json_encode($found), LOCK_EX);
    }
    return (array) ($found['models'] ?? []);
}

/** บรรยายโครงสร้าง JSON (รูปแบบ schema ของ Gemini) เป็นข้อความ ให้รุ่นที่ไม่รับ schema ทำตามได้ */
function aiSchemaHint(array $s, int $depth = 0): string {
    $type = strtoupper((string) ($s['type'] ?? 'STRING'));
    if ($type === 'ARRAY') return 'array ของ ' . aiSchemaHint($s['items'] ?? [], $depth + 1);
    if ($type === 'OBJECT') {
        $parts = [];
        foreach ($s['properties'] ?? [] as $key => $prop) $parts[] = '"' . $key . '": ' . aiSchemaHint($prop, $depth + 1) . (in_array($key, $s['required'] ?? [], true) ? '' : ' (ไม่มีก็ได้)');
        return 'object { ' . implode(', ', $parts) . ' }';
    }
    if (!empty($s['enum'])) return 'หนึ่งใน ' . implode('|', $s['enum']);
    return ['STRING' => 'string', 'INTEGER' => 'integer', 'NUMBER' => 'number', 'BOOLEAN' => 'true/false'][$type] ?? 'string';
}

function openrouterJson(string $system, string $user, array $o = []): array {
    $keys = openrouterKeys();
    if (!$keys) return ['ok' => false, 'json' => null, 'model' => '', 'error' => 'ยังไม่ได้ตั้งค่า key ของ OpenRouter'];
    $dir = __DIR__ . '/../cache/ai';
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    $healthFile = "$dir/openrouter.json";
    $health = json_decode((string) @file_get_contents($healthFile), true) ?: [];
    $error = 'ไม่มีรุ่นของ OpenRouter ที่ใช้ได้';
    $tries = 0;
    foreach (openrouterModels($health) as $model) {
        foreach ($keys as $ki => $key) {
            if (($health['busy']["$ki|$model"] ?? 0) > time() || ($health['busy']["*|$model"] ?? 0) > time() || $tries >= 5) continue;   // ที่เพิ่งเกินโควตาข้ามไปก่อน · ไม่ลองเกิน 5 ครั้งต่อคำขอ
            $tries++;
            $ch = curl_init('https://openrouter.ai/api/v1/chat/completions');
            curl_setopt_array($ch, [
                CURLOPT_RETURNTRANSFER => true, CURLOPT_POST => true, CURLOPT_TIMEOUT => (int) ($o['timeout'] ?? 45), CURLOPT_CONNECTTIMEOUT => 8,
                CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Authorization: Bearer ' . $key, 'X-Title: Disaster Watch'],
                CURLOPT_POSTFIELDS => json_encode(['model' => $model, 'temperature' => $o['temperature'] ?? 0.2, 'max_tokens' => (int) ($o['maxTokens'] ?? 4000),
                    'messages' => [['role' => 'system', 'content' => $system . ' ตอบเป็น JSON ล้วนเท่านั้น ไม่มีข้อความอื่นหรือเครื่องหมาย ``` ครอบ'], ['role' => 'user', 'content' => $user]]], JSON_UNESCAPED_UNICODE),
            ]);
            $raw = curl_exec($ch);
            $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
            unset($ch);
            $res = is_string($raw) ? json_decode($raw, true) : null;
            $text = trim((string) ($res['choices'][0]['message']['content'] ?? ''));
            if ($status !== 200 || $text === '') {
                $code = (int) ($res['error']['code'] ?? $status);
                $error = 'OpenRouter HTTP ' . ($code ?: $status);
                if ($code === 404 || $code === 400) { $health['gone'][$model] = time() + 86400; break; }          // รุ่นถูกถอด/ไม่รับคำขอนี้ — ข้ามรุ่น
                // 429 ของรุ่นฟรีส่วนใหญ่คือผู้ให้บริการต้นทางแน่น (ไม่ขึ้นกับ key) — พักทั้งรุ่น 3 นาทีแล้วไปรุ่นถัดไป
                if ($code === 429) { $health['busy']["*|$model"] = time() + 180; continue 2; }
                $health['busy']["$ki|$model"] = time() + ($code === 401 || $code === 402 ? 3600 : 120);
                continue;
            }
            // รุ่นฟรีบางรุ่นใส่คำนำหรือ ``` ครอบ — ตัดให้เหลือส่วนที่เป็น JSON
            $text = preg_replace('/^```(?:json)?\s*|\s*```$/', '', $text);
            $json = json_decode($text, true);
            if (!is_array($json) && preg_match('/(\{.*\}|\[.*\])/su', $text, $m)) $json = json_decode($m[1], true);
            if (!is_array($json)) { $error = 'OpenRouter ตอบไม่เป็น JSON'; continue 2; }
            @file_put_contents($healthFile, json_encode($health), LOCK_EX);
            return ['ok' => true, 'json' => $json, 'model' => $model, 'error' => ''];
        }
    }
    @file_put_contents($healthFile, json_encode($health), LOCK_EX);
    return ['ok' => false, 'json' => null, 'model' => '', 'error' => $error];
}

function aiReady(): bool {
    return geminiKey() !== '' || (bool) openrouterKeys();
}

function aiJson(array $o): array {
    $schema = $o['schema'] ?? null;
    $order = ($o['prefer'] ?? 'gemini') === 'openrouter' ? ['openrouter', 'gemini'] : ['gemini', 'openrouter'];
    $error = 'ยังไม่ได้ตั้งค่า AI';
    foreach ($order as $provider) {
        if ($provider === 'gemini') {
            if (geminiKey() === '') continue;
            $res = geminiJson(['systemInstruction' => ['parts' => [['text' => $o['system']]]], 'contents' => [['role' => 'user', 'parts' => [['text' => $o['user']]]]],
                'generationConfig' => ['temperature' => $o['temperature'] ?? 0.2, 'maxOutputTokens' => (int) ($o['maxTokens'] ?? 4000), 'responseMimeType' => 'application/json'] + ($schema ? ['responseSchema' => $schema] : [])],
                (int) ($o['timeout'] ?? 45), $o['geminiModels'] ?? null);
        } else {
            if (!openrouterKeys()) continue;
            $res = openrouterJson($o['system'] . ($schema ? ' โครงสร้างของคำตอบ: ' . aiSchemaHint($schema) : ''), $o['user'], $o);
        }
        if ($res['ok']) return $res + ['provider' => $provider];
        $error = $res['error'];
    }
    return ['ok' => false, 'json' => null, 'model' => '', 'provider' => '', 'error' => $error];
}
