<?php
// A stand-in for Google's OAuth token endpoint, the Play Developer API
// (subscriptionsv2.get and acknowledge) and Google's public signing certs, used by
// play_billing.sh. Subscription states are JSON files the suite writes into
// FAKE_GOOGLE_DIR as sub_<sha256(token)>.json; creating ack_fail makes
// acknowledgement fail. Every request is appended to requests.log.
header('Content-Type: application/json');
$dir = rtrim((string)getenv('FAKE_GOOGLE_DIR'), '/\\');
$path = (string)parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
file_put_contents("$dir/requests.log", "$method $path\n", FILE_APPEND);

if ($method === 'GET' && $path === '/certs') { readfile("$dir/certs.json"); exit; }
if ($method === 'POST' && $path === '/token') {
    $ok = ($_POST['grant_type'] ?? '') === 'urn:ietf:params:oauth:grant-type:jwt-bearer' && substr_count((string)($_POST['assertion'] ?? ''), '.') === 2;
    http_response_code($ok ? 200 : 400);
    echo $ok ? '{"access_token":"fake-access","expires_in":3600}' : '{}';
    exit;
}
if (($_SERVER['HTTP_AUTHORIZATION'] ?? '') !== 'Bearer fake-access') { http_response_code(401); echo '{}'; exit; }
if ($method === 'GET' && preg_match('#^/androidpublisher/v3/applications/[^/]+/purchases/subscriptionsv2/tokens/([^/]+)$#', $path, $m)) {
    $f = "$dir/sub_" . hash('sha256', rawurldecode($m[1])) . '.json';
    if (!is_file($f)) { http_response_code(404); echo '{}'; exit; }
    readfile($f); exit;
}
if ($method === 'POST' && preg_match('#^/androidpublisher/v3/applications/[^/]+/purchases/subscriptions/[^/]+/tokens/([^/:]+):acknowledge$#', $path, $m)) {
    if (is_file("$dir/ack_fail")) { http_response_code(503); echo '{}'; exit; }
    $f = "$dir/sub_" . hash('sha256', rawurldecode($m[1])) . '.json';
    $sub = json_decode((string)@file_get_contents($f), true) ?: [];
    $sub['acknowledgementState'] = 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED';
    file_put_contents($f, json_encode($sub));
    http_response_code(204); exit;
}
http_response_code(404); echo '{}';
