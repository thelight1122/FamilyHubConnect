<?php
// A stand-in for Ollama's /api/chat used by the MariaDB API tests. It checks
// the bearer token, answers with a <think> block (the API must strip it) and
// echoes the start of the prompt. Creating the file named by FAKE_AI_DOWN
// makes it answer with nothing, as an unreachable or broken model would.
header('Content-Type: application/json');
$down = getenv('FAKE_AI_DOWN');
if ($down && is_file($down)) { http_response_code(500); echo '{}'; exit; }
if (($_SERVER['HTTP_AUTHORIZATION'] ?? '') !== 'Bearer test-token') { http_response_code(401); echo '{}'; exit; }
$raw = file_get_contents('php://input');
$req = json_decode($raw, true) ?: [];
if ($last = getenv('FAKE_AI_LAST')) file_put_contents($last, $raw);
$user = '';
foreach ($req['messages'] ?? [] as $msg) if (($msg['role'] ?? '') === 'user') $user = (string)$msg['content'];
echo json_encode(['model' => $req['model'] ?? '', 'message' => ['role' => 'assistant',
    'content' => '<think>planning</think>FAKE(' . ($req['model'] ?? '') . '): ' . substr($user, 0, 40)]]);
