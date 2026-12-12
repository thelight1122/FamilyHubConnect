<?php
declare(strict_types=1);

/**
 * Family Hub Connect — PHP Front Controller for Namecheap cPanel.
 *
 * Guarantees JSON responses for /api and /api/* (never SPA HTML fallback).
 * Loads runtime configuration from outside public_html (e.g. /home/<user>/config/fhc-staging.php).
 */

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');
header('X-Content-Type-Options: nosniff');
require_once __DIR__.'/stripe.php';

function fhc_json(int $status, array $payload): never
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES);
    exit;
}

function fhc_load_config(): ?array
{
    $candidates = [];
    if (!empty($_SERVER['FHC_CONFIG_PATH']) && is_string($_SERVER['FHC_CONFIG_PATH'])) {
        $candidates[] = $_SERVER['FHC_CONFIG_PATH'];
    }
    $candidates[] = dirname(__DIR__, 3) . '/config/fhc-staging.php';
    $candidates[] = dirname(__DIR__, 4) . '/config/fhc-staging.php';
    $candidates[] = dirname(__DIR__, 2) . '/config/fhc-staging.php';

    foreach ($candidates as $path) {
        if (is_file($path) && is_readable($path)) {
            $cfg = require $path;
            if (is_array($cfg)) {
                return $cfg;
            }
        }
    }
    return null;
}

function fhc_db(array $cfg): PDO
{
    if (!isset($cfg['db']['dsn'], $cfg['db']['user'], $cfg['db']['pass'])) {
        fhc_json(503, ['ok' => false, 'error' => 'db_not_configured']);
    }
    try {
        return new PDO(
            (string)$cfg['db']['dsn'],
            (string)$cfg['db']['user'],
            (string)$cfg['db']['pass'],
            [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_TIMEOUT => 3,
            ]
        );
    } catch (Throwable) {
        fhc_json(503, ['ok' => false, 'error' => 'db_unavailable']);
    }
}

// --- Outgoing email. Transport from config 'mail.transport':
//   'smtp' (the 'smtp' section: host, port, encryption smtps|starttls, user, pass, from),
//   'log'  (append to 'mail.log_path'; for tests), or 'mail' (PHP mail()).
// With no transport set, 'smtp' is used when an SMTP host is filled in.
function fhc_mail_transport(?array $cfg): string
{
    $t = (string)($cfg['mail']['transport'] ?? '');
    if ($t !== '') return $t;
    $host = (string)($cfg['smtp']['host'] ?? '');
    return $host !== '' && !str_starts_with($host, '[') ? 'smtp' : 'none';
}

function fhc_smtp_send(array $smtp, string $to, string $message): bool
{
    $host = (string)($smtp['host'] ?? '');
    $port = (int)($smtp['port'] ?? 465);
    $tls = (string)($smtp['encryption'] ?? 'smtps'); // smtps (implicit TLS), starttls, or none (local testing only)
    $fp = @stream_socket_client(($tls === 'smtps' ? 'ssl://' : 'tcp://') . $host . ':' . $port, $errno, $errstr, 15);
    if ($fp === false) { error_log("fhc mail: connect failed ($errno)"); return false; }
    stream_set_timeout($fp, 15);
    $read = static function () use ($fp): string {
        $out = '';
        while (($line = fgets($fp, 1024)) !== false) { $out .= $line; if (strlen($line) < 4 || $line[3] === ' ') break; }
        return $out;
    };
    $cmd = static function (string $c, array $ok) use ($fp, $read): bool {
        if ($c !== '') fwrite($fp, $c . "\r\n");
        $reply = $read();
        if (!in_array(substr($reply, 0, 3), $ok, true)) { error_log('fhc mail: unexpected reply ' . substr($reply, 0, 3)); return false; }
        return true;
    };
    $from = (string)($smtp['from'] ?? $smtp['user'] ?? '');
    $ehlo = 'EHLO ' . (gethostname() ?: 'localhost');
    $ok = $cmd('', ['220']) && $cmd($ehlo, ['250']);
    if ($ok && $tls === 'starttls') {
        $ok = $cmd('STARTTLS', ['220']) && stream_socket_enable_crypto($fp, true, STREAM_CRYPTO_METHOD_TLS_CLIENT) && $cmd($ehlo, ['250']);
    }
    $ok = $ok && $cmd('AUTH LOGIN', ['334']) && $cmd(base64_encode((string)($smtp['user'] ?? '')), ['334'])
        && $cmd(base64_encode((string)($smtp['pass'] ?? '')), ['235'])
        && $cmd('MAIL FROM:<' . $from . '>', ['250']) && $cmd('RCPT TO:<' . $to . '>', ['250', '251'])
        && $cmd('DATA', ['354']);
    if ($ok) {
        // Dot-stuff lines that start with a period, then end with <CRLF>.<CRLF>.
        $data = preg_replace('/^\./m', '..', $message);
        $ok = $cmd($data . "\r\n.", ['250']);
    }
    fwrite($fp, "QUIT\r\n");
    fclose($fp);
    return $ok;
}

function fhc_send_mail(array $cfg, string $to, string $subject, string $text): bool
{
    $from = (string)($cfg['smtp']['from'] ?? $cfg['mail']['from'] ?? '');
    $headers = [
        'From: Family Hub Connect <' . $from . '>',
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=UTF-8',
        'Content-Transfer-Encoding: 8bit',
    ];
    $subjectHeader = '=?UTF-8?B?' . base64_encode($subject) . '?=';
    $body = str_replace(["\r\n", "\n"], ["\n", "\r\n"], $text);
    switch (fhc_mail_transport($cfg)) {
        case 'smtp':
            $message = implode("\r\n", array_merge($headers, [
                'To: <' . $to . '>', 'Subject: ' . $subjectHeader, 'Date: ' . gmdate('D, d M Y H:i:s') . ' +0000',
                'Message-ID: <' . bin2hex(random_bytes(12)) . '@' . (substr(strrchr($from, '@') ?: '@localhost', 1)) . '>',
            ])) . "\r\n\r\n" . $body;
            return fhc_smtp_send((array)$cfg['smtp'], $to, $message);
        case 'log':
            return file_put_contents((string)$cfg['mail']['log_path'], json_encode(['to' => $to, 'subject' => $subject, 'text' => $text], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "\n", FILE_APPEND) !== false;
        case 'mail':
            return mail($to, $subjectHeader, $body, implode("\r\n", $headers));
        default:
            return false;
    }
}

function fhc_media_status(?array $cfg): array
{
    $root = (string)($cfg['storage']['private_media_root'] ?? '');
    return [
        'root_configured' => $root !== '',
        'root_exists' => $root !== '' && @is_dir($root),
        'root_writable' => $root !== '' && @is_dir($root) && @is_writable($root),
        'fileinfo_loaded' => class_exists('finfo'),
        'open_basedir_set' => (string)ini_get('open_basedir') !== '',
        'upload_max_filesize' => (string)ini_get('upload_max_filesize'),
        'post_max_size' => (string)ini_get('post_max_size'),
    ];
}

// JSON body, or the form fields of a multipart upload (a photo with its text).
function fhc_read_body(): array
{
    $type = (string)($_SERVER['CONTENT_TYPE'] ?? '');
    return str_starts_with($type, 'multipart/form-data') ? $_POST : fhc_read_json_body();
}

function fhc_read_json_body(): array
{
    $raw = file_get_contents('php://input');
    if (!is_string($raw) || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function fhc_cookie_name(array $cfg): string
{
    return (string)($cfg['session']['cookie_name'] ?? '__Host-app_session');
}

function fhc_set_session_cookie(array $cfg, string $rawToken, int $lifetimeSec): void
{
    $cookieName = fhc_cookie_name($cfg);
    // __Host- prefix contract: Secure=true, Path='/', NO Domain attribute
    setcookie($cookieName, $rawToken, [
        'expires' => $lifetimeSec > 0 ? time() + $lifetimeSec : time() - 3600,
        'path' => '/',
        'secure' => true,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
}

// Usernames (children's sign-in when they have no email): lower case, 3 to 30
// of a-z 0-9 . _ -, starting and ending with a letter or digit. Never contains '@',
// which is how sign-in tells a username from an email.
function fhc_normalize_username(string $raw): string
{
    return strtolower(trim($raw));
}

function fhc_valid_username(string $username): bool
{
    return (bool)preg_match('/^[a-z0-9][a-z0-9._-]{1,28}[a-z0-9]$/', $username);
}

// Is this email or username free? Both live in fhc_users.
function fhc_login_taken(PDO $pdo, ?string $email, ?string $username, ?string $exceptUserId = null): ?string
{
    if ($email !== null) {
        $s = $pdo->prepare('SELECT id FROM fhc_users WHERE email = ? AND id <> ? LIMIT 1');
        $s->execute([$email, $exceptUserId ?? '']);
        if ($s->fetch()) return 'An account with this email already exists.';
    }
    if ($username !== null) {
        $s = $pdo->prepare('SELECT id FROM fhc_users WHERE username = ? AND id <> ? LIMIT 1');
        $s->execute([$username, $exceptUserId ?? '']);
        if ($s->fetch()) return 'That username is taken. Try another.';
    }
    return null;
}

// Validates the sign-in details an adult gives a child 13+: a username (required),
// an optional email and a password. Ends the request with a 400/409 when invalid.
function fhc_child_login_details(PDO $pdo, array $body, ?string $exceptUserId = null): array
{
    $username = fhc_normalize_username((string)($body['username'] ?? ''));
    $email = strtolower(trim((string)($body['email'] ?? '')));
    $password = (string)($body['password'] ?? '');
    if (!fhc_valid_username($username)) {
        fhc_json(400, ['ok' => false, 'message' => 'Choose a username of 3 to 30 letters, numbers, dots, dashes or underscores (no spaces).']);
    }
    if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        fhc_json(400, ['ok' => false, 'message' => 'That email address is not valid. Leave it empty if they have none.']);
    }
    if (strlen($password) < 8) {
        fhc_json(400, ['ok' => false, 'message' => 'The password must be at least 8 characters.']);
    }
    $taken = fhc_login_taken($pdo, $email !== '' ? $email : null, $username, $exceptUserId);
    if ($taken !== null) fhc_json(409, ['ok' => false, 'message' => $taken]);
    return ['username' => $username, 'email' => $email !== '' ? $email : null, 'password_hash' => password_hash($password, PASSWORD_DEFAULT)];
}

function fhc_user_payload(array $row): array
{
    return [
        'id' => $row['id'],
        'email' => $row['email'],
        'username' => $row['username'] ?? null,
        'display_name' => $row['display_name'] !== '' ? $row['display_name'] : ($row['email'] ?? $row['username'] ?? ''),
        'family_role' => $row['family_role'] === 'child' ? 'child' : 'adult',
        'avatar_url' => $row['avatar_url'] ?? '',
        // Set while an adult has handed the phone to an under-13 child.
        'child_mode' => isset($row['child_mode']) ? ['adult_name' => $row['child_mode']['adult_name']] : null,
    ];
}

function fhc_create_session(PDO $pdo, array $cfg, string $userId): array
{
    $lifetimeSec = (int)($cfg['session']['lifetime_sec'] ?? 86400);
    $sessionId = bin2hex(random_bytes(16));
    $rawToken = bin2hex(random_bytes(32));
    $tokenHash = hash('sha256', $rawToken);
    $csrfToken = bin2hex(random_bytes(32));
    $expiresAt = gmdate('Y-m-d H:i:s', time() + $lifetimeSec);

    $stmt = $pdo->prepare(
        'INSERT INTO fhc_sessions (id, user_id, token_hash, csrf_token, expires_at) VALUES (?, ?, ?, ?, ?)'
    );
    $stmt->execute([$sessionId, $userId, $tokenHash, $csrfToken, $expiresAt]);

    fhc_set_session_cookie($cfg, $rawToken, $lifetimeSec);
    return ['session_id' => $sessionId, 'csrf_token' => $csrfToken];
}

// The role a person has in their family decides adult or child; the account's
// own family_role only stands in before they belong to a family. Keeping one
// source stops an adult showing as a child (or a child promoting themselves).
const FHC_EFFECTIVE_ROLE_SQL =
    "COALESCE((SELECT CASE WHEN er.role = 'child' THEN 'child' ELSE 'adult' END
               FROM fhc_family_members er
               WHERE er.user_id = u.id AND er.status = 'active'
               ORDER BY er.joined_at ASC LIMIT 1), u.family_role)";

// --- Local AI (Ollama /api/chat on a machine the family controls).
function fhc_ai_configured(?array $cfg): bool
{
    $url = (string)($cfg['ai']['url'] ?? '');
    return $url !== '' && !str_contains($url, '[') && preg_match('#^https?://#i', $url) === 1;
}

// Returns the model's reply, or null when it cannot be reached or says nothing.
// $history: earlier turns, oldest first, as ['role' => 'user'|'assistant', 'content' => ...].
function fhc_ai_chat(?array $cfg, string $system, string $prompt, array $history = []): ?string
{
    if (!fhc_ai_configured($cfg)) return null;
    $url = rtrim((string)$cfg['ai']['url'], '/') . '/api/chat';
    $payload = json_encode([
        'model' => (string)($cfg['ai']['model'] ?? 'gemma3:1b'),
        'stream' => false,
        'messages' => array_merge([['role' => 'system', 'content' => $system]], $history, [['role' => 'user', 'content' => $prompt]]),
        'options' => ['temperature' => 0.7],
    ]);
    $headers = ['Content-Type: application/json'];
    $token = (string)($cfg['ai']['token'] ?? '');
    if ($token !== '') $headers[] = 'Authorization: Bearer ' . $token;
    $ctx = stream_context_create(['http' => [
        'method' => 'POST',
        'header' => implode("\r\n", $headers),
        'content' => $payload,
        'timeout' => (int)($cfg['ai']['timeout_sec'] ?? 60),
        'ignore_errors' => true,
    ]]);
    $raw = @file_get_contents($url, false, $ctx);
    if ($raw === false) return null;
    $data = json_decode($raw, true);
    $text = is_array($data) ? trim((string)($data['message']['content'] ?? '')) : '';
    // Some models think aloud between <think> tags; families only need the answer.
    $text = trim((string)preg_replace('#<think>.*?</think>#s', '', $text));
    return $text === '' ? null : mb_substr($text, 0, 6000);
}

// --- Google Play Billing (contract PLAY-BILLING-CONTRACT-v0.1). Off unless the
// 'play' config block names the package, the products and a readable service
// account key file kept outside the webroot. The server is the only authority on
// whether a family is subscribed; the app only reports what Google's dialog said.
const FHC_PLAY_GRANT_STATES = ['SUBSCRIPTION_STATE_ACTIVE', 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD', 'SUBSCRIPTION_STATE_CANCELED'];

function fhc_play_cfg(?array $cfg): ?array
{
    $p = $cfg['play'] ?? null;
    if (!is_array($p) || (string)($p['package'] ?? '') === '' || empty($p['products']) || !is_array($p['products'])) return null;
    $key = (string)($p['service_account_json'] ?? '');
    if ($key === '' || !is_readable($key) || !function_exists('openssl_sign')) return null;
    return $p;
}

function fhc_b64url(string $s): string
{
    return rtrim(strtr(base64_encode($s), '+/', '-_'), '=');
}

function fhc_b64url_decode(string $s): string|false
{
    return base64_decode(strtr($s, '-_', '+/') . str_repeat('=', (4 - strlen($s) % 4) % 4), true);
}

// [HTTP status (0 when unreachable), decoded JSON body or null]
function fhc_http_json(string $method, string $url, array $headers, ?string $body = null, int $timeout = 15): array
{
    $ctx = stream_context_create(['http' => [
        'method' => $method, 'header' => implode("\r\n", $headers), 'content' => $body ?? '',
        'timeout' => $timeout, 'ignore_errors' => true,
    ]]);
    $raw = @file_get_contents($url, false, $ctx);
    $hdrs = function_exists('http_get_last_response_headers') ? (http_get_last_response_headers() ?? []) : ($http_response_header ?? []);
    $status = preg_match('#^HTTP/\S+\s+(\d{3})#', (string)($hdrs[0] ?? ''), $m) ? (int)$m[1] : 0;
    $data = is_string($raw) && $raw !== '' ? json_decode($raw, true) : null;
    return [$status, is_array($data) ? $data : null];
}

// An OAuth access token for the Play Developer API, from the service account key.
function fhc_play_access_token(array $play): ?string
{
    static $cache = null;
    if (is_array($cache) && $cache[1] > time() + 60) return $cache[0];
    $sa = json_decode((string)@file_get_contents((string)$play['service_account_json']), true);
    if (!is_array($sa) || empty($sa['client_email']) || empty($sa['private_key'])) return null;
    $aud = (string)($play['token_url'] ?? ($sa['token_uri'] ?? 'https://oauth2.googleapis.com/token'));
    $now = time();
    $input = fhc_b64url(json_encode(['alg' => 'RS256', 'typ' => 'JWT'])) . '.' . fhc_b64url(json_encode([
        'iss' => $sa['client_email'], 'scope' => 'https://www.googleapis.com/auth/androidpublisher',
        'aud' => $aud, 'iat' => $now, 'exp' => $now + 3600,
    ]));
    if (!openssl_sign($input, $sig, (string)$sa['private_key'], OPENSSL_ALGO_SHA256)) return null;
    [$status, $data] = fhc_http_json('POST', $aud, ['Content-Type: application/x-www-form-urlencoded'],
        http_build_query(['grant_type' => 'urn:ietf:params:oauth:grant-type:jwt-bearer', 'assertion' => $input . '.' . fhc_b64url($sig)]));
    if ($status !== 200 || empty($data['access_token'])) return null;
    $cache = [(string)$data['access_token'], $now + (int)($data['expires_in'] ?? 3600)];
    return $cache[0];
}

function fhc_play_api(array $play, string $method, string $path): array
{
    $access = fhc_play_access_token($play);
    if ($access === null) return [0, null];
    $base = rtrim((string)($play['api_base'] ?? 'https://androidpublisher.googleapis.com'), '/');
    $url = $base . '/androidpublisher/v3/applications/' . rawurlencode((string)$play['package']) . $path;
    return fhc_http_json($method, $url, ['Authorization: Bearer ' . $access, 'Content-Type: application/json'], $method === 'POST' ? '{}' : null);
}

function fhc_play_time(?string $iso): ?string
{
    $t = $iso ? strtotime($iso) : false;
    return $t === false ? null : gmdate('Y-m-d H:i:s', $t);
}

// The family's current access: provider-specific grants, each with its own end.
function fhc_billing_entitlement(PDO $pdo, string $familyId, ?array $cfg = null): array
{
    $in = implode(',', array_fill(0, count(FHC_PLAY_GRANT_STATES), '?'));
    $stmt = $pdo->prepare("SELECT product_id, state, expiry_at FROM fhc_play_purchases
        WHERE family_id = ? AND superseded = 0 AND state IN ($in) AND expiry_at > ? ORDER BY expiry_at DESC");
    $stmt->execute(array_merge([$familyId], FHC_PLAY_GRANT_STATES, [gmdate('Y-m-d H:i:s')]));
    $grants = array_map(static fn(array $r): array => [
        'provider' => 'play', 'product_id' => $r['product_id'], 'state' => $r['state'], 'until' => $r['expiry_at'],
    ], $stmt->fetchAll());
    $stripe=fhc_stripe_cfg($cfg);
    $pending=false;
    if ($stripe !== null) {
        $extra=fhc_stripe_entitlement($pdo,$familyId,$stripe);
        $grants=array_merge($grants,$extra['grants']);$pending=$extra['pending'];
    }
    usort($grants,static fn(array $a,array $b):int=>strcmp($b['until'],$a['until']));
    return ['entitled' => $grants !== [], 'pending'=>$grants===[] && $pending, 'stripe_enabled'=>$stripe!==null,
        'until' => $grants[0]['until'] ?? null, 'grants' => $grants];
}

// Checks one purchase token with Google and records the result, one check per
// token at a time (a named database lock), so a slow, stale answer can never
// overwrite a newer one. Busy -> retryable 503; reconciliation retries later.
function fhc_play_apply(PDO $pdo, array $play, string $token, ?array $principal): array
{
    $lock = 'fhc_play_' . substr(hash('sha256', $token), 0, 40);
    $get = $pdo->prepare('SELECT GET_LOCK(?, ?)');
    $get->execute([$lock, (int)($play['lock_wait_sec'] ?? 5)]);
    if ((int)$get->fetchColumn() !== 1) return ['ok' => false, 'http' => 503, 'error' => 'busy_retry'];
    try {
        return fhc_play_apply_locked($pdo, $play, $token, $principal);
    } finally {
        $pdo->prepare('SELECT RELEASE_LOCK(?)')->execute([$lock]);
    }
}

// Closed product -> base plan -> offer list. null denotes a purchase without an offer.
function fhc_play_offer_allowed(array $play, string $product, string $basePlan, mixed $offer): bool
{
    if ($product === '' || $basePlan === '' || ($offer !== null && !is_string($offer))) return false;
    if ($offer !== null && !preg_match('/^[a-z0-9][a-z0-9-]{0,62}$/D', $offer)) return false;
    $plans = $play['products'][$product] ?? null;
    $offers = is_array($plans) ? ($plans[$basePlan] ?? null) : null;
    return is_array($offers) && array_is_list($offers) && in_array($offer, $offers, true);
}

// Checks one purchase token with Google and records the result (caller holds the lock). $principal is
// ['family_id', 'user_id'] when a signed-in person asks; null for notifications
// and reconciliation, which only refresh tokens already on record.
function fhc_play_apply_locked(PDO $pdo, array $play, string $token, ?array $principal): array
{
    $hash = hash('sha256', $token);
    $find = $pdo->prepare('SELECT * FROM fhc_play_purchases WHERE token_hash = ?');
    $find->execute([$hash]);
    $row = $find->fetch() ?: null;
    if ($row === null && $principal === null) return ['ok' => true, 'status' => 'ignored'];
    if ($row !== null && $principal !== null && $row['family_id'] !== $principal['family_id']) {
        return ['ok' => false, 'http' => 409, 'error' => 'token_bound_elsewhere'];
    }
    [$status, $g] = fhc_play_api($play, 'GET', '/purchases/subscriptionsv2/tokens/' . rawurlencode($token));
    if ($status !== 200 || $g === null) {
        return ['ok' => false, 'http' => $status === 404 || $status === 410 ? 404 : 502,
            'error' => $status === 404 || $status === 410 ? 'purchase_not_found' : 'google_unavailable'];
    }
    if (isset($g['packageName']) && $g['packageName'] !== $play['package']) return ['ok' => false, 'http' => 400, 'error' => 'wrong_package'];
    $items = is_array($g['lineItems'] ?? null) ? $g['lineItems'] : [];
    if (count($items) !== 1) return ['ok' => false, 'http' => 400, 'error' => 'unexpected_product_cardinality'];
    $productId = (string)($items[0]['productId'] ?? '');
    $basePlan = (string)($items[0]['offerDetails']['basePlanId'] ?? '');
    $offer = $items[0]['offerDetails']['offerId'] ?? null;
    if (!fhc_play_offer_allowed($play, $productId, $basePlan, $offer)) return ['ok' => false, 'http' => 400, 'error' => 'product_not_allowed'];

    $familyId = $row['family_id'] ?? null;
    $purchaser = $row['purchaser_user_id'] ?? null;
    $launchRef = $row['launch_ref'] ?? null;
    if ($row === null) {
        // A new token must come from a launch this family started. The launch's
        // 30-minute expiry only limits starting a purchase: a PENDING purchase that
        // completes later, or a restore, still verifies against it. The product,
        // base plan and offer Google reports must be the ones launched.
        $ref = (string)($g['externalAccountIdentifiers']['obfuscatedExternalAccountId'] ?? '');
        $l = $pdo->prepare('SELECT family_id, user_id, product_id, base_plan_id, offer_id FROM fhc_billing_launches WHERE ref = ?');
        $l->execute([$ref]);
        $launch = $l->fetch();
        if (!$launch || $launch['family_id'] !== $principal['family_id']) return ['ok' => false, 'http' => 403, 'error' => 'owner_mismatch'];
        if ($launch['product_id'] !== $productId || $launch['base_plan_id'] !== $basePlan
            || $launch['offer_id'] !== $offer) {
            return ['ok' => false, 'http' => 400, 'error' => 'launch_mismatch'];
        }
        [$familyId, $purchaser, $launchRef] = [$launch['family_id'], $launch['user_id'], $ref];
    }
    $linkedHash = null;
    if (!empty($g['linkedPurchaseToken'])) {
        $linkedHash = hash('sha256', (string)$g['linkedPurchaseToken']);
        $find->execute([$linkedHash]);
        $linked = $find->fetch();
        if ($linked && $linked['family_id'] !== $familyId) return ['ok' => false, 'http' => 409, 'error' => 'token_bound_elsewhere'];
        if (!$linked) $linkedHash = null;
    }
    $state = (string)($g['subscriptionState'] ?? 'SUBSCRIPTION_STATE_UNSPECIFIED');
    $expiry = fhc_play_time($items[0]['expiryTime'] ?? null);
    $googleAcked = ($g['acknowledgementState'] ?? '') === 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED';
    $grants = in_array($state, FHC_PLAY_GRANT_STATES, true) && $expiry !== null && $expiry > gmdate('Y-m-d H:i:s');

    $pdo->beginTransaction();
    $pdo->prepare('INSERT INTO fhc_play_purchases (token_hash, purchase_token, family_id, purchaser_user_id, launch_ref, product_id, base_plan_id, state, expiry_at, acknowledged, linked_from_hash)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE product_id = VALUES(product_id), base_plan_id = VALUES(base_plan_id), state = VALUES(state),
            expiry_at = VALUES(expiry_at), acknowledged = GREATEST(acknowledged, VALUES(acknowledged))')
        ->execute([$hash, $token, $familyId, $purchaser, $launchRef, $productId, $basePlan, $state, $expiry, $googleAcked ? 1 : 0, $linkedHash]);
    // A linked replacement supersedes the old token only once the replacement itself
    // grants. A non-granting (e.g. PENDING) replacement must not retire a still-granting
    // old subscription, or the family loses paid access. When the replacement later
    // becomes granting (verify/RTDN/reconcile), the supersede fires then.
    if ($linkedHash !== null && $grants) {
        $pdo->prepare('UPDATE fhc_play_purchases SET superseded = 1 WHERE token_hash = ? AND family_id = ?')->execute([$linkedHash, $familyId]);
    }
    $pdo->commit();

    $acked = $googleAcked || (int)($row['acknowledged'] ?? 0) === 1;
    if ($grants && !$acked) {
        // Only after the record is safely stored; reconciliation retries a failure.
        [$ackStatus] = fhc_play_api($play, 'POST', '/purchases/subscriptions/' . rawurlencode($productId) . '/tokens/' . rawurlencode($token) . ':acknowledge');
        if ($ackStatus >= 200 && $ackStatus < 300) {
            $pdo->prepare('UPDATE fhc_play_purchases SET acknowledged = 1 WHERE token_hash = ?')->execute([$hash]);
            $acked = true;
        }
    }
    return ['ok' => true, 'status' => $grants ? 'granted' : ($state === 'SUBSCRIPTION_STATE_PENDING' ? 'pending' : 'inactive'),
        'until' => $grants ? $expiry : null, 'acknowledged' => $acked];
}

// The Authorization header. Apache (cPanel) and some PHP servers leave it out of
// $_SERVER unless asked (see .htaccess), so look everywhere it can appear.
function fhc_authorization_header(): string
{
    foreach (['HTTP_AUTHORIZATION', 'REDIRECT_HTTP_AUTHORIZATION'] as $k) {
        if (!empty($_SERVER[$k])) return (string)$_SERVER[$k];
    }
    $all = function_exists('getallheaders') ? (getallheaders() ?: []) : [];
    foreach ($all as $name => $value) if (strcasecmp((string)$name, 'Authorization') === 0) return (string)$value;
    return '';
}

// Allows at most $max billing calls of one kind per person per 10 minutes.
//
// F002 (Codex audit 20261210): the old count-then-insert was a TOCTOU race — two
// concurrent workers could both read COUNT < max before either INSERTed and both
// be admitted, exceeding $max. Wrapping the two statements in a transaction does
// NOT fix it: two range COUNTs under InnoDB's default isolation do not block one
// another. So the whole check-and-reserve is serialized per (user_id, kind) with
// a named advisory lock (GET_LOCK), which is exactly a serialized per-principal
// reservation. The rolling 10-minute window is unchanged (NOT switched to a fixed
// window). On lock-acquire failure we fail closed (deny) rather than risk
// over-admitting.
function fhc_billing_rate_ok(PDO $pdo, string $userId, string $kind, int $max): bool
{
    // Lock names are capped at 64 chars in MariaDB/MySQL; a truncated hash keeps
    // us well under that. A hash collision only over-serializes two principals
    // for a moment, which is safe (never over-admits).
    $lockName = 'fhcb:' . substr(hash('sha256', $userId . "\0" . $kind), 0, 48);
    $lock = $pdo->prepare('SELECT GET_LOCK(?, 5)');
    $lock->execute([$lockName]);
    if ((int)$lock->fetchColumn() !== 1) {
        return false; // could not serialize the reservation — deny, do not guess
    }
    try {
        $pdo->prepare('DELETE FROM fhc_billing_attempts WHERE at < ?')->execute([gmdate('Y-m-d H:i:s', time() - 3600)]);
        $since = gmdate('Y-m-d H:i:s', time() - 600);
        $n = $pdo->prepare('SELECT COUNT(*) FROM fhc_billing_attempts WHERE user_id = ? AND kind = ? AND at >= ?');
        $n->execute([$userId, $kind, $since]);
        if ((int)$n->fetchColumn() >= $max) return false;
        $pdo->prepare('INSERT INTO fhc_billing_attempts (user_id, kind, at) VALUES (?, ?, ?)')->execute([$userId, $kind, gmdate('Y-m-d H:i:s')]);
        return true;
    } finally {
        $rel = $pdo->prepare('SELECT RELEASE_LOCK(?)');
        $rel->execute([$lockName]);
    }
}

// Processes one stored Google notification. Unknown tokens stay 'unbound' (a
// notification never decides an owner); they are retried for 7 days in case the
// app's own verify or restore binds the token meanwhile.
function fhc_play_process_inbox(PDO $pdo, array $play, array $msg): string
{
    $find = $pdo->prepare('SELECT 1 FROM fhc_play_purchases WHERE token_hash = ?');
    $find->execute([$msg['token_hash']]);
    if ($find->fetchColumn() === false) {
        $status = strtotime((string)$msg['received_at'] . ' UTC') < time() - 7 * 86400 ? 'failed' : 'unbound';
    } else {
        $r = fhc_play_apply($pdo, $play, (string)$msg['purchase_token'], null);
        $status = $r['ok'] ? 'done' : ((int)$msg['attempts'] + 1 >= 20 ? 'failed' : 'pending');
    }
    $pdo->prepare('UPDATE fhc_billing_rtdn_inbox SET status = ?, attempts = attempts + 1 WHERE message_id = ?')->execute([$status, $msg['message_id']]);
    return $status;
}

// Verifies a Google-signed OIDC token on a Pub/Sub push (Real-time Developer Notifications).
function fhc_play_rtdn_authorized(array $play): bool
{
    $r = is_array($play['rtdn'] ?? null) ? $play['rtdn'] : [];
    $aud = (string)($r['audience'] ?? '');
    $email = (string)($r['push_email'] ?? '');
    if ($aud === '' || $email === '') return false;
    if (!preg_match('#^Bearer\s+([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$#', fhc_authorization_header(), $m)) return false;
    $head = json_decode((string)fhc_b64url_decode($m[1]), true);
    $claims = json_decode((string)fhc_b64url_decode($m[2]), true);
    $sig = fhc_b64url_decode($m[3]);
    if (!is_array($head) || !is_array($claims) || $sig === false || ($head['alg'] ?? '') !== 'RS256') return false;
    [$status, $certs] = fhc_http_json('GET', (string)($r['certs_url'] ?? 'https://www.googleapis.com/oauth2/v1/certs'), []);
    $pem = $status === 200 ? ($certs[(string)($head['kid'] ?? '')] ?? null) : null;
    if (!is_string($pem) || openssl_verify($m[1] . '.' . $m[2], $sig, $pem, OPENSSL_ALGO_SHA256) !== 1) return false;
    $now = time();
    return in_array($claims['iss'] ?? '', ['https://accounts.google.com', 'accounts.google.com'], true)
        && ($claims['aud'] ?? '') === $aud
        && ($claims['email'] ?? '') === $email
        && ($claims['email_verified'] ?? false) === true
        && (int)($claims['exp'] ?? 0) > $now - 60
        && (int)($claims['iat'] ?? PHP_INT_MAX) < $now + 300;
}

// A child login that joined before the 13+ rule and no adult has age-checked yet.
const FHC_AWAITING_AGE_CHECK_SQL =
    "EXISTS (SELECT 1 FROM fhc_family_members ac
             WHERE ac.user_id = u.id AND ac.role = 'child' AND ac.managed = 0
               AND ac.status = 'active' AND ac.age_confirmed_13_plus = 0)";

function fhc_current_session(PDO $pdo, array $cfg): ?array
{
    $cookieName = fhc_cookie_name($cfg);
    $rawToken = $_COOKIE[$cookieName] ?? '';
    if (!is_string($rawToken) || strlen($rawToken) !== 64 || !ctype_xdigit($rawToken)) {
        return null;
    }
    $tokenHash = hash('sha256', $rawToken);
    $stmt = $pdo->prepare(
        'SELECT s.id AS session_id, s.csrf_token, s.expires_at, s.acting_child_id,
                u.id, u.email, u.display_name, ' . FHC_EFFECTIVE_ROLE_SQL . ' AS family_role, u.avatar_url
         FROM fhc_sessions s
         INNER JOIN fhc_users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP()
           AND NOT ' . FHC_AWAITING_AGE_CHECK_SQL . '
         LIMIT 1'
    );
    $stmt->execute([$tokenHash]);
    $row = $stmt->fetch();
    if (!is_array($row)) return null;
    if ($row['acting_child_id'] !== null) {
        // Child mode: the session works as the child, while the adult is still
        // an adult of the same family and the child is still a managed profile.
        $child = $pdo->prepare(
            "SELECT u.id, u.display_name, u.avatar_url, cm.display_name AS member_name, am.display_name AS adult_member_name
             FROM fhc_family_members cm
             INNER JOIN fhc_users u ON u.id = cm.user_id
             INNER JOIN fhc_family_members am ON am.family_id = cm.family_id AND am.user_id = ?
                AND am.status = 'active' AND am.role IN ('owner', 'adult')
             WHERE cm.user_id = ? AND cm.role = 'child' AND cm.managed = 1 AND cm.status = 'active'
             LIMIT 1"
        );
        $child->execute([$row['id'], $row['acting_child_id']]);
        $c = $child->fetch();
        if (!is_array($c)) {
            $pdo->prepare('UPDATE fhc_sessions SET acting_child_id = NULL WHERE id = ?')->execute([$row['session_id']]);
            $row['acting_child_id'] = null;
            return $row;
        }
        $adultName = (string)($c['adult_member_name'] ?: $row['display_name']);
        $row['child_mode'] = ['adult_id' => $row['id'], 'adult_name' => $adultName];
        $row['id'] = $c['id'];
        $row['email'] = null;
        $row['display_name'] = (string)($c['member_name'] ?: $c['display_name']);
        $row['family_role'] = 'child';
        $row['avatar_url'] = $c['avatar_url'];
    }
    return $row;
}

function fhc_require_csrf(array $session): void
{
    $header = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (!is_string($header) || !hash_equals((string)$session['csrf_token'], $header)) {
        fhc_json(403, ['ok' => false, 'error' => 'invalid_csrf']);
    }
}

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/api', PHP_URL_PATH);
$path = is_string($uriPath) ? rtrim($uriPath, '/') : '/api';
if ($path === '') {
    $path = '/api';
}

// Signature-authenticated Stripe delivery and secret-authenticated cron precede all sessions/CSRF.
if ($path === '/api/family/billing/stripe/webhook' || $path === '/api/billing/stripe/reconcile') {
    if ($method !== 'POST') fhc_json(405,['ok'=>false,'error'=>'method_not_allowed']);
    $cfg=fhc_load_config();$stripe=fhc_stripe_cfg($cfg);
    if ($stripe===null) fhc_json(503,['ok'=>false,'error'=>'billing_unavailable']);
    try {
        if ($path === '/api/billing/stripe/reconcile') {
            $secret=(string)($stripe['reconcile_key'] ?? '');
            if (strlen($secret)<32 || !hash_equals($secret,(string)($_SERVER['HTTP_X_RECONCILE_KEY'] ?? ''))) fhc_json(401,['ok'=>false,'error'=>'unauthorized']);
            fhc_json(200,(new FhcStripeBilling(fhc_db($cfg),$stripe,$cfg))->reconcile());
        }
        $raw=file_get_contents('php://input',false,null,0,1048577);
        fhc_json(200,(new FhcStripeBilling(fhc_db($cfg),$stripe,$cfg))->webhook(is_string($raw)?$raw:'',(string)($_SERVER['HTTP_STRIPE_SIGNATURE'] ?? '')));
    } catch(FhcStripeFailure $e) {fhc_json($e->http,['ok'=>false,'error'=>$e->reason]);}
    catch(Throwable) {fhc_json(503,['ok'=>false,'error'=>'billing_unavailable']);}
}

// 1. Health endpoint
if ($method === 'GET' && $path === '/api/health') {
    $cfg = fhc_load_config();
    $dbReachable = false;
    $dbErrorCode = null;
    if ($cfg !== null && isset($cfg['db']['dsn'], $cfg['db']['user'], $cfg['db']['pass'])) {
        if (!extension_loaded('pdo_mysql')) {
            $dbErrorCode = 'pdo_mysql_not_loaded';
        } else {
            try {
                $pdo = new PDO(
                    (string)$cfg['db']['dsn'],
                    (string)$cfg['db']['user'],
                    (string)$cfg['db']['pass'],
                    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_TIMEOUT => 3]
                );
                $pdo->query('SELECT 1');
                $dbReachable = true;
            } catch (PDOException $e) {
                $dbReachable = false;
                $dbErrorCode = (string)$e->getCode();
            } catch (Throwable) {
                $dbReachable = false;
                $dbErrorCode = 'unknown_error';
            }
        }
    }

    fhc_json(200, [
        'ok' => true,
        'service' => 'family-hub-connect',
        'env' => $cfg['app_env'] ?? 'unconfigured',
        'php_version' => PHP_VERSION,
        'config_loaded' => $cfg !== null,
        'db_reachable' => $dbReachable,
        'db_error_code' => $dbErrorCode,
        // Photo and voice storage, as yes/no answers only (no paths).
        'media' => fhc_media_status($cfg),
        // Password reset email, as yes/no answers only.
        'mail' => [
            'transport' => fhc_mail_transport($cfg),
            'app_origin_set' => (string)($cfg['app_origin'] ?? '') !== '' && !str_contains((string)$cfg['app_origin'], '['),
        ],
        // Meal ideas / tutor model: whether an AI address is set (not the address itself).
        'ai' => ['configured' => fhc_ai_configured($cfg)],
        // Google Play billing: whether it is switched on (no keys or ids).
        'billing' => ['play_configured' => fhc_play_cfg($cfg) !== null,'stripe_configured'=>fhc_stripe_cfg($cfg)!==null],
    ]);
}

// 2. Auth endpoints (require outside-webroot config + MariaDB)
if (str_starts_with($path, '/api/auth/')) {
    $cfg = fhc_load_config();
    if ($cfg === null) {
        fhc_json(503, ['ok' => false, 'error' => 'server_not_configured']);
    }
    $pdo = fhc_db($cfg);

    if ($method === 'GET' && $path === '/api/auth/me') {
        $session = fhc_current_session($pdo, $cfg);
        if ($session === null) {
            fhc_json(200, ['ok' => true, 'user' => null, 'csrf_token' => null]);
        }
        fhc_json(200, [
            'ok' => true,
            'user' => fhc_user_payload($session),
            'csrf_token' => $session['csrf_token'],
        ]);
    }

    if ($method === 'POST' && $path === '/api/auth/signup') {
        $body = fhc_read_json_body();
        $email = strtolower(trim((string)($body['email'] ?? '')));
        $password = (string)($body['password'] ?? '');
        $displayName = trim((string)($body['displayName'] ?? $body['display_name'] ?? ''));

        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            fhc_json(400, ['ok' => false, 'message' => 'Enter a valid email address.']);
        }
        if (strlen($password) < 8) {
            fhc_json(400, ['ok' => false, 'message' => 'Password must be at least 8 characters.']);
        }

        $check = $pdo->prepare('SELECT id FROM fhc_users WHERE email = ? LIMIT 1');
        $check->execute([$email]);
        if ($check->fetch()) {
            fhc_json(409, ['ok' => false, 'message' => 'An account with this email already exists.']);
        }

        $userId = bin2hex(random_bytes(16));
        $passwordHash = password_hash($password, PASSWORD_DEFAULT);
        $insert = $pdo->prepare(
            'INSERT INTO fhc_users (id, email, password_hash, display_name, family_role) VALUES (?, ?, ?, ?, ?)'
        );
        $insert->execute([$userId, $email, $passwordHash, $displayName, 'adult']);

        $sess = fhc_create_session($pdo, $cfg, $userId);
        fhc_json(201, [
            'ok' => true,
            'needsConfirmation' => false,
            'csrf_token' => $sess['csrf_token'],
            'user' => [
                'id' => $userId,
                'email' => $email,
                'display_name' => $displayName !== '' ? $displayName : $email,
                'family_role' => 'adult',
                'avatar_url' => '',
            ],
        ]);
    }

    if ($method === 'POST' && $path === '/api/auth/login') {
        $body = fhc_read_json_body();
        // One field takes an email (has '@') or a username (never has '@').
        $identifier = strtolower(trim((string)($body['identifier'] ?? $body['email'] ?? '')));
        $password = (string)($body['password'] ?? '');
        $byColumn = str_contains($identifier, '@') ? 'email' : 'username';

        $stmt = $pdo->prepare(
            "SELECT u.id, u.email, u.username, u.password_hash, u.display_name, " . FHC_EFFECTIVE_ROLE_SQL . " AS family_role, u.avatar_url
             FROM fhc_users u WHERE u.$byColumn = ? LIMIT 1"
        );
        $stmt->execute([$identifier]);
        $user = $stmt->fetch();
        // Managed child profiles have no password and can never sign in.
        if (!is_array($user) || $user['password_hash'] === null || !password_verify($password, (string)$user['password_hash'])) {
            fhc_json(401, ['ok' => false, 'message' => 'Invalid email, username or password.']);
        }
        $ageCheck = $pdo->prepare('SELECT ' . FHC_AWAITING_AGE_CHECK_SQL . ' FROM fhc_users u WHERE u.id = ?');
        $ageCheck->execute([$user['id']]);
        if ((int)$ageCheck->fetchColumn() === 1) {
            fhc_json(403, [
                'ok' => false,
                'error' => 'age_check_required',
                'message' => 'A parent or guardian needs to confirm your age on the Family page before you can sign in.',
            ]);
        }

        $sess = fhc_create_session($pdo, $cfg, (string)$user['id']);
        fhc_json(200, [
            'ok' => true,
            'csrf_token' => $sess['csrf_token'],
            'user' => fhc_user_payload($user),
        ]);
    }

    // --- Password reset by email. The reply never says whether an account uses
    // the address. A link works once, for an hour, and signs the account out everywhere.
    if ($method === 'POST' && $path === '/api/auth/password-reset/request') {
        $body = fhc_read_json_body();
        $email = strtolower(trim((string)($body['email'] ?? '')));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) fhc_json(400, ['ok' => false, 'message' => 'Enter a valid email address.']);
        $origin = rtrim((string)($cfg['app_origin'] ?? ''), '/');
        if ($origin === '' || str_contains($origin, '[') || fhc_mail_transport($cfg) === 'none') {
            fhc_json(503, ['ok' => false, 'message' => 'Password reset email is not set up on the server yet. Ask a family adult to reset it.']);
        }
        $stmt = $pdo->prepare('SELECT id FROM fhc_users WHERE email = ? AND password_hash IS NOT NULL LIMIT 1');
        $stmt->execute([$email]);
        $user = $stmt->fetch();
        if ($user) {
            // At most 3 links an hour per account.
            $recent = $pdo->prepare('SELECT COUNT(*) FROM fhc_password_resets WHERE user_id = ? AND created_at > UTC_TIMESTAMP() - INTERVAL 1 HOUR');
            $recent->execute([$user['id']]);
            if ((int)$recent->fetchColumn() < 3) {
                $token = bin2hex(random_bytes(32));
                $pdo->prepare('INSERT INTO fhc_password_resets (token_hash, user_id, expires_at) VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL 1 HOUR)')
                    ->execute([hash('sha256', $token), $user['id']]);
                $link = $origin . '/reset-password?token=' . $token;
                $sent = fhc_send_mail($cfg, $email, 'Reset your Family Hub Connect password',
                    "Someone asked to reset the password for your Family Hub Connect account.\n\n"
                    . "To choose a new password, open this link within the next hour:\n$link\n\n"
                    . "If you did not ask for this, you can ignore this email. Your password has not changed.\n");
                if (!$sent) error_log('fhc mail: password reset email was not sent');
            }
        }
        fhc_json(200, ['ok' => true]);
    }

    if ($method === 'POST' && $path === '/api/auth/password-reset/confirm') {
        $body = fhc_read_json_body();
        $token = (string)($body['token'] ?? '');
        $password = (string)($body['password'] ?? '');
        if (strlen($password) < 8) fhc_json(400, ['ok' => false, 'message' => 'The password must be at least 8 characters.']);
        $expired = ['ok' => false, 'error' => 'reset_link_invalid', 'message' => 'This reset link is missing, already used, or expired. Request a new one.'];
        if (!preg_match('/^[a-f0-9]{64}$/', $token)) fhc_json(400, $expired);
        $pdo->beginTransaction();
        try {
            $stmt = $pdo->prepare('SELECT user_id FROM fhc_password_resets WHERE token_hash = ? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP() FOR UPDATE');
            $stmt->execute([hash('sha256', $token)]);
            $userId = $stmt->fetchColumn();
            if ($userId === false) { $pdo->rollBack(); fhc_json(400, $expired); }
            $pdo->prepare('UPDATE fhc_users SET password_hash = ? WHERE id = ?')->execute([password_hash($password, PASSWORD_DEFAULT), $userId]);
            // This link and every other open link for the account stop working.
            $pdo->prepare('UPDATE fhc_password_resets SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL')->execute([$userId]);
            $pdo->prepare('DELETE FROM fhc_sessions WHERE user_id = ?')->execute([$userId]);
            $pdo->commit();
        } catch (Throwable) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            fhc_json(500, ['ok' => false, 'message' => 'Could not update the password. Try again.']);
        }
        fhc_json(200, ['ok' => true]);
    }

    if ($method === 'POST' && $path === '/api/auth/logout') {
        $session = fhc_current_session($pdo, $cfg);
        if ($session !== null) {
            fhc_require_csrf($session);
            if (isset($session['child_mode'])) fhc_json(403, ['ok' => false, 'error' => 'child_mode', 'message' => 'An adult needs to leave Child mode first.']);
            $del = $pdo->prepare('DELETE FROM fhc_sessions WHERE id = ?');
            $del->execute([$session['session_id']]);
        }
        fhc_set_session_cookie($cfg, '', 0);
        fhc_json(200, ['ok' => true]);
    }

    if ($method === 'POST' && $path === '/api/auth/role') {
        $session = fhc_current_session($pdo, $cfg);
        if ($session === null) {
            fhc_json(401, ['ok' => false, 'error' => 'unauthenticated']);
        }
        fhc_require_csrf($session);
        if (isset($session['child_mode'])) fhc_json(403, ['ok' => false, 'error' => 'child_mode', 'message' => 'Not available in Child mode.']);
        $body = fhc_read_json_body();
        $role = ($body['family_role'] ?? '') === 'child' ? 'child' : 'adult';
        // Inside a family, the family decides; nobody changes their own role.
        $member = $pdo->prepare("SELECT role FROM fhc_family_members WHERE user_id = ? AND status = 'active' ORDER BY joined_at ASC LIMIT 1");
        $member->execute([$session['id']]);
        $memberRole = $member->fetchColumn();
        if ($memberRole !== false) $role = $memberRole === 'child' ? 'child' : 'adult';
        $upd = $pdo->prepare('UPDATE fhc_users SET family_role = ? WHERE id = ?');
        $upd->execute([$role, $session['id']]);
        $session['family_role'] = $role;
        fhc_json(200, ['ok' => true, 'user' => fhc_user_payload($session)]);
    }

    if ($method === 'POST' && $path === '/api/auth/avatar') {
        $session = fhc_current_session($pdo, $cfg);
        if ($session === null) {
            fhc_json(401, ['ok' => false, 'error' => 'unauthenticated']);
        }
        fhc_require_csrf($session);
        $body = fhc_read_json_body();
        $avatar = trim((string)($body['avatar_url'] ?? ''));
        if ($avatar !== '' && !str_starts_with($avatar, 'avatar:v1:')) {
            fhc_json(400, ['ok' => false, 'message' => 'Invalid avatar format.']);
        }
        if (strlen($avatar) > 480) {
            fhc_json(400, ['ok' => false, 'message' => 'Avatar recipe too large.']);
        }
        $upd = $pdo->prepare('UPDATE fhc_users SET avatar_url = ? WHERE id = ?');
        $upd->execute([$avatar, $session['id']]);
        $session['avatar_url'] = $avatar;
        fhc_json(200, ['ok' => true, 'user' => fhc_user_payload($session)]);
    }
}

// 3. Family Core, Chores, Rewards & Invites endpoints
if ($path === '/api/family' || str_starts_with($path, '/api/family/')) {
    $cfg = fhc_load_config();
    if ($cfg === null) {
        fhc_json(503, ['ok' => false, 'error' => 'server_not_configured']);
    }
    $pdo = fhc_db($cfg);
    $session = fhc_current_session($pdo, $cfg);
    if ($session === null) {
        fhc_json(401, ['ok' => false, 'message' => 'Please sign in first.']);
    }
    $userId = (string)$session['id'];

    $getActiveMembership = static function () use ($pdo, $userId): ?array {
        $stmt = $pdo->prepare(
            "SELECT m.family_id, m.role, m.display_name, m.joined_at, m.location_sharing,
                    f.id AS f_id, f.name AS f_name, f.created_by_user_id AS f_created_by, f.created_at AS f_created_at
             FROM fhc_family_members m
             INNER JOIN fhc_families f ON f.id = m.family_id
             WHERE m.user_id = ? AND m.status = 'active'
             ORDER BY m.joined_at ASC
             LIMIT 1"
        );
        $stmt->execute([$userId]);
        $row = $stmt->fetch();
        return is_array($row) ? $row : null;
    };

    $isAdultRole = static fn(string $role): bool => $role === 'owner' || $role === 'adult';

    // --- Billing (Google Play). Any member may see the family's status; only adults buy.
    if (str_starts_with($path, '/api/family/billing')) {
        $m = $getActiveMembership();
        if ($m === null) fhc_json(404, ['ok' => false, 'message' => 'Join or create a family first.']);
        $play = fhc_play_cfg($cfg);

        if ($method === 'GET' && $path === '/api/family/billing') {
            fhc_json(200, ['ok' => true, 'play_enabled' => $play !== null] + fhc_billing_entitlement($pdo, (string)$m['family_id'],$cfg));
        }
        if ($method==='POST' && in_array($path,['/api/family/billing/stripe/checkout','/api/family/billing/stripe/portal'],true)) {
            fhc_require_csrf($session);
            if (!$isAdultRole((string)$m['role'])) fhc_json(403,['ok'=>false,'error'=>'adult_required']);
            $checkout=str_ends_with($path,'/checkout');
            $stripe=fhc_stripe_cfg($cfg);
            if ($stripe===null) {
                if($checkout && isset($cfg['stripe']['prices']) && $cfg['stripe']['prices']===[])fhc_json(400,['ok'=>false,'error'=>'invalid_plan']);
                fhc_json(503,['ok'=>false,'error'=>'billing_unavailable']);
            }
            $body=fhc_read_json_body();
            if (array_diff(array_keys($body),$checkout?['plan']:[]) || ($checkout && !is_string($body['plan'] ?? null))) fhc_json(400,['ok'=>false,'error'=>'invalid_request']);
            if (!fhc_billing_rate_ok($pdo,$userId,$checkout?'stripe_checkout':'stripe_portal',10)) fhc_json(429,['ok'=>false,'error'=>'rate_limited']);
            try {
                $billing=new FhcStripeBilling($pdo,$stripe,$cfg);
                fhc_json(200,$checkout?$billing->checkout((string)$m['family_id'],$body['plan']):$billing->portal((string)$m['family_id']));
            } catch(FhcStripeFailure $e) {fhc_json($e->http,['ok'=>false,'error'=>$e->reason]);}
            catch(Throwable) {fhc_json(503,['ok'=>false,'error'=>'billing_unavailable']);}
        }
        if ($method === 'POST' && $path === '/api/family/billing/play/launch') {
            fhc_require_csrf($session);
            if (!$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can start a subscription.']);
            if ($play === null) fhc_json(503, ['ok' => false, 'error' => 'billing_unavailable']);
            $b = fhc_read_json_body();
            $productId = (string)($b['productId'] ?? '');
            $basePlan = (string)($b['basePlanId'] ?? '');
            $offerId = $b['offerId'] ?? null;
            if (!fhc_play_offer_allowed($play, $productId, $basePlan, $offerId)) {
                fhc_json(400, ['ok' => false, 'error' => 'product_not_allowed']);
            }
            if (!fhc_billing_rate_ok($pdo, $userId, 'launch', 10)) fhc_json(429, ['ok' => false, 'error' => 'rate_limited']);
            // v0.1: a NEW purchase is refused while any provider already grants access
            // (no double paying). Existing access stays valid; switching providers
            // before it ends is deferred. Verify, restore and reconcile still run.
            // A Play plan change (e.g. monthly to yearly) has its own path: allowed only
            // when every current grant is Play and the plan differs; Google then links
            // the new token to the old one.
            $ent = fhc_billing_entitlement($pdo, (string)$m['family_id'],$cfg);
            if ($ent['entitled']) {
                $playOnly = array_filter($ent['grants'], static fn(array $g): bool => $g['provider'] !== 'play') === [];
                $samePlan = array_filter($ent['grants'], static fn(array $g): bool => $g['product_id'] === $productId) !== [];
                if (empty($b['change']) || !$playOnly || $samePlan) {
                    fhc_json(409, ['ok' => false, 'error' => 'already_entitled', 'message' => 'Your family already has a subscription.']);
                }
            }
            $ref = bin2hex(random_bytes(16));
            $pdo->prepare('INSERT INTO fhc_billing_launches (ref, family_id, user_id, product_id, base_plan_id, offer_id, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
                ->execute([$ref, $m['family_id'], $userId, $productId, $basePlan, $offerId, gmdate('Y-m-d H:i:s', time() + 1800)]);
            fhc_json(200, ['ok' => true, 'launchRef' => $ref]);
        }
        if ($method === 'POST' && $path === '/api/family/billing/play/verify') {
            fhc_require_csrf($session);
            if ($play === null) fhc_json(503, ['ok' => false, 'error' => 'billing_unavailable']);
            if (!fhc_billing_rate_ok($pdo, $userId, 'verify', 30)) fhc_json(429, ['ok' => false, 'error' => 'rate_limited']);
            $b = fhc_read_json_body();
            $token = (string)($b['purchaseToken'] ?? '');
            if (!preg_match('/^[A-Za-z0-9._-]{1,4096}$/', $token)) fhc_json(400, ['ok' => false, 'error' => 'invalid_token']);
            if (isset($b['productIds']) && (!is_array($b['productIds']) || count($b['productIds']) !== 1)) {
                fhc_json(400, ['ok' => false, 'error' => 'unexpected_product_cardinality']);
            }
            $r = fhc_play_apply($pdo, $play, $token, ['family_id' => (string)$m['family_id'], 'user_id' => $userId]);
            if (!$r['ok']) fhc_json($r['http'], ['ok' => false, 'error' => $r['error']]);
            fhc_json(200, $r + fhc_billing_entitlement($pdo, (string)$m['family_id'],$cfg));
        }
        fhc_json(404, ['ok' => false, 'error' => 'not_found']);
    }

    // --- Child mode: an adult hands the phone to an under-13 child (managed, no login).
    if ($method === 'POST' && $path === '/api/family/child-mode/start') {
        fhc_require_csrf($session);
        if (isset($session['child_mode'])) fhc_json(409, ['ok' => false, 'message' => 'Child mode is already on.']);
        $m = $getActiveMembership();
        if ($m === null || !$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can start Child mode.']);
        $childId = (string)(fhc_read_json_body()['childId'] ?? '');
        $find = $pdo->prepare("SELECT display_name FROM fhc_family_members WHERE family_id = ? AND user_id = ? AND role = 'child' AND managed = 1 AND status = 'active'");
        $find->execute([$m['family_id'], $childId]);
        $name = $find->fetchColumn();
        if ($name === false) fhc_json(404, ['ok' => false, 'message' => 'Child mode is for children without their own login.']);
        $pdo->prepare('UPDATE fhc_sessions SET acting_child_id = ? WHERE id = ?')->execute([$childId, $session['session_id']]);
        fhc_json(200, ['ok' => true, 'child' => ['id' => $childId, 'name' => $name]]);
    }

    if ($method === 'POST' && $path === '/api/family/child-mode/exit') {
        fhc_require_csrf($session);
        if (!isset($session['child_mode'])) fhc_json(409, ['ok' => false, 'message' => 'Child mode is not on.']);
        $password = (string)(fhc_read_json_body()['password'] ?? '');
        $hash = $pdo->prepare('SELECT password_hash FROM fhc_users WHERE id = ?');
        $hash->execute([$session['child_mode']['adult_id']]);
        $stored = $hash->fetchColumn();
        if ($password === '' || !is_string($stored) || !password_verify($password, $stored)) {
            sleep(1); // slows down guessing
            fhc_json(403, ['ok' => false, 'error' => 'wrong_password', 'message' => 'That password is not right. Ask ' . $session['child_mode']['adult_name'] . ' to enter it.']);
        }
        $pdo->prepare('UPDATE fhc_sessions SET acting_child_id = NULL WHERE id = ?')->execute([$session['session_id']]);
        fhc_json(200, ['ok' => true]);
    }

    if ($method === 'GET' && $path === '/api/family/core') {
        $m = $getActiveMembership();
        if ($m === null) {
            fhc_json(200, [
                'ok' => true,
                'family' => null,
                'membership' => null,
                'members' => [],
                'chores' => [],
                'rewards' => [],
            ]);
        }

        $familyId = (string)$m['family_id'];
        $family = [
            'id' => $m['f_id'],
            'name' => $m['f_name'],
            'created_by' => $m['f_created_by'],
            'created_at' => $m['f_created_at'],
        ];
        $membership = [
            'family_id' => $familyId,
            'role' => $m['role'] === 'child' ? 'child' : 'adult',
            'display_name' => $m['display_name'],
            // For a child: whether an adult has switched their location sharing on.
            'location_sharing' => (bool)$m['location_sharing'],
            'families' => $family,
        ];

        $membersStmt = $pdo->prepare(
            "SELECT m.family_id, m.user_id, m.role, m.display_name, m.managed, m.age_confirmed_13_plus, m.location_sharing, m.joined_at AS created_at, u.avatar_url,
                    u.username, u.email
             FROM fhc_family_members m
             INNER JOIN fhc_users u ON u.id = m.user_id
             WHERE m.family_id = ? AND m.status = 'active'
             ORDER BY m.joined_at ASC"
        );
        $membersStmt->execute([$familyId]);
        // Adults see a child's sign-in details (to tell them or reset them); nobody else does.
        $viewerIsAdult = $isAdultRole((string)$m['role']);
        $members = array_map(static function (array $r) use ($viewerIsAdult): array {
            $isChild = $r['role'] === 'child';
            if (!$viewerIsAdult || !$isChild) {
                unset($r['username'], $r['email']);
            }
            $r['role'] = $isChild ? 'child' : 'adult';
            $r['managed'] = (bool)$r['managed'];
            $r['location_sharing'] = (bool)$r['location_sharing'];
            // Only a child with their own login can be waiting for an age check.
            $r['needs_age_check'] = $r['role'] === 'child' && !$r['managed'] && (int)$r['age_confirmed_13_plus'] === 0;
            unset($r['age_confirmed_13_plus']);
            return $r;
        }, $membersStmt->fetchAll());

        $choresStmt = $pdo->prepare(
            'SELECT id, family_id, title, assigned_to, points, reward_cents, completed_at, created_at
             FROM fhc_chores WHERE family_id = ? ORDER BY created_at DESC'
        );
        $choresStmt->execute([$familyId]);
        $chores = array_map(static function (array $c): array {
            $c['points'] = (int)$c['points'];
            $c['reward_cents'] = (int)($c['reward_cents'] ?? 0);
            return $c;
        }, $choresStmt->fetchAll());

        $rewardsStmt = $pdo->prepare(
            'SELECT id, family_id, title, points, created_at
             FROM fhc_rewards WHERE family_id = ? ORDER BY created_at DESC'
        );
        $rewardsStmt->execute([$familyId]);
        $rewards = array_map(static function (array $rw): array {
            $rw['points'] = (int)$rw['points'];
            return $rw;
        }, $rewardsStmt->fetchAll());

        fhc_json(200, [
            'ok' => true,
            'family' => $family,
            'membership' => $membership,
            'members' => $members,
            'chores' => $chores,
            'rewards' => $rewards,
        ]);
    }

    if ($method === 'POST' && $path === '/api/family') {
        fhc_require_csrf($session);
        $body = fhc_read_json_body();
        $familyName = trim((string)($body['name'] ?? ''));
        $memberName = trim((string)($body['displayName'] ?? $body['display_name'] ?? ''));
        if ($familyName === '' || $memberName === '') {
            fhc_json(400, ['ok' => false, 'message' => 'Family name and display name are required.']);
        }
        $familyId = bin2hex(random_bytes(16));
        $pdo->beginTransaction();
        try {
            $pdo->prepare('INSERT INTO fhc_families (id, name, created_by_user_id) VALUES (?, ?, ?)')
                ->execute([$familyId, $familyName, $userId]);
            $pdo->prepare(
                "INSERT INTO fhc_family_members (family_id, user_id, role, display_name, status) VALUES (?, ?, 'owner', ?, 'active')"
            )->execute([$familyId, $userId, $memberName]);
            $pdo->commit();
        } catch (Throwable) {
            $pdo->rollBack();
            fhc_json(500, ['ok' => false, 'message' => 'Could not create family.']);
        }
        fhc_json(201, ['ok' => true, 'family_id' => $familyId]);
    }

    if ($method === 'POST' && $path === '/api/family/chores') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(400, ['ok' => false, 'message' => 'Create a family before adding chores.']);
        if (!$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can add chores.']);
        $body = fhc_read_json_body();
        $title = trim((string)($body['title'] ?? ''));
        if ($title === '') fhc_json(400, ['ok' => false, 'message' => 'Chore title is required.']);
        $points = max(0, (int)($body['points'] ?? 0));
        $rewardCents = max(0, min(1000000, (int)($body['rewardCents'] ?? 0)));
        $assignedTo = !empty($body['assignedTo']) ? (string)$body['assignedTo'] : null;
        $id = bin2hex(random_bytes(16));
        $pdo->prepare(
            'INSERT INTO fhc_chores (id, family_id, title, assigned_to, points, reward_cents) VALUES (?, ?, ?, ?, ?, ?)'
        )->execute([$id, $m['family_id'], $title, $assignedTo, $points, $rewardCents]);
        fhc_json(201, ['ok' => true, 'id' => $id]);
    }

    if ($method === 'POST' && preg_match('#^/api/family/chores/([a-f0-9]+)/toggle$#i', $path, $matches)) {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(403, ['ok' => false, 'message' => 'Active family membership required.']);
        $choreId = $matches[1];
        $body = fhc_read_json_body();
        $completed = !empty($body['completed']);

        $choreStmt = $pdo->prepare('SELECT id, title, assigned_to, reward_cents FROM fhc_chores WHERE id = ? AND family_id = ? LIMIT 1');
        $choreStmt->execute([$choreId, $m['family_id']]);
        $choreRow = $choreStmt->fetch();
        if (!is_array($choreRow)) {
            fhc_json(404, ['ok' => false, 'message' => 'Chore not found.']);
        }

        $pdo->beginTransaction();
        try {
            $pdo->prepare('UPDATE fhc_chores SET completed_at = ? WHERE id = ? AND family_id = ?')
                ->execute([$completed ? gmdate('Y-m-d H:i:s') : null, $choreId, $m['family_id']]);

            $rewardCents = (int)($choreRow['reward_cents'] ?? 0);
            $assignee = $choreRow['assigned_to'] ? (string)$choreRow['assigned_to'] : null;
            if ($completed && $rewardCents > 0 && $assignee !== null) {
                $ledgerId = bin2hex(random_bytes(16));
                $pdo->prepare(
                    "INSERT IGNORE INTO fhc_allowance_ledger (id, family_id, member_user_id, created_by_user_id, chore_id, entry_type, amount_cents, note)
                     VALUES (?, ?, ?, ?, ?, 'chore_credit', ?, ?)"
                )->execute([$ledgerId, $m['family_id'], $assignee, $userId, $choreId, $rewardCents, 'Chore: ' . (string)$choreRow['title']]);
            } elseif (!$completed) {
                $pdo->prepare('DELETE FROM fhc_allowance_ledger WHERE chore_id = ? AND family_id = ?')
                    ->execute([$choreId, $m['family_id']]);
            }
            $pdo->commit();
        } catch (Throwable) {
            $pdo->rollBack();
            fhc_json(500, ['ok' => false, 'message' => 'Could not update chore.']);
        }
        fhc_json(200, ['ok' => true]);
    }

    if ($method === 'POST' && $path === '/api/family/rewards') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(400, ['ok' => false, 'message' => 'Create a family before adding rewards.']);
        if (!$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can add rewards.']);
        $body = fhc_read_json_body();
        $title = trim((string)($body['title'] ?? ''));
        if ($title === '') fhc_json(400, ['ok' => false, 'message' => 'Reward title is required.']);
        $points = max(1, (int)($body['points'] ?? 1));
        $id = bin2hex(random_bytes(16));
        $pdo->prepare(
            'INSERT INTO fhc_rewards (id, family_id, title, points) VALUES (?, ?, ?, ?)'
        )->execute([$id, $m['family_id'], $title, $points]);
        fhc_json(201, ['ok' => true, 'id' => $id]);
    }

    if ($method === 'GET' && $path === '/api/family/invites') {
        $m = $getActiveMembership();
        if ($m === null || !$isAdultRole((string)$m['role'])) {
            fhc_json(200, ['ok' => true, 'invites' => []]);
        }
        $stmt = $pdo->prepare(
            'SELECT id, code, role, display_name, target_email AS email, created_at, expires_at, used_at AS accepted_at, revoked_at
             FROM fhc_family_invites WHERE family_id = ? ORDER BY created_at DESC'
        );
        $stmt->execute([$m['family_id']]);
        fhc_json(200, ['ok' => true, 'invites' => $stmt->fetchAll()]);
    }

    if ($method === 'POST' && $path === '/api/family/invites') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(400, ['ok' => false, 'message' => 'Create a family first.']);
        if (!$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can create invites.']);
        $body = fhc_read_json_body();
        $role = ($body['role'] ?? '') === 'child' ? 'child' : 'adult';
        $childIs13Plus = ($body['childIs13Plus'] ?? false) === true;
        if ($role === 'child' && !$childIs13Plus) {
            fhc_json(400, ['ok' => false, 'message' => 'Children under 13 cannot have their own login. Add them as a child profile instead.']);
        }
        $displayName = trim((string)($body['displayName'] ?? ''));
        $email = strtolower(trim((string)($body['email'] ?? '')));
        $code = strtoupper(bin2hex(random_bytes(4)));
        $codeHash = hash('sha256', $code);
        $id = bin2hex(random_bytes(16));
        $expiresAt = gmdate('Y-m-d H:i:s', time() + 7 * 86400);
        $pdo->prepare(
            'INSERT INTO fhc_family_invites (id, family_id, created_by_user_id, code, code_hash, target_email, role, display_name, expires_at, age_confirmed_13_plus)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([$id, $m['family_id'], $userId, $code, $codeHash, $email !== '' ? $email : null, $role, $displayName, $expiresAt, $role === 'child' ? 1 : 0]);
        fhc_json(201, ['ok' => true, 'code' => $code]);
    }

    // An adult adds a child under 13 as a managed profile with no login.
    if ($method === 'POST' && $path === '/api/family/children') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(400, ['ok' => false, 'message' => 'Create a family first.']);
        if (!$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can add a child profile.']);
        $body = fhc_read_json_body();
        $childName = trim((string)($body['displayName'] ?? ''));
        if ($childName === '' || mb_strlen($childName) > 120) {
            fhc_json(400, ['ok' => false, 'message' => 'Give the child a name (1 to 120 characters).']);
        }
        $childId = bin2hex(random_bytes(16));
        $pdo->beginTransaction();
        try {
            $pdo->prepare(
                "INSERT INTO fhc_users (id, email, password_hash, display_name, family_role) VALUES (?, NULL, NULL, ?, 'child')"
            )->execute([$childId, $childName]);
            $pdo->prepare(
                "INSERT INTO fhc_family_members (family_id, user_id, role, display_name, status, managed) VALUES (?, ?, 'child', ?, 'active', 1)"
            )->execute([$m['family_id'], $childId, $childName]);
            $pdo->commit();
        } catch (Throwable) {
            $pdo->rollBack();
            fhc_json(500, ['ok' => false, 'message' => 'Could not add the child profile.']);
        }
        fhc_json(201, ['ok' => true, 'id' => $childId]);
    }

    // An adult creates a login for a child 13+ directly: no invite. The adult
    // confirms the age and chooses the starting password, then tells the child.
    if ($method === 'POST' && $path === '/api/family/children/login') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(400, ['ok' => false, 'message' => 'Create a family first.']);
        if (!$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can add a child.']);
        $body = fhc_read_json_body();
        if (($body['confirmed13'] ?? false) !== true) {
            fhc_json(400, ['ok' => false, 'message' => 'Confirm the child is 13 or older. Children under 13 are added as a child profile with no login.']);
        }
        $childName = trim((string)($body['displayName'] ?? ''));
        if ($childName === '' || mb_strlen($childName) > 120) {
            fhc_json(400, ['ok' => false, 'message' => 'Give the child a name (1 to 120 characters).']);
        }
        $login = fhc_child_login_details($pdo, $body);
        $childId = bin2hex(random_bytes(16));
        $pdo->beginTransaction();
        try {
            $pdo->prepare(
                "INSERT INTO fhc_users (id, email, username, password_hash, display_name, family_role) VALUES (?, ?, ?, ?, ?, 'child')"
            )->execute([$childId, $login['email'], $login['username'], $login['password_hash'], $childName]);
            $pdo->prepare(
                "INSERT INTO fhc_family_members
                   (family_id, user_id, role, display_name, status, managed, age_confirmed_13_plus, age_confirmed_at, age_confirmed_by_user_id)
                 VALUES (?, ?, 'child', ?, 'active', 0, 1, UTC_TIMESTAMP(), ?)"
            )->execute([$m['family_id'], $childId, $childName, $userId]);
            $pdo->commit();
        } catch (Throwable) {
            $pdo->rollBack();
            fhc_json(500, ['ok' => false, 'message' => 'Could not create the child\'s account.']);
        }
        fhc_json(201, ['ok' => true, 'id' => $childId, 'username' => $login['username'], 'email' => $login['email']]);
    }

    if ($method === 'POST' && preg_match('#^/api/family/invites/([a-f0-9]+)/revoke$#i', $path, $matches)) {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null || !$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Forbidden.']);
        $pdo->prepare('UPDATE fhc_family_invites SET revoked_at = UTC_TIMESTAMP() WHERE id = ? AND family_id = ?')
            ->execute([$matches[1], $m['family_id']]);
        fhc_json(200, ['ok' => true]);
    }

    if ($method === 'POST' && $path === '/api/family/invites/accept') {
        fhc_require_csrf($session);
        $body = fhc_read_json_body();
        $code = strtoupper(trim((string)($body['code'] ?? '')));
        if ($code === '') fhc_json(400, ['ok' => false, 'message' => 'Invite code is required.']);
        $codeHash = hash('sha256', $code);
        $stmt = $pdo->prepare(
            'SELECT i.*, f.name AS family_name
             FROM fhc_family_invites i
             INNER JOIN fhc_families f ON f.id = i.family_id
             WHERE i.code_hash = ? LIMIT 1'
        );
        $stmt->execute([$codeHash]);
        $inv = $stmt->fetch();
        if (!is_array($inv) || $inv['used_at'] !== null || $inv['revoked_at'] !== null || strtotime((string)$inv['expires_at']) < time()) {
            fhc_json(400, ['ok' => false, 'message' => 'This invite code is invalid or expired.']);
        }
        if (!empty($inv['target_email']) && strtolower((string)$inv['target_email']) !== strtolower((string)$session['email'])) {
            fhc_json(403, ['ok' => false, 'message' => 'This invite is locked to a different email address.']);
        }
        // Accepting must never rewrite an existing membership: an adult who opens a
        // child's invite link in their own signed-in browser would otherwise become that child.
        if ($getActiveMembership() !== null) {
            fhc_json(409, [
                'ok' => false,
                'error' => 'already_in_family',
                'message' => 'You are already in a family, so this invite cannot be used with your account. The person it is for should open it after signing in to their own account.',
            ]);
        }
        // A child invite carries the adult's 13+ confirmation onto the membership.
        $ageConfirmed = ($inv['role'] === 'child' && (int)($inv['age_confirmed_13_plus'] ?? 0) === 1) ? 1 : 0;
        $pdo->beginTransaction();
        try {
            $pdo->prepare(
                "INSERT INTO fhc_family_members
                   (family_id, user_id, role, display_name, status, age_confirmed_13_plus, age_confirmed_at, age_confirmed_by_user_id)
                 VALUES (?, ?, ?, ?, 'active', ?, IF(? = 1, UTC_TIMESTAMP(), NULL), ?)
                 ON DUPLICATE KEY UPDATE status = 'active', role = VALUES(role), display_name = VALUES(display_name), removed_at = NULL,
                   age_confirmed_13_plus = VALUES(age_confirmed_13_plus), age_confirmed_at = VALUES(age_confirmed_at),
                   age_confirmed_by_user_id = VALUES(age_confirmed_by_user_id)"
            )->execute([
                $inv['family_id'],
                $userId,
                $inv['role'],
                $inv['display_name'] ?: $session['display_name'],
                $ageConfirmed,
                $ageConfirmed,
                $ageConfirmed === 1 ? $inv['created_by_user_id'] : null,
            ]);
            $pdo->prepare('UPDATE fhc_family_invites SET used_at = UTC_TIMESTAMP(), used_by_user_id = ? WHERE id = ?')
                ->execute([$userId, $inv['id']]);
            $pdo->commit();
        } catch (Throwable) {
            $pdo->rollBack();
            fhc_json(500, ['ok' => false, 'message' => 'Could not accept invite.']);
        }
        fhc_json(200, [
            'ok' => true,
            'familyName' => $inv['family_name'],
            'role' => $inv['role'] === 'child' ? 'child' : 'adult',
            'displayName' => $inv['display_name'] ?: $session['display_name'],
        ]);
    }

    // A child in the adult's family, or a 404. $extra narrows it (e.g. managed only).
    $findChild = static function (string $familyId, string $childId, string $extra = '') use ($pdo): bool {
        $s = $pdo->prepare(
            "SELECT 1 FROM fhc_family_members
             WHERE family_id = ? AND user_id = ? AND role = 'child' AND status = 'active' $extra"
        );
        $s->execute([$familyId, $childId]);
        return (bool)$s->fetchColumn();
    };

    // An adult renames a child (managed profile or own login).
    if ($method === 'POST' && preg_match('#^/api/family/members/([a-f0-9]+)/profile$#i', $path, $matches)) {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null || !$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can edit a child\'s profile.']);
        $childId = $matches[1];
        if (!$findChild((string)$m['family_id'], $childId)) fhc_json(404, ['ok' => false, 'message' => 'Child not found in this family.']);
        $body = fhc_read_json_body();
        $name = trim((string)($body['displayName'] ?? ''));
        if ($name === '' || mb_strlen($name) > 120) {
            fhc_json(400, ['ok' => false, 'message' => 'Give the child a name (1 to 120 characters).']);
        }
        $pdo->beginTransaction();
        try {
            $pdo->prepare('UPDATE fhc_family_members SET display_name = ? WHERE family_id = ? AND user_id = ?')
                ->execute([$name, $m['family_id'], $childId]);
            $pdo->prepare('UPDATE fhc_users SET display_name = ? WHERE id = ?')->execute([$name, $childId]);
            $pdo->commit();
        } catch (Throwable) {
            $pdo->rollBack();
            fhc_json(500, ['ok' => false, 'message' => 'Could not update the profile.']);
        }
        fhc_json(200, ['ok' => true]);
    }

    // A managed child (no login) who has turned 13 gets their own login. The adult
    // confirms the age and chooses the username, optional email and password.
    if ($method === 'POST' && preg_match('#^/api/family/members/([a-f0-9]+)/login$#i', $path, $matches)) {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null || !$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can set up a child\'s login.']);
        $childId = $matches[1];
        if (!$findChild((string)$m['family_id'], $childId, 'AND managed = 1')) {
            fhc_json(404, ['ok' => false, 'message' => 'Child profile without a login not found in this family.']);
        }
        $body = fhc_read_json_body();
        if (($body['confirmed13'] ?? false) !== true) {
            fhc_json(400, ['ok' => false, 'message' => 'Confirm the child is 13 or older. Children under 13 cannot have a login.']);
        }
        $login = fhc_child_login_details($pdo, $body, $childId);
        $pdo->beginTransaction();
        try {
            $pdo->prepare("UPDATE fhc_users SET email = ?, username = ?, password_hash = ?, family_role = 'child' WHERE id = ?")
                ->execute([$login['email'], $login['username'], $login['password_hash'], $childId]);
            $pdo->prepare(
                'UPDATE fhc_family_members
                 SET managed = 0, age_confirmed_13_plus = 1, age_confirmed_at = UTC_TIMESTAMP(), age_confirmed_by_user_id = ?
                 WHERE family_id = ? AND user_id = ?'
            )->execute([$userId, $m['family_id'], $childId]);
            $pdo->commit();
        } catch (Throwable) {
            $pdo->rollBack();
            fhc_json(500, ['ok' => false, 'message' => 'Could not set up the login.']);
        }
        fhc_json(200, ['ok' => true, 'username' => $login['username'], 'email' => $login['email']]);
    }

    // An adult sets a new password for a child who has a login, and signs them out everywhere.
    if ($method === 'POST' && preg_match('#^/api/family/members/([a-f0-9]+)/password$#i', $path, $matches)) {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null || !$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can reset a child\'s password.']);
        $childId = $matches[1];
        if (!$findChild((string)$m['family_id'], $childId, 'AND managed = 0')) {
            fhc_json(404, ['ok' => false, 'message' => 'Child with a login not found in this family.']);
        }
        $body = fhc_read_json_body();
        $password = (string)($body['password'] ?? '');
        if (strlen($password) < 8) fhc_json(400, ['ok' => false, 'message' => 'The password must be at least 8 characters.']);
        $pdo->beginTransaction();
        try {
            $pdo->prepare('UPDATE fhc_users SET password_hash = ? WHERE id = ?')->execute([password_hash($password, PASSWORD_DEFAULT), $childId]);
            $pdo->prepare('DELETE FROM fhc_sessions WHERE user_id = ?')->execute([$childId]);
            $pdo->commit();
        } catch (Throwable) {
            $pdo->rollBack();
            fhc_json(500, ['ok' => false, 'message' => 'Could not reset the password.']);
        }
        fhc_json(200, ['ok' => true]);
    }

    // An adult settles the age check for a child login made before the 13+ rule:
    // confirm they are 13 or older (keeps the login), or record that they are
    // under 13, which turns the account into a managed profile with no login.
    // An adult moves a member with a login between adult and child. The owner
    // and the adult themselves are left alone so a family always keeps an adult.
    // An adult switches a child's location sharing on or off. Off also removes
    // the child's last shared location from the map.
    if ($method === 'POST' && preg_match('#^/api/family/members/([a-f0-9]+)/location-sharing$#i', $path, $matches)) {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null || !$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can change location sharing.']);
        $enabled = (fhc_read_json_body()['enabled'] ?? null);
        if (!is_bool($enabled)) fhc_json(400, ['ok' => false, 'message' => 'Say whether sharing is on or off.']);
        $find = $pdo->prepare("SELECT 1 FROM fhc_family_members WHERE family_id = ? AND user_id = ? AND role = 'child' AND managed = 0 AND status = 'active'");
        $find->execute([$m['family_id'], $matches[1]]);
        if (!$find->fetchColumn()) fhc_json(404, ['ok' => false, 'message' => 'Child with a login not found in this family.']);
        $pdo->prepare('UPDATE fhc_family_members SET location_sharing = ? WHERE family_id = ? AND user_id = ?')
            ->execute([$enabled ? 1 : 0, $m['family_id'], $matches[1]]);
        if (!$enabled) {
            $pdo->prepare('DELETE FROM fhc_family_locations WHERE family_id = ? AND user_id = ?')->execute([$m['family_id'], $matches[1]]);
        }
        fhc_json(200, ['ok' => true, 'enabled' => $enabled]);
    }

    if ($method === 'POST' && preg_match('#^/api/family/members/([a-f0-9]+)/role$#i', $path, $matches)) {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null || !$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can change a member\'s role.']);
        $targetUserId = $matches[1];
        $body = fhc_read_json_body();
        $newRole = (string)($body['role'] ?? '');
        if ($newRole !== 'adult' && $newRole !== 'child') fhc_json(400, ['ok' => false, 'message' => 'Choose adult or child.']);
        if ($targetUserId === $userId) fhc_json(400, ['ok' => false, 'message' => 'Ask another adult to change your own role.']);
        $find = $pdo->prepare("SELECT role, managed FROM fhc_family_members WHERE family_id = ? AND user_id = ? AND status = 'active'");
        $find->execute([$m['family_id'], $targetUserId]);
        $target = $find->fetch();
        if (!$target) fhc_json(404, ['ok' => false, 'message' => 'Member not found in this family.']);
        if ($target['role'] === 'owner') fhc_json(400, ['ok' => false, 'message' => 'The family\'s creator is always an adult.']);
        if ((int)$target['managed'] === 1) fhc_json(400, ['ok' => false, 'message' => 'A child profile without a login stays a child.']);
        if ($newRole === 'child' && ($body['confirmed13'] ?? false) !== true) {
            fhc_json(400, ['ok' => false, 'message' => 'Confirm this person is 13 or older before giving them a child login.']);
        }
        $pdo->beginTransaction();
        try {
            if ($newRole === 'child') {
                $pdo->prepare(
                    "UPDATE fhc_family_members SET role = 'child', age_confirmed_13_plus = 1, age_confirmed_at = UTC_TIMESTAMP(), age_confirmed_by_user_id = ?
                     WHERE family_id = ? AND user_id = ?"
                )->execute([$userId, $m['family_id'], $targetUserId]);
            } else {
                $pdo->prepare("UPDATE fhc_family_members SET role = 'adult' WHERE family_id = ? AND user_id = ?")
                    ->execute([$m['family_id'], $targetUserId]);
            }
            $pdo->prepare('UPDATE fhc_users SET family_role = ? WHERE id = ?')->execute([$newRole, $targetUserId]);
            $pdo->commit();
        } catch (Throwable) {
            $pdo->rollBack();
            fhc_json(500, ['ok' => false, 'message' => 'Could not change the role.']);
        }
        fhc_json(200, ['ok' => true, 'role' => $newRole]);
    }

    // --- Family Announcements. Adults post from Family Chat; every member sees
    // them on Home until an adult clears them; a child must confirm each one.
    if ($method === 'GET' && $path === '/api/family/announcements') {
        $m = $getActiveMembership();
        if ($m === null) fhc_json(200, ['ok' => true, 'announcements' => []]);
        $isAdult = $isAdultRole((string)$m['role']);
        $stmt = $pdo->prepare(
            'SELECT a.id, a.body, a.created_at, a.author_user_id, au.display_name AS author_name,
                    EXISTS (SELECT 1 FROM fhc_family_announcement_acks k WHERE k.announcement_id = a.id AND k.user_id = ?) AS acked_by_me
             FROM fhc_family_announcements a
             LEFT JOIN fhc_family_members au ON au.family_id = a.family_id AND au.user_id = a.author_user_id
             WHERE a.family_id = ? AND a.cleared_at IS NULL
             ORDER BY a.created_at DESC'
        );
        $stmt->execute([$userId, $m['family_id']]);
        $rows = [];
        foreach ($stmt->fetchAll() as $r) {
            $row = [
                'id' => $r['id'], 'body' => $r['body'], 'created_at' => $r['created_at'],
                'author_name' => $r['author_name'] ?? 'An adult', 'acked_by_me' => (bool)$r['acked_by_me'],
            ];
            if ($isAdult) {
                // Adults see which children have confirmed.
                $acks = $pdo->prepare(
                    "SELECT fm.user_id, fm.display_name, k.acked_at
                     FROM fhc_family_members fm
                     LEFT JOIN fhc_family_announcement_acks k ON k.announcement_id = ? AND k.user_id = fm.user_id
                     WHERE fm.family_id = ? AND fm.status = 'active' AND fm.role = 'child' AND fm.managed = 0
                     ORDER BY fm.display_name"
                );
                $acks->execute([$r['id'], $m['family_id']]);
                $row['children'] = array_map(fn($c) => [
                    'user_id' => $c['user_id'], 'display_name' => $c['display_name'], 'acked_at' => $c['acked_at'],
                ], $acks->fetchAll());
            }
            $rows[] = $row;
        }
        fhc_json(200, ['ok' => true, 'announcements' => $rows]);
    }

    if ($method === 'POST' && $path === '/api/family/announcements') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null || !$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can send a family announcement.']);
        $text = trim((string)(fhc_read_json_body()['body'] ?? ''));
        if ($text === '') fhc_json(400, ['ok' => false, 'message' => 'Write the announcement first.']);
        if (mb_strlen($text) > 1000) fhc_json(400, ['ok' => false, 'message' => 'Keep an announcement under 1,000 characters.']);
        $id = bin2hex(random_bytes(16));
        $pdo->prepare('INSERT INTO fhc_family_announcements (id, family_id, author_user_id, body) VALUES (?, ?, ?, ?)')
            ->execute([$id, $m['family_id'], $userId, $text]);
        fhc_json(200, ['ok' => true, 'id' => $id]);
    }

    if ($method === 'POST' && preg_match('#^/api/family/announcements/([a-f0-9]+)/(ack|clear)$#i', $path, $matches)) {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(404, ['ok' => false, 'message' => 'Announcement not found.']);
        $find = $pdo->prepare('SELECT id FROM fhc_family_announcements WHERE id = ? AND family_id = ? AND cleared_at IS NULL');
        $find->execute([$matches[1], $m['family_id']]);
        if (!$find->fetchColumn()) fhc_json(404, ['ok' => false, 'message' => 'Announcement not found.']);
        if ($matches[2] === 'ack') {
            $pdo->prepare('INSERT IGNORE INTO fhc_family_announcement_acks (announcement_id, user_id) VALUES (?, ?)')
                ->execute([$matches[1], $userId]);
            fhc_json(200, ['ok' => true]);
        }
        if (!$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can clear an announcement.']);
        $pdo->prepare('UPDATE fhc_family_announcements SET cleared_at = UTC_TIMESTAMP(), cleared_by_user_id = ? WHERE id = ?')
            ->execute([$userId, $matches[1]]);
        fhc_json(200, ['ok' => true]);
    }

    if ($method === 'POST' && preg_match('#^/api/family/members/([a-f0-9]+)/age$#i', $path, $matches)) {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null || !$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can confirm a child\'s age.']);
        $targetUserId = $matches[1];
        $body = fhc_read_json_body();
        $decision = (string)($body['decision'] ?? '');
        if ($decision !== '13_plus' && $decision !== 'under_13') {
            fhc_json(400, ['ok' => false, 'message' => 'Choose whether the child is 13 or older, or under 13.']);
        }
        $find = $pdo->prepare(
            "SELECT 1 FROM fhc_family_members
             WHERE family_id = ? AND user_id = ? AND role = 'child' AND managed = 0 AND status = 'active'"
        );
        $find->execute([$m['family_id'], $targetUserId]);
        if (!$find->fetchColumn()) fhc_json(404, ['ok' => false, 'message' => 'Child with a login not found in this family.']);

        if ($decision === '13_plus') {
            $pdo->prepare(
                "UPDATE fhc_family_members
                 SET age_confirmed_13_plus = 1, age_confirmed_at = UTC_TIMESTAMP(), age_confirmed_by_user_id = ?
                 WHERE family_id = ? AND user_id = ?"
            )->execute([$userId, $m['family_id'], $targetUserId]);
            fhc_json(200, ['ok' => true, 'decision' => '13_plus']);
        }

        // Under 13: only an account that belongs to this family alone can be turned into a profile.
        $other = $pdo->prepare('SELECT 1 FROM fhc_family_members WHERE user_id = ? AND family_id <> ? AND status = \'active\'');
        $other->execute([$targetUserId, $m['family_id']]);
        if ($other->fetchColumn()) {
            fhc_json(409, ['ok' => false, 'message' => 'This account is in another family too. Remove it from the family instead.']);
        }
        $pdo->beginTransaction();
        try {
            $pdo->prepare("UPDATE fhc_users SET email = NULL, username = NULL, password_hash = NULL, family_role = 'child' WHERE id = ?")
                ->execute([$targetUserId]);
            $pdo->prepare('UPDATE fhc_family_members SET managed = 1, age_confirmed_13_plus = 0 WHERE family_id = ? AND user_id = ?')
                ->execute([$m['family_id'], $targetUserId]);
            $pdo->prepare('DELETE FROM fhc_sessions WHERE user_id = ?')->execute([$targetUserId]);
            $pdo->commit();
        } catch (Throwable) {
            $pdo->rollBack();
            fhc_json(500, ['ok' => false, 'message' => 'Could not update the child\'s account.']);
        }
        fhc_json(200, ['ok' => true, 'decision' => 'under_13']);
    }

    if ($method === 'DELETE' && preg_match('#^/api/family/members/([a-f0-9]+)$#i', $path, $matches)) {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null || !$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Forbidden.']);
        $targetUserId = $matches[1];
        if ($targetUserId === $userId) fhc_json(400, ['ok' => false, 'message' => 'You cannot remove yourself.']);

        // A managed child (under 13, no login) exists only inside this family:
        // delete the profile and its data instead of leaving an fhc_users row behind.
        $managedStmt = $pdo->prepare(
            "SELECT 1 FROM fhc_family_members m
             INNER JOIN fhc_users u ON u.id = m.user_id
             WHERE m.family_id = ? AND m.user_id = ? AND m.managed = 1
               AND u.email IS NULL AND u.password_hash IS NULL
               AND NOT EXISTS (SELECT 1 FROM fhc_family_members o WHERE o.user_id = m.user_id AND o.family_id <> m.family_id)"
        );
        $managedStmt->execute([$m['family_id'], $targetUserId]);
        if ($managedStmt->fetchColumn()) {
            $pdo->beginTransaction();
            try {
                foreach ([
                    "DELETE FROM fhc_health_logs WHERE family_id = ? AND member_id = ?",
                    "DELETE FROM fhc_medications WHERE family_id = ? AND member_id = ?",
                    "UPDATE fhc_chores SET assigned_to = NULL WHERE family_id = ? AND assigned_to = ?",
                    // Set when a child login that accepted an invite was later turned into a managed profile.
                    "UPDATE fhc_family_invites SET used_by_user_id = NULL WHERE family_id = ? AND used_by_user_id = ?",
                    "DELETE FROM fhc_family_members WHERE family_id = ? AND user_id = ?",
                ] as $sql) {
                    $pdo->prepare($sql)->execute([$m['family_id'], $targetUserId]);
                }
                // Ledger entries, sessions and locations cascade from fhc_users.
                $pdo->prepare("DELETE FROM fhc_users WHERE id = ?")->execute([$targetUserId]);
                $pdo->commit();
                fhc_json(200, ['ok' => true, 'deleted' => true]);
            } catch (Throwable) {
                $pdo->rollBack();
                // Fall through to the soft removal below so the member is still removed.
            }
        }

        $pdo->prepare("UPDATE fhc_family_members SET status = 'removed', removed_at = UTC_TIMESTAMP() WHERE family_id = ? AND user_id = ?")
            ->execute([$m['family_id'], $targetUserId]);
        fhc_json(200, ['ok' => true]);
    }

    if ($method === 'GET' && $path === '/api/family/locations') {
        $m = $getActiveMembership();
        if ($m === null) {
            fhc_json(200, ['ok' => true, 'locations' => []]);
        }
        $stmt = $pdo->prepare(
            "SELECT l.user_id, l.latitude, l.longitude, l.accuracy_m, l.label, l.sharing_enabled, l.updated_at,
                    m.display_name, m.role, u.avatar_url
             FROM fhc_family_locations l
             INNER JOIN fhc_family_members m ON m.family_id = l.family_id AND m.user_id = l.user_id AND m.status = 'active'
             INNER JOIN fhc_users u ON u.id = l.user_id
             WHERE l.family_id = ? AND l.sharing_enabled = 1
             ORDER BY l.updated_at DESC"
        );
        $stmt->execute([$m['family_id']]);
        $locations = array_map(static function (array $row): array {
            return [
                'user_id' => $row['user_id'],
                'display_name' => $row['display_name'] !== '' ? $row['display_name'] : 'Family Member',
                'role' => $row['role'] === 'child' ? 'child' : 'adult',
                'avatar_url' => (string)($row['avatar_url'] ?? ''),
                'latitude' => (float)$row['latitude'],
                'longitude' => (float)$row['longitude'],
                'accuracy_m' => $row['accuracy_m'] !== null ? (int)$row['accuracy_m'] : null,
                'label' => (string)$row['label'],
                'updated_at' => $row['updated_at'],
            ];
        }, $stmt->fetchAll());
        fhc_json(200, ['ok' => true, 'locations' => $locations]);
    }

    if ($method === 'POST' && $path === '/api/family/locations') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(400, ['ok' => false, 'message' => 'Create or join a family first.']);
        // A child's location is shared only when an adult has switched it on.
        if (!$isAdultRole((string)$m['role']) && !(int)$m['location_sharing']) {
            fhc_json(403, ['ok' => false, 'message' => 'An adult has not turned on location sharing for you.']);
        }
        $body = fhc_read_json_body();
        $lat = isset($body['latitude']) ? (float)$body['latitude'] : null;
        $lng = isset($body['longitude']) ? (float)$body['longitude'] : null;
        if ($lat === null || $lng === null || $lat < -90 || $lat > 90 || $lng < -180 || $lng > 180) {
            fhc_json(400, ['ok' => false, 'message' => 'Valid latitude and longitude are required.']);
        }
        $accuracy = isset($body['accuracy_m']) && is_numeric($body['accuracy_m']) ? max(0, (int)round((float)$body['accuracy_m'])) : null;
        $label = mb_substr(trim((string)($body['label'] ?? '')), 0, 120);
        $pdo->prepare(
            'INSERT INTO fhc_family_locations (family_id, user_id, latitude, longitude, accuracy_m, label, sharing_enabled, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 1, UTC_TIMESTAMP())
             ON DUPLICATE KEY UPDATE
               latitude = VALUES(latitude),
               longitude = VALUES(longitude),
               accuracy_m = VALUES(accuracy_m),
               label = VALUES(label),
               sharing_enabled = 1,
               updated_at = UTC_TIMESTAMP()'
        )->execute([$m['family_id'], $userId, $lat, $lng, $accuracy, $label]);
        fhc_json(200, ['ok' => true]);
    }

    if ($method === 'DELETE' && $path === '/api/family/locations') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(200, ['ok' => true]);
        // Parents decide whether a child's location is shared, not the child.
        if (!$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only an adult can stop sharing a child\'s location.']);
        $pdo->prepare('DELETE FROM fhc_family_locations WHERE family_id = ? AND user_id = ?')
            ->execute([$m['family_id'], $userId]);
        fhc_json(200, ['ok' => true]);
    }

    if ($method === 'GET' && $path === '/api/family/allowance') {
        $m = $getActiveMembership();
        if ($m === null) {
            fhc_json(200, ['ok' => true, 'balances' => [], 'entries' => []]);
        }
        $familyId = (string)$m['family_id'];

        $balStmt = $pdo->prepare(
            "SELECT m.user_id, m.display_name, m.role, u.avatar_url,
                    COALESCE(SUM(l.amount_cents), 0) AS balance_cents,
                    COALESCE(SUM(CASE WHEN l.amount_cents > 0 THEN l.amount_cents ELSE 0 END), 0) AS total_earned_cents,
                    COALESCE(SUM(CASE WHEN l.amount_cents < 0 THEN -l.amount_cents ELSE 0 END), 0) AS total_spent_cents
             FROM fhc_family_members m
             INNER JOIN fhc_users u ON u.id = m.user_id
             LEFT JOIN fhc_allowance_ledger l ON l.family_id = m.family_id AND l.member_user_id = m.user_id
             WHERE m.family_id = ? AND m.status = 'active' AND m.role = 'child'
             GROUP BY m.user_id, m.display_name, m.role, u.avatar_url
             ORDER BY m.joined_at ASC"
        );
        $balStmt->execute([$familyId]);
        $balances = array_map(static function (array $row): array {
            return [
                'user_id' => $row['user_id'],
                'display_name' => $row['display_name'] !== '' ? $row['display_name'] : 'Child',
                'role' => 'child',
                'avatar_url' => (string)($row['avatar_url'] ?? ''),
                'balance_cents' => (int)$row['balance_cents'],
                'total_earned_cents' => (int)$row['total_earned_cents'],
                'total_spent_cents' => (int)$row['total_spent_cents'],
            ];
        }, $balStmt->fetchAll());

        $entriesStmt = $pdo->prepare(
            "SELECT l.id, l.member_user_id, l.chore_id, l.entry_type, l.amount_cents, l.note, l.created_at,
                    m.display_name AS member_name
             FROM fhc_allowance_ledger l
             LEFT JOIN fhc_family_members m ON m.family_id = l.family_id AND m.user_id = l.member_user_id
             WHERE l.family_id = ?
             ORDER BY l.created_at DESC
             LIMIT 50"
        );
        $entriesStmt->execute([$familyId]);
        $entries = array_map(static function (array $e): array {
            $e['amount_cents'] = (int)$e['amount_cents'];
            $e['member_name'] = $e['member_name'] ?: 'Family Member';
            return $e;
        }, $entriesStmt->fetchAll());

        fhc_json(200, ['ok' => true, 'balances' => $balances, 'entries' => $entries]);
    }

    if ($method === 'POST' && $path === '/api/family/allowance/entry') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(400, ['ok' => false, 'message' => 'Create or join a family first.']);
        if (!$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can load or pay out allowance.']);
        $body = fhc_read_json_body();
        $memberUserId = trim((string)($body['memberUserId'] ?? ''));
        $entryType = (string)($body['entryType'] ?? 'parent_deposit');
        $amountCents = (int)($body['amountCents'] ?? 0);
        $note = mb_substr(trim((string)($body['note'] ?? '')), 0, 200);

        if (!in_array($entryType, ['parent_deposit', 'payout', 'chore_credit', 'adjustment'], true)) {
            fhc_json(400, ['ok' => false, 'message' => 'Invalid entry type.']);
        }
        if ($memberUserId === '' || $amountCents === 0 || abs($amountCents) > 10000000) {
            fhc_json(400, ['ok' => false, 'message' => 'Select a family member and enter a valid amount.']);
        }
        if ($entryType === 'payout' && $amountCents > 0) {
            $amountCents = -$amountCents;
        }
        if (($entryType === 'parent_deposit' || $entryType === 'chore_credit') && $amountCents < 0) {
            $amountCents = abs($amountCents);
        }

        // Verify target member belongs to this family
        $chk = $pdo->prepare("SELECT user_id FROM fhc_family_members WHERE family_id = ? AND user_id = ? AND status = 'active' LIMIT 1");
        $chk->execute([$m['family_id'], $memberUserId]);
        if (!$chk->fetch()) {
            fhc_json(404, ['ok' => false, 'message' => 'Family member not found.']);
        }

        $id = bin2hex(random_bytes(16));
        $pdo->prepare(
            'INSERT INTO fhc_allowance_ledger (id, family_id, member_user_id, created_by_user_id, entry_type, amount_cents, note)
             VALUES (?, ?, ?, ?, ?, ?, ?)'
        )->execute([$id, $m['family_id'], $memberUserId, $userId, $entryType, $amountCents, $note]);
        fhc_json(201, ['ok' => true, 'id' => $id]);
    }

    // --- Family Bank: balances from the allowance ledger, plus loans and goals.
    // A child sees only their own money; an adult sees the whole family's.
    if ($method === 'GET' && $path === '/api/family/bank') {
        $m = $getActiveMembership();
        if ($m === null) fhc_json(200, ['ok' => true, 'entries' => [], 'balances' => [], 'goals' => [], 'loans' => []]);
        $familyId = (string)$m['family_id'];
        $adult = $isAdultRole((string)$m['role']);
        $only = $adult ? '' : ' AND %s = ?';
        $args = $adult ? [$familyId] : [$familyId, $userId];
        $kinds = ['chore_credit' => 'reward', 'parent_deposit' => 'deposit', 'payout' => 'withdrawal'];

        $stmt = $pdo->prepare('SELECT id, member_user_id, entry_type, amount_cents, note, created_at FROM fhc_allowance_ledger
             WHERE family_id = ?' . sprintf($only, 'member_user_id') . ' ORDER BY created_at DESC LIMIT 50');
        $stmt->execute($args);
        $entries = array_map(static fn(array $e): array => [
            'id' => $e['id'],
            'member_id' => $e['member_user_id'],
            'amount_cents' => (int)$e['amount_cents'],
            'kind' => $kinds[$e['entry_type']] ?? $e['entry_type'],
            'note' => $e['note'] !== '' ? $e['note'] : null,
            'created_at' => $e['created_at'],
        ], $stmt->fetchAll());

        $stmt = $pdo->prepare('SELECT member_user_id, SUM(amount_cents) AS balance_cents FROM fhc_allowance_ledger
             WHERE family_id = ?' . sprintf($only, 'member_user_id') . ' GROUP BY member_user_id');
        $stmt->execute($args);
        $balances = array_map(static fn(array $b): array => [
            'member_id' => $b['member_user_id'],
            'balance_cents' => (int)$b['balance_cents'],
        ], $stmt->fetchAll());

        $stmt = $pdo->prepare('SELECT id, member_user_id, title, target_cents FROM fhc_savings_goals
             WHERE family_id = ?' . sprintf($only, 'member_user_id'));
        $stmt->execute($args);
        $goals = array_map(static fn(array $g): array => [
            'id' => $g['id'],
            'member_id' => $g['member_user_id'],
            'title' => $g['title'],
            'target_cents' => (int)$g['target_cents'],
        ], $stmt->fetchAll());

        $stmt = $pdo->prepare('SELECT r.id, r.borrower_user_id, r.amount_cents, r.purpose, r.status, r.created_at,
                    (SELECT COALESCE(-SUM(l.amount_cents), 0) FROM fhc_allowance_ledger l WHERE l.repayment_of_loan_id = r.id) AS repaid_cents
             FROM fhc_loan_requests r
             WHERE r.family_id = ?' . sprintf($only, 'r.borrower_user_id') . ' ORDER BY r.created_at DESC LIMIT 100');
        $stmt->execute($args);
        $loans = array_map(static fn(array $l): array => [
            'id' => $l['id'],
            'borrower_id' => $l['borrower_user_id'],
            'amount_cents' => (int)$l['amount_cents'],
            'repaid_cents' => (int)$l['repaid_cents'],
            'purpose' => $l['purpose'],
            'status' => $l['status'],
            'created_at' => $l['created_at'],
        ], $stmt->fetchAll());

        fhc_json(200, ['ok' => true, 'entries' => $entries, 'balances' => $balances, 'goals' => $goals, 'loans' => $loans]);
    }

    if ($method === 'POST' && $path === '/api/family/bank/loans') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(400, ['ok' => false, 'message' => 'Create or join a family first.']);
        $body = fhc_read_json_body();
        $amountCents = (int)($body['amountCents'] ?? 0);
        $purpose = trim((string)($body['purpose'] ?? ''));
        if ($amountCents <= 0 || $amountCents > 1000000) {
            fhc_json(400, ['ok' => false, 'message' => 'Enter an amount between $0.01 and $10,000.']);
        }
        if ($purpose === '' || mb_strlen($purpose) > 500) {
            fhc_json(400, ['ok' => false, 'message' => 'Describe what the money is for (up to 500 characters).']);
        }
        $pending = $pdo->prepare("SELECT COUNT(*) FROM fhc_loan_requests WHERE family_id = ? AND borrower_user_id = ? AND status = 'pending'");
        $pending->execute([$m['family_id'], $userId]);
        if ((int)$pending->fetchColumn() >= 5) {
            fhc_json(429, ['ok' => false, 'message' => 'You already have 5 requests waiting. Wait for an answer first.']);
        }
        $id = bin2hex(random_bytes(16));
        $pdo->prepare('INSERT INTO fhc_loan_requests (id, family_id, borrower_user_id, amount_cents, purpose) VALUES (?, ?, ?, ?, ?)')
            ->execute([$id, $m['family_id'], $userId, $amountCents, $purpose]);
        fhc_json(201, ['ok' => true, 'id' => $id]);
    }

    if ($method === 'POST' && preg_match('#^/api/family/bank/loans/([a-f0-9]+)/(decide|withdraw)$#i', $path, $matches)) {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(404, ['ok' => false, 'message' => 'Loan request not found.']);
        $deciding = strtolower($matches[2]) === 'decide';
        if ($deciding && !$isAdultRole((string)$m['role'])) {
            fhc_json(403, ['ok' => false, 'message' => 'Only an adult can approve or decline a loan.']);
        }
        $body = fhc_read_json_body();
        $approve = $deciding && !empty($body['approve']);

        $pdo->beginTransaction();
        try {
            $stmt = $pdo->prepare('SELECT id, borrower_user_id, amount_cents, purpose, status FROM fhc_loan_requests WHERE id = ? AND family_id = ? FOR UPDATE');
            $stmt->execute([$matches[1], $m['family_id']]);
            $loan = $stmt->fetch();
            if (!$loan || (!$deciding && $loan['borrower_user_id'] !== $userId)) {
                $pdo->rollBack();
                fhc_json(404, ['ok' => false, 'message' => 'Loan request not found.']);
            }
            if ($loan['status'] !== 'pending') {
                $pdo->rollBack();
                fhc_json(409, ['ok' => false, 'message' => 'This loan request has already been decided.']);
            }
            $status = $deciding ? ($approve ? 'approved' : 'declined') : 'withdrawn';
            $pdo->prepare('UPDATE fhc_loan_requests SET status = ?, decided_by_user_id = ?, decided_at = UTC_TIMESTAMP() WHERE id = ?')
                ->execute([$status, $deciding ? $userId : null, $loan['id']]);
            if ($approve) {
                $pdo->prepare(
                    "INSERT INTO fhc_allowance_ledger (id, family_id, member_user_id, created_by_user_id, loan_id, entry_type, amount_cents, note)
                     VALUES (?, ?, ?, ?, ?, 'loan_disbursement', ?, ?)"
                )->execute([bin2hex(random_bytes(16)), $m['family_id'], $loan['borrower_user_id'], $userId, $loan['id'],
                    (int)$loan['amount_cents'], mb_substr((string)$loan['purpose'], 0, 200)]);
            }
            $pdo->commit();
        } catch (Throwable) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            fhc_json(500, ['ok' => false, 'message' => 'Could not update the loan request.']);
        }
        fhc_json(200, ['ok' => true, 'status' => $status]);
    }

    if ($method === 'POST' && preg_match('#^/api/family/bank/loans/([a-f0-9]+)/repay$#i', $path, $matches)) {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(404, ['ok' => false, 'message' => 'Loan not found.']);
        $amountCents = (int)(fhc_read_json_body()['amountCents'] ?? 0);
        if ($amountCents <= 0) fhc_json(400, ['ok' => false, 'message' => 'Enter an amount above $0.']);
        $pdo->beginTransaction();
        try {
            $stmt = $pdo->prepare('SELECT id, borrower_user_id, amount_cents, status FROM fhc_loan_requests WHERE id = ? AND family_id = ? FOR UPDATE');
            $stmt->execute([$matches[1], $m['family_id']]);
            $loan = $stmt->fetch();
            // The borrower, or any family adult, records a repayment.
            if (!$loan || ($loan['borrower_user_id'] !== $userId && !$isAdultRole((string)$m['role']))) {
                $pdo->rollBack();
                fhc_json(404, ['ok' => false, 'message' => 'Loan not found.']);
            }
            if ($loan['status'] !== 'approved') {
                $pdo->rollBack();
                fhc_json(409, ['ok' => false, 'message' => $loan['status'] === 'repaid' ? 'This loan is already repaid.' : 'Only an approved loan can be repaid.']);
            }
            $paid = $pdo->prepare('SELECT COALESCE(-SUM(amount_cents), 0) FROM fhc_allowance_ledger WHERE repayment_of_loan_id = ?');
            $paid->execute([$loan['id']]);
            $owed = (int)$loan['amount_cents'] - (int)$paid->fetchColumn();
            if ($amountCents > $owed) {
                $pdo->rollBack();
                fhc_json(400, ['ok' => false, 'message' => 'That is more than is still owed ($' . number_format($owed / 100, 2) . ').']);
            }
            $bal = $pdo->prepare('SELECT COALESCE(SUM(amount_cents), 0) FROM fhc_allowance_ledger WHERE family_id = ? AND member_user_id = ?');
            $bal->execute([$m['family_id'], $loan['borrower_user_id']]);
            if ((int)$bal->fetchColumn() < $amountCents) {
                $pdo->rollBack();
                fhc_json(400, ['ok' => false, 'message' => 'There is not enough in the wallet to repay that much.']);
            }
            $pdo->prepare(
                "INSERT INTO fhc_allowance_ledger (id, family_id, member_user_id, created_by_user_id, repayment_of_loan_id, entry_type, amount_cents, note)
                 VALUES (?, ?, ?, ?, ?, 'loan_repayment', ?, 'Loan repayment')"
            )->execute([bin2hex(random_bytes(16)), $m['family_id'], $loan['borrower_user_id'], $userId, $loan['id'], -$amountCents]);
            if ($amountCents === $owed) {
                $pdo->prepare("UPDATE fhc_loan_requests SET status = 'repaid' WHERE id = ?")->execute([$loan['id']]);
            }
            $pdo->commit();
        } catch (Throwable) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            fhc_json(500, ['ok' => false, 'message' => 'Could not record the repayment.']);
        }
        fhc_json(200, ['ok' => true, 'owed_cents' => $owed - $amountCents]);
    }

    if ($method === 'POST' && $path === '/api/family/bank/goal') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(400, ['ok' => false, 'message' => 'Create or join a family first.']);
        $body = fhc_read_json_body();
        $title = trim((string)($body['title'] ?? ''));
        $targetCents = (int)($body['targetCents'] ?? 0);
        if ($title === '' || mb_strlen($title) > 80) fhc_json(400, ['ok' => false, 'message' => 'Name your goal (up to 80 characters).']);
        if ($targetCents <= 0 || $targetCents > 10000000) fhc_json(400, ['ok' => false, 'message' => 'Enter a goal amount above $0.']);
        $pdo->prepare(
            'INSERT INTO fhc_savings_goals (id, family_id, member_user_id, title, target_cents) VALUES (?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE title = VALUES(title), target_cents = VALUES(target_cents)'
        )->execute([bin2hex(random_bytes(16)), $m['family_id'], $userId, $title, $targetCents]);
        fhc_json(200, ['ok' => true]);
    }

    // --- Accountability sessions (docs/SPEC-ACCOUNTABILITY-REFRAME-2026-09-18.md).
    // The whole family sees which questions are open and who is in them; what
    // was said stays with the participants, and only once everyone is heard.
    $sessionState = static function (string $sessionId) use ($pdo): array {
        $stmt = $pdo->prepare('SELECT p.user_id, a.user_id IS NOT NULL AS heard FROM fhc_session_participants p
             LEFT JOIN fhc_session_accounts a ON a.session_id = p.session_id AND a.user_id = p.user_id WHERE p.session_id = ?');
        $stmt->execute([$sessionId]);
        $ids = []; $all = true;
        foreach ($stmt->fetchAll() as $row) { $ids[] = $row['user_id']; $all = $all && (bool)$row['heard']; }
        return ['ids' => $ids, 'everyone_heard' => $all && $ids !== []];
    };
    $findSession = static function (string $sessionId, string $familyId) use ($pdo): ?array {
        $stmt = $pdo->prepare('SELECT id, status FROM fhc_accountability_sessions WHERE id = ? AND family_id = ?');
        $stmt->execute([$sessionId, $familyId]);
        return $stmt->fetch() ?: null;
    };

    if ($method === 'GET' && $path === '/api/family/accountability') {
        $m = $getActiveMembership();
        if ($m === null) fhc_json(200, ['ok' => true, 'sessions' => []]);
        $stmt = $pdo->prepare('SELECT id, door, topic, status, opened_at, closed_at, common_ground FROM fhc_accountability_sessions
             WHERE family_id = ? ORDER BY opened_at DESC LIMIT 100');
        $stmt->execute([$m['family_id']]);
        $sessions = [];
        foreach ($stmt->fetchAll() as $s) {
            $state = $sessionState($s['id']);
            $isParticipant = in_array($userId, $state['ids'], true);
            $acc = $pdo->prepare('SELECT user_id, body, created_at FROM fhc_session_accounts WHERE session_id = ?'
                . ($isParticipant && $state['everyone_heard'] ? '' : ' AND user_id = ?') . ' ORDER BY created_at');
            $acc->execute($isParticipant && $state['everyone_heard'] ? [$s['id']] : [$s['id'], $userId]);
            $s['common_ground'] = $s['common_ground'] !== '' ? $s['common_ground'] : null;
            $s['participant_ids'] = $state['ids'];
            $s['everyone_heard'] = $state['everyone_heard'];
            $s['accounts'] = $acc->fetchAll();
            $sessions[] = $s;
        }
        fhc_json(200, ['ok' => true, 'sessions' => $sessions]);
    }

    if ($method === 'POST' && $path === '/api/family/accountability') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(400, ['ok' => false, 'message' => 'Create or join a family first.']);
        $body = fhc_read_json_body();
        $door = (string)($body['door'] ?? '');
        $topic = trim((string)($body['topic'] ?? ''));
        if (!in_array($door, ['support', 'accountability'], true)) fhc_json(400, ['ok' => false, 'message' => 'Choose Support or Accountability.']);
        if ($topic === '' || mb_strlen($topic) > 200) fhc_json(400, ['ok' => false, 'message' => 'Say what the question is about (up to 200 characters).']);
        // The opener is always a participant: no one opens a question they stand outside of.
        $ids = array_values(array_unique(array_merge([$userId], array_map('strval', (array)($body['participantIds'] ?? [])))));
        if (count($ids) > 20) fhc_json(400, ['ok' => false, 'message' => 'Too many participants.']);
        $in = implode(',', array_fill(0, count($ids), '?'));
        $chk = $pdo->prepare("SELECT COUNT(*) FROM fhc_family_members WHERE family_id = ? AND status = 'active' AND user_id IN ($in)");
        $chk->execute(array_merge([$m['family_id']], $ids));
        if ((int)$chk->fetchColumn() !== count($ids)) fhc_json(400, ['ok' => false, 'message' => 'Every participant must be a member of this family.']);
        $id = bin2hex(random_bytes(16));
        $pdo->beginTransaction();
        try {
            $pdo->prepare('INSERT INTO fhc_accountability_sessions (id, family_id, door, topic, opened_by_user_id) VALUES (?, ?, ?, ?, ?)')
                ->execute([$id, $m['family_id'], $door, $topic, $userId]);
            $ins = $pdo->prepare('INSERT INTO fhc_session_participants (session_id, user_id) VALUES (?, ?)');
            foreach ($ids as $pid) $ins->execute([$id, $pid]);
            $pdo->commit();
        } catch (Throwable) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            fhc_json(500, ['ok' => false, 'message' => 'Could not open the question.']);
        }
        fhc_json(201, ['ok' => true, 'id' => $id]);
    }

    if ($method === 'POST' && preg_match('#^/api/family/accountability/([a-f0-9]+)/(account|close)$#i', $path, $matches)) {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        $found = $m === null ? null : $findSession($matches[1], (string)$m['family_id']);
        if ($found === null) fhc_json(404, ['ok' => false, 'message' => 'Question not found.']);
        $state = $sessionState($found['id']);
        if (!in_array($userId, $state['ids'], true)) fhc_json(403, ['ok' => false, 'message' => 'Only a participant can do that.']);
        if ($found['status'] !== 'open') fhc_json(409, ['ok' => false, 'message' => 'This question is already closed.']);
        $body = fhc_read_json_body();

        if (strtolower($matches[2]) === 'account') {
            $text = trim((string)($body['body'] ?? ''));
            if ($text === '' || mb_strlen($text) > 4000) fhc_json(400, ['ok' => false, 'message' => 'Write your account (up to 4000 characters).']);
            // An account can be revised until everyone has been heard; then it is fixed.
            if ($state['everyone_heard']) fhc_json(409, ['ok' => false, 'message' => 'Everyone has been heard; accounts can no longer change.']);
            $pdo->prepare('INSERT INTO fhc_session_accounts (session_id, user_id, body) VALUES (?, ?, ?)
                 ON DUPLICATE KEY UPDATE body = VALUES(body)')->execute([$found['id'], $userId, $text]);
            fhc_json(200, ['ok' => true]);
        }

        if (!$state['everyone_heard']) fhc_json(409, ['ok' => false, 'message' => 'Everyone must give their account before the question can close.']);
        $ground = mb_substr(trim((string)($body['commonGround'] ?? '')), 0, 2000);
        $upd = $pdo->prepare("UPDATE fhc_accountability_sessions SET status = 'closed', closed_by_user_id = ?, closed_at = UTC_TIMESTAMP(), common_ground = ?
             WHERE id = ? AND status = 'open'");
        $upd->execute([$userId, $ground, $found['id']]);
        if ($upd->rowCount() === 0) fhc_json(409, ['ok' => false, 'message' => 'This question is already closed.']);
        fhc_json(200, ['ok' => true]);
    }

    // --- Private family media. Files live outside the web root and are served
    // only to members of the family that owns them.
    $mediaTypes = [
        'image/jpeg' => ['photo', 'jpg'], 'image/png' => ['photo', 'png'], 'image/webp' => ['photo', 'webp'], 'image/gif' => ['photo', 'gif'],
        'audio/webm' => ['voice', 'webm'], 'video/webm' => ['voice', 'webm'], 'audio/ogg' => ['voice', 'ogg'], 'application/ogg' => ['voice', 'ogg'],
        'audio/mp4' => ['voice', 'm4a'], 'video/mp4' => ['voice', 'm4a'], 'audio/x-m4a' => ['voice', 'm4a'], 'audio/mpeg' => ['voice', 'mp3'],
    ];
    $mediaRoot = static function () use ($cfg): ?string {
        $root = (string)($cfg['storage']['private_media_root'] ?? '');
        return $root !== '' && is_dir($root) && is_writable($root) ? rtrim($root, '/\\') : null;
    };
    // Stores the uploaded file under <root>/<family_id>/ and records it; returns the media id.
    $storeUpload = static function (string $familyId, string $expectedKind) use ($pdo, $userId, $cfg, $mediaTypes, $mediaRoot): string {
        $root = class_exists('finfo') ? $mediaRoot() : null;
        if ($root === null) fhc_json(503, ['ok' => false, 'message' => 'Photo and voice storage is not set up on the server yet.']);
        $file = $_FILES['file'] ?? null;
        if (!is_array($file) || ($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || !is_uploaded_file((string)$file['tmp_name'])) {
            $tooBig = in_array($file['error'] ?? null, [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true);
            fhc_json($tooBig ? 413 : 400, ['ok' => false, 'message' => $tooBig ? 'That file is too large.' : 'Choose a file to upload.']);
        }
        $max = (int)($cfg['storage']['max_upload_bytes'] ?? 10 * 1024 * 1024);
        $size = (int)filesize((string)$file['tmp_name']);
        if ($size <= 0 || $size > $max) fhc_json(413, ['ok' => false, 'message' => 'That file is too large (limit ' . (int)round($max / 1048576) . ' MB).']);
        // Trust the file's contents, not the name or the browser's claim.
        $mime = (string)(new finfo(FILEINFO_MIME_TYPE))->file((string)$file['tmp_name']);
        if (!isset($mediaTypes[$mime]) || $mediaTypes[$mime][0] !== $expectedKind) {
            fhc_json(415, ['ok' => false, 'message' => $expectedKind === 'photo'
                ? 'That file type is not supported. Choose a JPEG, PNG, WebP, or GIF photo.'
                : 'That recording format is not supported.']);
        }
        $id = bin2hex(random_bytes(16));
        $name = $id . '.' . $mediaTypes[$mime][1];
        $dir = $root . DIRECTORY_SEPARATOR . $familyId;
        if (!is_dir($dir) && !mkdir($dir, 0750, true) && !is_dir($dir)) fhc_json(500, ['ok' => false, 'message' => 'Could not store the file.']);
        if (!move_uploaded_file((string)$file['tmp_name'], $dir . DIRECTORY_SEPARATOR . $name)) fhc_json(500, ['ok' => false, 'message' => 'Could not store the file.']);
        $pdo->prepare('INSERT INTO fhc_media (id, family_id, uploaded_by_user_id, mime_type, size_bytes, file_name) VALUES (?, ?, ?, ?, ?, ?)')
            ->execute([$id, $familyId, $userId, $mime, $size, $name]);
        return $id;
    };

    if ($method === 'GET' && preg_match('#^/api/family/media/([a-f0-9]{32})$#', $path, $matches)) {
        $m = $getActiveMembership();
        $stmt = $pdo->prepare('SELECT family_id, mime_type, file_name FROM fhc_media WHERE id = ? AND family_id = ?');
        $stmt->execute([$matches[1], $m['family_id'] ?? '']);
        $media = $stmt->fetch();
        $root = $mediaRoot();
        $file = $media && $root !== null ? $root . DIRECTORY_SEPARATOR . $media['family_id'] . DIRECTORY_SEPARATOR . $media['file_name'] : null;
        if ($file === null || !is_file($file)) fhc_json(404, ['ok' => false, 'message' => 'Not found.']);
        // Revalidate every time: a cached photo must never be replayed to the
        // next person signed in on a shared phone or computer. The ETag lets an
        // authorized request get a cheap 304 instead of the whole file.
        $etag = '"' . $matches[1] . '"';
        header('Cache-Control: private, no-cache');
        header('ETag: ' . $etag);
        header('Vary: Cookie');
        if (trim((string)($_SERVER['HTTP_IF_NONE_MATCH'] ?? '')) === $etag) {
            http_response_code(304);
            exit;
        }
        header('Content-Type: ' . $media['mime_type']);
        header('Content-Length: ' . filesize($file));
        header('Content-Disposition: inline');
        header("Content-Security-Policy: default-src 'none'; sandbox");
        readfile($file);
        exit;
    }

    // --- Creator Studio: photo stories, voice memos and polls for the family.
    if ($method === 'GET' && $path === '/api/family/creator') {
        $m = $getActiveMembership();
        if ($m === null) fhc_json(200, ['ok' => true, 'posts' => [], 'options' => [], 'votes' => [], 'likes' => []]);
        $fid = $m['family_id'];
        $q = static function (string $sql) use ($pdo, $fid): array { $s = $pdo->prepare($sql); $s->execute([$fid]); return $s->fetchAll(); };
        $posts = array_map(static fn(array $p): array => [
            'id' => $p['id'], 'author_id' => $p['author_id'], 'kind' => $p['kind'],
            'caption' => $p['caption'] !== '' ? $p['caption'] : null,
            'media_path' => $p['media_id'] !== null ? $fid . '/' . $p['media_id'] : null,
            'duration_seconds' => $p['duration_seconds'] !== null ? (int)$p['duration_seconds'] : null,
            'created_at' => $p['created_at'],
        ], $q('SELECT id, author_id, kind, caption, media_id, duration_seconds, created_at FROM fhc_creator_posts WHERE family_id = ? ORDER BY created_at DESC LIMIT 100'));
        $options = $q('SELECT o.id, o.post_id, o.label, o.position FROM fhc_poll_options o JOIN fhc_creator_posts p ON p.id = o.post_id WHERE p.family_id = ? ORDER BY o.position');
        foreach ($options as &$o) $o['position'] = (int)$o['position'];
        unset($o);
        $votes = $q('SELECT v.post_id, v.option_id, v.voter_id FROM fhc_poll_votes v JOIN fhc_creator_posts p ON p.id = v.post_id WHERE p.family_id = ?');
        $likes = $q('SELECT l.post_id, l.user_id FROM fhc_post_likes l JOIN fhc_creator_posts p ON p.id = l.post_id WHERE p.family_id = ?');
        fhc_json(200, ['ok' => true, 'posts' => $posts, 'options' => $options, 'votes' => $votes, 'likes' => $likes]);
    }

    if ($method === 'POST' && $path === '/api/family/creator/media') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(400, ['ok' => false, 'message' => 'Create or join a family first.']);
        $kind = (string)($_POST['kind'] ?? '');
        if (!in_array($kind, ['photo', 'voice'], true)) fhc_json(400, ['ok' => false, 'message' => 'Choose a photo or a voice memo.']);
        $caption = mb_substr(trim((string)($_POST['caption'] ?? '')), 0, 500);
        $duration = $kind === 'voice' && is_numeric($_POST['durationSeconds'] ?? null) ? max(0, min(3600, (int)$_POST['durationSeconds'])) : null;
        $mediaId = $storeUpload((string)$m['family_id'], $kind);
        $id = bin2hex(random_bytes(16));
        $pdo->prepare('INSERT INTO fhc_creator_posts (id, family_id, author_id, kind, caption, media_id, duration_seconds) VALUES (?, ?, ?, ?, ?, ?, ?)')
            ->execute([$id, $m['family_id'], $userId, $kind, $caption, $mediaId, $duration]);
        fhc_json(201, ['ok' => true, 'id' => $id]);
    }

    if ($method === 'POST' && $path === '/api/family/creator/polls') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(400, ['ok' => false, 'message' => 'Create or join a family first.']);
        $body = fhc_read_json_body();
        $question = trim((string)($body['question'] ?? ''));
        $labels = array_values(array_filter(array_map(static fn($o): string => mb_substr(trim((string)$o), 0, 120), (array)($body['options'] ?? [])), static fn(string $l): bool => $l !== ''));
        if ($question === '' || mb_strlen($question) > 500) fhc_json(400, ['ok' => false, 'message' => 'Ask a question (up to 500 characters).']);
        if (count($labels) < 2 || count($labels) > 10) fhc_json(400, ['ok' => false, 'message' => 'Give between 2 and 10 options.']);
        $id = bin2hex(random_bytes(16));
        $pdo->beginTransaction();
        try {
            $pdo->prepare("INSERT INTO fhc_creator_posts (id, family_id, author_id, kind, caption) VALUES (?, ?, ?, 'poll', ?)")
                ->execute([$id, $m['family_id'], $userId, $question]);
            $ins = $pdo->prepare('INSERT INTO fhc_poll_options (id, post_id, label, position) VALUES (?, ?, ?, ?)');
            foreach ($labels as $i => $label) $ins->execute([bin2hex(random_bytes(16)), $id, $label, $i]);
            $pdo->commit();
        } catch (Throwable) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            fhc_json(500, ['ok' => false, 'message' => 'Could not publish the poll.']);
        }
        fhc_json(201, ['ok' => true, 'id' => $id]);
    }

    if ($method === 'POST' && preg_match('#^/api/family/creator/posts/([a-f0-9]+)/(vote|like)$#i', $path, $matches)) {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        $stmt = $pdo->prepare('SELECT id, kind FROM fhc_creator_posts WHERE id = ? AND family_id = ?');
        $stmt->execute([$matches[1], $m['family_id'] ?? '']);
        $post = $stmt->fetch();
        if (!$post) fhc_json(404, ['ok' => false, 'message' => 'Post not found.']);
        $body = fhc_read_json_body();
        if (strtolower($matches[2]) === 'vote') {
            if ($post['kind'] !== 'poll') fhc_json(400, ['ok' => false, 'message' => 'Only polls take votes.']);
            $opt = $pdo->prepare('SELECT id FROM fhc_poll_options WHERE id = ? AND post_id = ?');
            $opt->execute([(string)($body['optionId'] ?? ''), $post['id']]);
            if (!$opt->fetch()) fhc_json(400, ['ok' => false, 'message' => 'Choose one of the options.']);
            // One vote each; voting again changes it.
            $pdo->prepare('INSERT INTO fhc_poll_votes (post_id, voter_id, option_id) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE option_id = VALUES(option_id)')
                ->execute([$post['id'], $userId, (string)$body['optionId']]);
            fhc_json(200, ['ok' => true]);
        }
        if (!empty($body['liked'])) {
            $pdo->prepare('INSERT IGNORE INTO fhc_post_likes (post_id, user_id) VALUES (?, ?)')->execute([$post['id'], $userId]);
        } else {
            $pdo->prepare('DELETE FROM fhc_post_likes WHERE post_id = ? AND user_id = ?')->execute([$post['id'], $userId]);
        }
        fhc_json(200, ['ok' => true]);
    }

    // --- 4. Timeline ---
    if ($method === 'GET' && $path === '/api/family/timeline') {
        $m = $getActiveMembership();
        if ($m === null) fhc_json(200, ['ok' => true, 'entries' => []]);
        $stmt = $pdo->prepare(
            "SELECT id, family_id, author_id, kind, title, body, occurred_on, visibility, created_at,
                    IF(photo_media_id IS NULL, NULL, CONCAT(family_id, '/', photo_media_id)) AS photo_path
             FROM fhc_timeline_entries
             WHERE family_id = ? AND (visibility = 'family' OR author_id = ?)
             ORDER BY occurred_on DESC, created_at DESC"
        );
        $stmt->execute([$m['family_id'], $userId]);
        fhc_json(200, ['ok' => true, 'entries' => $stmt->fetchAll()]);
    }

    if ($method === 'POST' && $path === '/api/family/timeline') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(400, ['ok' => false, 'message' => 'Create or join a family first.']);
        $body = fhc_read_body();
        $kind = in_array($body['kind'] ?? '', ['memory', 'achievement', 'journal', 'milestone'], true) ? (string)$body['kind'] : 'memory';
        $title = trim((string)($body['title'] ?? ''));
        $text = trim((string)($body['body'] ?? ''));
        $occurredOn = trim((string)($body['occurredOn'] ?? gmdate('Y-m-d')));
        $visibility = !empty($body['isPrivate']) && $body['isPrivate'] !== 'false' ? 'private' : 'family';
        if ($title === '') fhc_json(400, ['ok' => false, 'message' => 'Title is required.']);
        $photoId = null;
        if (isset($_FILES['file'])) {
            // Photos go on family memories only, so a private entry never has a file others could open.
            if ($kind !== 'memory' || $visibility !== 'family') fhc_json(400, ['ok' => false, 'message' => 'Photos can be added to family memories only.']);
            $photoId = $storeUpload((string)$m['family_id'], 'photo');
        }
        $id = bin2hex(random_bytes(16));
        $pdo->prepare(
            'INSERT INTO fhc_timeline_entries (id, family_id, author_id, kind, title, body, occurred_on, visibility, photo_media_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([$id, $m['family_id'], $userId, $kind, $title, $text, $occurredOn, $visibility, $photoId]);
        fhc_json(201, ['ok' => true, 'id' => $id]);
    }

    // --- 5. Pets ---
    if ($method === 'GET' && $path === '/api/family/pets') {
        $m = $getActiveMembership();
        if ($m === null) fhc_json(200, ['ok' => true, 'pets' => [], 'feedings' => [], 'walks' => [], 'appointments' => []]);
        $fid = $m['family_id'];
        $pets = $pdo->prepare('SELECT * FROM fhc_pets WHERE family_id = ? ORDER BY created_at ASC');
        $pets->execute([$fid]);
        $feedings = $pdo->prepare('SELECT * FROM fhc_pet_feedings WHERE family_id = ? ORDER BY scheduled_time ASC');
        $feedings->execute([$fid]);
        $walks = $pdo->prepare('SELECT * FROM fhc_pet_walks WHERE family_id = ? ORDER BY walked_at DESC LIMIT 50');
        $walks->execute([$fid]);
        $appts = $pdo->prepare('SELECT * FROM fhc_pet_appointments WHERE family_id = ? ORDER BY starts_at ASC');
        $appts->execute([$fid]);
        fhc_json(200, [
            'ok' => true,
            'pets' => $pets->fetchAll(),
            'feedings' => $feedings->fetchAll(),
            'walks' => $walks->fetchAll(),
            'appointments' => $appts->fetchAll(),
        ]);
    }

    if ($method === 'POST' && $path === '/api/family/pets') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null || !$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can add pets.']);
        $body = fhc_read_json_body();
        $name = trim((string)($body['name'] ?? ''));
        if ($name === '') fhc_json(400, ['ok' => false, 'message' => 'Pet name is required.']);
        $id = bin2hex(random_bytes(16));
        $pdo->prepare('INSERT INTO fhc_pets (id, family_id, name, species, birth_date, weight_kg) VALUES (?, ?, ?, ?, ?, ?)')
            ->execute([$id, $m['family_id'], $name, trim((string)($body['species'] ?? '')), !empty($body['birthDate']) ? $body['birthDate'] : null, is_numeric($body['weightKg'] ?? null) ? (float)$body['weightKg'] : null]);
        fhc_json(201, ['ok' => true, 'id' => $id]);
    }

    if ($method === 'POST' && $path === '/api/family/pets/feeding') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(403, ['ok' => false, 'message' => 'Forbidden.']);
        $body = fhc_read_json_body();
        $id = bin2hex(random_bytes(16));
        $pdo->prepare('INSERT INTO fhc_pet_feedings (id, pet_id, family_id, label, scheduled_time) VALUES (?, ?, ?, ?, ?)')
            ->execute([$id, (string)($body['petId'] ?? ''), $m['family_id'], trim((string)($body['label'] ?? 'Meal')), trim((string)($body['time'] ?? '08:00'))]);
        fhc_json(201, ['ok' => true, 'id' => $id]);
    }

    if ($method === 'POST' && $path === '/api/family/pets/walk') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(403, ['ok' => false, 'message' => 'Forbidden.']);
        $body = fhc_read_json_body();
        $id = bin2hex(random_bytes(16));
        $pdo->prepare('INSERT INTO fhc_pet_walks (id, pet_id, family_id, walker_id, minutes, distance_km) VALUES (?, ?, ?, ?, ?, ?)')
            ->execute([$id, (string)($body['petId'] ?? ''), $m['family_id'], $userId, max(1, (int)($body['minutes'] ?? 20)), is_numeric($body['km'] ?? null) ? (float)$body['km'] : null]);
        fhc_json(201, ['ok' => true, 'id' => $id]);
    }

    if ($method === 'POST' && $path === '/api/family/pets/appointment') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null || !$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can schedule vet visits.']);
        $body = fhc_read_json_body();
        $id = bin2hex(random_bytes(16));
        $pdo->prepare('INSERT INTO fhc_pet_appointments (id, pet_id, family_id, starts_at, reason) VALUES (?, ?, ?, ?, ?)')
            ->execute([$id, (string)($body['petId'] ?? ''), $m['family_id'], trim((string)($body['when'] ?? '')), trim((string)($body['reason'] ?? ''))]);
        fhc_json(201, ['ok' => true, 'id' => $id]);
    }

    // --- 6. Health ---
    // Health is private: you see and record your own; adults also see and record their children's.
    $healthSubject = function (array $m, string $memberId) use ($pdo, $userId, $isAdultRole): ?array {
        $q = $pdo->prepare("SELECT user_id, display_name, role FROM fhc_family_members WHERE family_id = ? AND user_id = ? AND status = 'active'");
        $q->execute([$m['family_id'], $memberId]);
        $row = $q->fetch();
        if (!$row) return null;
        if ($memberId === $userId) return $row;
        return ($isAdultRole((string)$m['role']) && $row['role'] === 'child') ? $row : null;
    };

    $healthVisibleIds = function (array $m) use ($pdo, $userId, $isAdultRole): array {
        $ids = [$userId];
        if ($isAdultRole((string)$m['role'])) {
            $q = $pdo->prepare("SELECT user_id FROM fhc_family_members WHERE family_id = ? AND role = 'child' AND status = 'active'");
            $q->execute([$m['family_id']]);
            $ids = array_merge($ids, array_map('strval', $q->fetchAll(PDO::FETCH_COLUMN)));
        }
        return array_values(array_unique($ids));
    };

    if ($method === 'GET' && $path === '/api/family/health') {
        $m = $getActiveMembership();
        if ($m === null) fhc_json(200, ['ok' => true, 'logs' => [], 'medications' => []]);
        $fid = $m['family_id'];
        $ids = $healthVisibleIds($m);
        $in = implode(',', array_fill(0, count($ids), '?'));
        $logs = $pdo->prepare("SELECT * FROM fhc_health_logs WHERE family_id = ? AND member_id IN ($in) ORDER BY logged_at DESC LIMIT 100");
        $logs->execute(array_merge([$fid], $ids));
        $meds = $pdo->prepare("SELECT * FROM fhc_medications WHERE family_id = ? AND member_id IN ($in) ORDER BY created_at DESC");
        $meds->execute(array_merge([$fid], $ids));
        fhc_json(200, ['ok' => true, 'logs' => $logs->fetchAll(), 'medications' => $meds->fetchAll()]);
    }

    if ($method === 'POST' && $path === '/api/family/health/log') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(403, ['ok' => false, 'message' => 'Forbidden.']);
        $body = fhc_read_json_body();
        $member = $healthSubject($m, (string)($body['memberId'] ?? $userId));
        if ($member === null) fhc_json(404, ['ok' => false, 'message' => 'You can log your own health, or a child\'s if you are an adult.']);
        $id = bin2hex(random_bytes(16));
        $pdo->prepare('INSERT INTO fhc_health_logs (id, family_id, member_id, logged_by, event_type, note) VALUES (?, ?, ?, ?, ?, ?)')
            ->execute([$id, $m['family_id'], $member['user_id'], $userId, trim((string)($body['eventType'] ?? 'Other')), trim((string)($body['note'] ?? ''))]);
        fhc_json(201, ['ok' => true, 'id' => $id]);
    }

    if ($method === 'POST' && $path === '/api/family/health/medication') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null || !$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can add medications.']);
        $body = fhc_read_json_body();
        $member = $healthSubject($m, (string)($body['memberId'] ?? $userId));
        if ($member === null) fhc_json(404, ['ok' => false, 'message' => 'Choose yourself or one of your children.']);
        $id = bin2hex(random_bytes(16));
        $pdo->prepare('INSERT INTO fhc_medications (id, family_id, member_id, name, dose, schedule) VALUES (?, ?, ?, ?, ?, ?)')
            ->execute([$id, $m['family_id'], $member['user_id'], trim((string)($body['name'] ?? '')), trim((string)($body['dose'] ?? '')), trim((string)($body['schedule'] ?? ''))]);
        fhc_json(201, ['ok' => true, 'id' => $id]);
    }

    // Export/import: a person's whole record (yourself, or a child for adults).
    if ($method === 'GET' && $path === '/api/family/health/export') {
        $m = $getActiveMembership();
        if ($m === null) fhc_json(403, ['ok' => false, 'message' => 'Forbidden.']);
        $member = $healthSubject($m, (string)($_GET['member'] ?? $userId));
        if ($member === null) fhc_json(404, ['ok' => false, 'message' => 'You can export your own health record, or a child\'s if you are an adult.']);
        $logs = $pdo->prepare('SELECT event_type, note, logged_at FROM fhc_health_logs WHERE family_id = ? AND member_id = ? ORDER BY logged_at ASC, id ASC');
        $logs->execute([$m['family_id'], $member['user_id']]);
        $meds = $pdo->prepare('SELECT name, dose, schedule, created_at FROM fhc_medications WHERE family_id = ? AND member_id = ? ORDER BY name ASC');
        $meds->execute([$m['family_id'], $member['user_id']]);
        fhc_json(200, [
            'ok' => true,
            'member' => ['id' => $member['user_id'], 'name' => $member['display_name']],
            'logs' => $logs->fetchAll(),
            'medications' => $meds->fetchAll(),
        ]);
    }

    if ($method === 'POST' && $path === '/api/family/health/import') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null || !$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can import health records.']);
        $body = fhc_read_json_body();
        $member = $healthSubject($m, (string)($body['memberId'] ?? ''));
        if ($member === null) fhc_json(404, ['ok' => false, 'message' => 'Choose yourself or one of your children.']);
        $rows = $body['rows'] ?? null;
        if (!is_array($rows) || $rows === []) fhc_json(400, ['ok' => false, 'message' => 'The file has no rows to import.']);
        if (count($rows) > 500) fhc_json(400, ['ok' => false, 'message' => 'Import at most 500 rows at a time.']);
        $events = 0; $meds = 0; $skipped = [];
        $addLog = $pdo->prepare('INSERT INTO fhc_health_logs (id, family_id, member_id, logged_by, event_type, note, logged_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
        $addMed = $pdo->prepare('INSERT INTO fhc_medications (id, family_id, member_id, name, dose, schedule) VALUES (?, ?, ?, ?, ?, ?)');
        $pdo->beginTransaction();
        foreach (array_values($rows) as $i => $row) {
            $line = $i + 2; // row 1 of the file is the header
            if (!is_array($row)) { $skipped[] = ['row' => $line, 'reason' => 'unreadable']; continue; }
            $record = strtolower(trim((string)($row['record'] ?? '')));
            if ($record === 'event') {
                $type = mb_substr(trim((string)($row['type'] ?? '')), 0, 80);
                $note = trim((string)($row['note'] ?? ''));
                $date = trim((string)($row['date'] ?? ''));
                $ts = preg_match('/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}(:\d{2})?)?$/', $date) ? strtotime($date) : false;
                if ($type === '' && $note === '') { $skipped[] = ['row' => $line, 'reason' => 'no type or note']; continue; }
                if ($ts === false) { $skipped[] = ['row' => $line, 'reason' => 'date must look like 2026-12-09']; continue; }
                $addLog->execute([bin2hex(random_bytes(16)), $m['family_id'], $member['user_id'], $userId, $type !== '' ? $type : 'Other', $note, date('Y-m-d H:i:s', $ts)]);
                $events++;
            } elseif ($record === 'medication') {
                $name = mb_substr(trim((string)($row['medication'] ?? '')), 0, 160);
                if ($name === '') { $skipped[] = ['row' => $line, 'reason' => 'no medication name']; continue; }
                $addMed->execute([bin2hex(random_bytes(16)), $m['family_id'], $member['user_id'], $name,
                    mb_substr(trim((string)($row['dose'] ?? '')), 0, 120), mb_substr(trim((string)($row['schedule'] ?? '')), 0, 120)]);
                $meds++;
            } else {
                $skipped[] = ['row' => $line, 'reason' => 'record must be event or medication'];
            }
        }
        $pdo->commit();
        fhc_json(200, ['ok' => true, 'events' => $events, 'medications' => $meds, 'skipped' => $skipped]);
    }

    // --- 7. Constitution ---
    if ($method === 'GET' && $path === '/api/family/constitution') {
        $m = $getActiveMembership();
        if ($m === null) fhc_json(200, ['ok' => true, 'mission' => '', 'values' => [], 'rules' => [], 'amendments' => []]);
        $fid = $m['family_id'];
        $c = $pdo->prepare('SELECT mission FROM fhc_constitution WHERE family_id = ? LIMIT 1');
        $c->execute([$fid]);
        $mission = (string)($c->fetchColumn() ?: '');
        $vals = $pdo->prepare('SELECT * FROM fhc_constitution_values WHERE family_id = ? ORDER BY position ASC, created_at ASC');
        $vals->execute([$fid]);
        $rules = $pdo->prepare('SELECT * FROM fhc_constitution_rules WHERE family_id = ? ORDER BY position ASC, created_at ASC');
        $rules->execute([$fid]);
        $amends = $pdo->prepare('SELECT * FROM fhc_constitution_amendments WHERE family_id = ? ORDER BY created_at DESC');
        $amends->execute([$fid]);
        fhc_json(200, [
            'ok' => true,
            'mission' => $mission,
            'values' => $vals->fetchAll(),
            'rules' => $rules->fetchAll(),
            'amendments' => $amends->fetchAll(),
        ]);
    }

    if ($method === 'POST' && $path === '/api/family/constitution/mission') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null || !$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can update the mission.']);
        $body = fhc_read_json_body();
        $mission = trim((string)($body['mission'] ?? ''));
        $pdo->prepare('INSERT INTO fhc_constitution (family_id, mission) VALUES (?, ?) ON DUPLICATE KEY UPDATE mission = VALUES(mission)')
            ->execute([$m['family_id'], $mission]);
        fhc_json(200, ['ok' => true]);
    }

    if ($method === 'POST' && $path === '/api/family/constitution/value') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null || !$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can add values.']);
        $body = fhc_read_json_body();
        $id = bin2hex(random_bytes(16));
        $pdo->prepare('INSERT INTO fhc_constitution_values (id, family_id, title) VALUES (?, ?, ?)')
            ->execute([$id, $m['family_id'], trim((string)($body['title'] ?? ''))]);
        fhc_json(201, ['ok' => true, 'id' => $id]);
    }

    if ($method === 'POST' && $path === '/api/family/constitution/rule') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null || !$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can add rules.']);
        $body = fhc_read_json_body();
        $id = bin2hex(random_bytes(16));
        $pdo->prepare('INSERT INTO fhc_constitution_rules (id, family_id, body) VALUES (?, ?, ?)')
            ->execute([$id, $m['family_id'], trim((string)($body['body'] ?? ''))]);
        fhc_json(201, ['ok' => true, 'id' => $id]);
    }

    if ($method === 'POST' && $path === '/api/family/constitution/amendment') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(403, ['ok' => false, 'message' => 'Forbidden.']);
        $body = fhc_read_json_body();
        $id = bin2hex(random_bytes(16));
        $pdo->prepare('INSERT INTO fhc_constitution_amendments (id, family_id, proposed_by, proposal, rationale) VALUES (?, ?, ?, ?, ?)')
            ->execute([$id, $m['family_id'], $userId, trim((string)($body['proposal'] ?? '')), trim((string)($body['rationale'] ?? ''))]);
        fhc_json(201, ['ok' => true, 'id' => $id]);
    }

    // --- 8. Sports ---
    // --- Meal Planner and Shopping List.
    // Adults plan meals; everyone sees the plan. An adult's shopping item goes
    // straight on the list; a child's is a request until an adult approves it.
    if ($method === 'GET' && $path === '/api/family/meals') {
        $m = $getActiveMembership();
        if ($m === null) fhc_json(200, ['ok' => true, 'meals' => [], 'shopping' => [], 'ai_connected' => fhc_ai_configured($cfg)]);
        $from = DateTimeImmutable::createFromFormat('!Y-m-d', (string)($_GET['from'] ?? '')) ?: new DateTimeImmutable('today');
        $meals = $pdo->prepare(
            'SELECT id, plan_date, slot, title, ingredients, notes, created_by_user_id FROM fhc_meal_plan
             WHERE family_id = ? AND plan_date BETWEEN ? AND ?
             ORDER BY plan_date, FIELD(slot, \'breakfast\', \'lunch\', \'dinner\', \'snack\'), created_at'
        );
        $meals->execute([$m['family_id'], $from->format('Y-m-d'), $from->modify('+13 days')->format('Y-m-d')]);
        $items = $pdo->prepare(
            "SELECT s.id, s.name, s.quantity, s.status, s.added_by_user_id, s.created_at, s.bought_at, fm.display_name AS added_by_name
             FROM fhc_shopping_items s
             LEFT JOIN fhc_family_members fm ON fm.family_id = s.family_id AND fm.user_id = s.added_by_user_id
             WHERE s.family_id = ? AND (s.status <> 'bought' OR s.bought_at >= UTC_TIMESTAMP() - INTERVAL 7 DAY)
             ORDER BY FIELD(s.status, 'requested', 'needed', 'bought'), s.name, s.created_at"
        );
        $items->execute([$m['family_id']]);
        fhc_json(200, [
            'ok' => true,
            'meals' => array_map(fn($r) => ['ingredients' => (string)($r['ingredients'] ?? ''), 'notes' => (string)($r['notes'] ?? '')] + $r, $meals->fetchAll()),
            'shopping' => $items->fetchAll(),
            'ai_connected' => fhc_ai_configured($cfg),
        ]);
    }

    if ($method === 'POST' && $path === '/api/family/meals') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null || !$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can plan meals.']);
        $b = fhc_read_json_body();
        $date = DateTimeImmutable::createFromFormat('!Y-m-d', (string)($b['date'] ?? ''));
        $slot = (string)($b['slot'] ?? 'dinner');
        $title = mb_substr(trim((string)($b['title'] ?? '')), 0, 160);
        if (!$date) fhc_json(400, ['ok' => false, 'message' => 'Choose a day.']);
        if (!in_array($slot, ['breakfast', 'lunch', 'dinner', 'snack'], true)) fhc_json(400, ['ok' => false, 'message' => 'Choose breakfast, lunch, dinner or snack.']);
        if ($title === '') fhc_json(400, ['ok' => false, 'message' => 'Name the meal.']);
        $id = bin2hex(random_bytes(16));
        $pdo->prepare('INSERT INTO fhc_meal_plan (id, family_id, plan_date, slot, title, ingredients, notes, created_by_user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
            ->execute([$id, $m['family_id'], $date->format('Y-m-d'), $slot, $title,
                mb_substr(trim((string)($b['ingredients'] ?? '')), 0, 4000), mb_substr(trim((string)($b['notes'] ?? '')), 0, 2000), $userId]);
        fhc_json(200, ['ok' => true, 'id' => $id]);
    }

    if ($method === 'DELETE' && preg_match('#^/api/family/meals/([a-f0-9]+)$#i', $path, $matches)) {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null || !$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can change the meal plan.']);
        $del = $pdo->prepare('DELETE FROM fhc_meal_plan WHERE id = ? AND family_id = ?');
        $del->execute([$matches[1], $m['family_id']]);
        if ($del->rowCount() === 0) fhc_json(404, ['ok' => false, 'message' => 'Meal not found.']);
        fhc_json(200, ['ok' => true]);
    }

    if ($method === 'POST' && $path === '/api/family/shopping') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(400, ['ok' => false, 'message' => 'Create or join a family first.']);
        $b = fhc_read_json_body();
        // One item, or several at once (a meal's ingredients, one per line).
        $names = isset($b['names']) && is_array($b['names']) ? $b['names'] : [(string)($b['name'] ?? '')];
        $names = array_values(array_filter(array_map(fn($n) => mb_substr(trim((string)$n), 0, 160), $names), fn($n) => $n !== ''));
        if (!$names) fhc_json(400, ['ok' => false, 'message' => 'Say what is needed.']);
        if (count($names) > 50) fhc_json(400, ['ok' => false, 'message' => 'Add at most 50 items at a time.']);
        $quantity = count($names) === 1 ? mb_substr(trim((string)($b['quantity'] ?? '')), 0, 60) : '';
        $status = $isAdultRole((string)$m['role']) ? 'needed' : 'requested';
        $ins = $pdo->prepare('INSERT INTO fhc_shopping_items (id, family_id, name, quantity, status, added_by_user_id) VALUES (?, ?, ?, ?, ?, ?)');
        foreach ($names as $n) $ins->execute([bin2hex(random_bytes(16)), $m['family_id'], $n, $quantity, $status, $userId]);
        fhc_json(200, ['ok' => true, 'status' => $status, 'added' => count($names)]);
    }

    if (($method === 'POST' || $method === 'DELETE') && preg_match('#^/api/family/shopping/([a-f0-9]+)(?:/(approve|bought|unbought))?$#i', $path, $matches)) {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(404, ['ok' => false, 'message' => 'Item not found.']);
        $isAdult = $isAdultRole((string)$m['role']);
        $find = $pdo->prepare('SELECT status, added_by_user_id FROM fhc_shopping_items WHERE id = ? AND family_id = ?');
        $find->execute([$matches[1], $m['family_id']]);
        $item = $find->fetch();
        if (!$item) fhc_json(404, ['ok' => false, 'message' => 'Item not found.']);
        $action = $method === 'DELETE' ? 'delete' : ($matches[2] ?? '');
        if ($action === 'delete') {
            // Adults remove anything; a child removes only their own request.
            if (!$isAdult && !($item['added_by_user_id'] === $userId && $item['status'] === 'requested')) {
                fhc_json(403, ['ok' => false, 'message' => 'Ask an adult to remove this.']);
            }
            $pdo->prepare('DELETE FROM fhc_shopping_items WHERE id = ?')->execute([$matches[1]]);
            fhc_json(200, ['ok' => true]);
        }
        if ($action === 'approve') {
            if (!$isAdult) fhc_json(403, ['ok' => false, 'message' => 'Only adults approve requests.']);
            if ($item['status'] !== 'requested') fhc_json(409, ['ok' => false, 'message' => 'This item is not waiting for approval.']);
            $pdo->prepare("UPDATE fhc_shopping_items SET status = 'needed' WHERE id = ?")->execute([$matches[1]]);
            fhc_json(200, ['ok' => true]);
        }
        if ($action === 'bought' || $action === 'unbought') {
            if ($item['status'] === 'requested') fhc_json(409, ['ok' => false, 'message' => 'An adult needs to approve this first.']);
            if ($action === 'bought') {
                $pdo->prepare("UPDATE fhc_shopping_items SET status = 'bought', bought_at = UTC_TIMESTAMP(), bought_by_user_id = ? WHERE id = ?")
                    ->execute([$userId, $matches[1]]);
            } else {
                $pdo->prepare("UPDATE fhc_shopping_items SET status = 'needed', bought_at = NULL, bought_by_user_id = NULL WHERE id = ?")
                    ->execute([$matches[1]]);
            }
            fhc_json(200, ['ok' => true]);
        }
        fhc_json(404, ['ok' => false, 'message' => 'Not found.']);
    }

    // AI meal ideas: a week of dinners, or one meal from what is on hand.
    if ($method === 'POST' && $path === '/api/family/meals/ideas') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(400, ['ok' => false, 'message' => 'Create or join a family first.']);
        if (!fhc_ai_configured($cfg)) fhc_json(503, ['ok' => false, 'error' => 'ai_not_configured', 'message' => 'The meal ideas AI is not connected yet.']);
        $b = fhc_read_json_body();
        $mode = (string)($b['mode'] ?? '');
        $onHand = mb_substr(trim((string)($b['ingredients'] ?? '')), 0, 1000);
        $wishes = mb_substr(trim((string)($b['notes'] ?? '')), 0, 500);
        if ($mode === 'pantry' && $onHand === '') fhc_json(400, ['ok' => false, 'message' => 'List what you have on hand.']);
        if ($mode !== 'pantry' && $mode !== 'week') fhc_json(400, ['ok' => false, 'message' => 'Ask for a week plan or a meal from what you have.']);
        $system = 'You help a family plan simple home meals. Be practical, family-friendly and brief. '
            . 'Never give medical or allergy advice beyond reminding them to check labels. Use plain text, no markdown tables.';
        $prompt = $mode === 'week'
            ? "Suggest 7 dinners for the coming week, one per line as \"Day: Meal - one short sentence\". Vary proteins and keep weeknights quick."
              . ($wishes !== '' ? "\nFamily wishes: $wishes" : '')
            : "We have: $onHand\nSuggest one meal we can make mostly from these. Give the meal name, the ingredients we would use, anything small we might be missing, and short numbered steps."
              . ($wishes !== '' ? "\nFamily wishes: $wishes" : '');
        $reply = fhc_ai_chat($cfg, $system, $prompt);
        if ($reply === null) fhc_json(502, ['ok' => false, 'message' => 'The meal ideas AI did not answer. Try again in a moment.']);
        fhc_json(200, ['ok' => true, 'text' => $reply]);
    }

    // --- Digital Desk: homework assignments and the AI Tutor. A child works on their
    // own desk; adults see and help with each child's desk, set the learning profile
    // and can read the tutor conversations.
    $deskChild = function (array $m, string $childId) use ($pdo, $userId, $isAdultRole): ?array {
        $adult = $isAdultRole((string)$m['role']);
        if ($childId === '') {
            if (!$adult) $childId = $userId;
            else {
                $first = $pdo->prepare("SELECT user_id FROM fhc_family_members WHERE family_id = ? AND role = 'child' AND status = 'active' ORDER BY display_name, user_id LIMIT 1");
                $first->execute([$m['family_id']]);
                $childId = (string)($first->fetchColumn() ?: '');
            }
        }
        $q = $pdo->prepare("SELECT user_id, display_name FROM fhc_family_members WHERE family_id = ? AND user_id = ? AND role = 'child' AND status = 'active'");
        $q->execute([$m['family_id'], $childId]);
        $row = $q->fetch();
        if (!$row) return null;
        return ($adult || $childId === $userId) ? $row : null;
    };
    $deskHelp = function (string $familyId, string $childId) use ($pdo): array {
        $q = $pdo->prepare("SELECT subject, SUM(sender = 'child') AS questions,
                SUM(sender = 'tutor' AND helped = 1) AS helped, SUM(sender = 'tutor' AND helped = 0) AS confused
            FROM fhc_tutor_messages WHERE family_id = ? AND child_id = ? AND subject <> ''
              AND created_at >= NOW() - INTERVAL 60 DAY
            GROUP BY subject ORDER BY confused DESC, questions DESC, subject ASC");
        $q->execute([$familyId, $childId]);
        return array_map(fn($r) => ['subject' => $r['subject'], 'questions' => (int)$r['questions'],
            'helped' => (int)$r['helped'], 'confused' => (int)$r['confused']], $q->fetchAll());
    };
    $deskSubject = fn($v) => mb_substr(trim((string)$v), 0, 60);

    if ($method === 'GET' && $path === '/api/family/desk') {
        $m = $getActiveMembership();
        if ($m === null) fhc_json(200, ['ok' => true, 'child' => null, 'children' => [], 'assignments' => [], 'messages' => [], 'profile' => null, 'help' => [], 'ai_connected' => fhc_ai_configured($cfg)]);
        $children = [];
        if ($isAdultRole((string)$m['role'])) {
            $c = $pdo->prepare("SELECT user_id, display_name FROM fhc_family_members WHERE family_id = ? AND role = 'child' AND status = 'active' ORDER BY display_name, user_id");
            $c->execute([$m['family_id']]);
            $children = $c->fetchAll();
        }
        $child = $deskChild($m, (string)($_GET['child'] ?? ''));
        if ($child === null) {
            if ($isAdultRole((string)$m['role']) && ($_GET['child'] ?? '') === '') {
                fhc_json(200, ['ok' => true, 'child' => null, 'children' => $children, 'assignments' => [], 'messages' => [], 'profile' => null, 'help' => [], 'ai_connected' => fhc_ai_configured($cfg)]);
            }
            fhc_json(404, ['ok' => false, 'message' => 'That desk is not yours to open.']);
        }
        $fid = $m['family_id']; $cid = $child['user_id'];
        $a = $pdo->prepare("SELECT id, title, subject, due_date, notes, status, created_at, done_at FROM fhc_desk_assignments
            WHERE family_id = ? AND child_id = ? AND (status = 'todo' OR done_at >= NOW() - INTERVAL 14 DAY)
            ORDER BY status = 'done', due_date IS NULL, due_date, created_at");
        $a->execute([$fid, $cid]);
        $msgs = $pdo->prepare('SELECT id, sender, subject, content, helped, created_at FROM
            (SELECT * FROM fhc_tutor_messages WHERE family_id = ? AND child_id = ? ORDER BY created_at DESC, sender DESC LIMIT 40) t
            ORDER BY created_at ASC, sender ASC');
        $msgs->execute([$fid, $cid]);
        $p = $pdo->prepare('SELECT grade, learning_style, focus FROM fhc_tutor_profiles WHERE family_id = ? AND child_id = ?');
        $p->execute([$fid, $cid]);
        $profile = $p->fetch() ?: ['grade' => '', 'learning_style' => '', 'focus' => ''];
        fhc_json(200, [
            'ok' => true,
            'child' => ['id' => $cid, 'name' => $child['display_name']],
            'children' => $children,
            'assignments' => $a->fetchAll(),
            'messages' => array_map(fn($r) => array_merge($r, ['helped' => $r['helped'] === null ? null : (bool)$r['helped']]), $msgs->fetchAll()),
            'profile' => $profile,
            'help' => $deskHelp($fid, $cid),
            'ai_connected' => fhc_ai_configured($cfg),
        ]);
    }

    if ($method === 'POST' && $path === '/api/family/desk/assignments') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(403, ['ok' => false, 'message' => 'Forbidden.']);
        $b = fhc_read_json_body();
        $child = $deskChild($m, (string)($b['childId'] ?? ''));
        if ($child === null) fhc_json(404, ['ok' => false, 'message' => 'Choose a child in your family.']);
        $title = mb_substr(trim((string)($b['title'] ?? '')), 0, 200);
        if ($title === '') fhc_json(400, ['ok' => false, 'message' => 'What is the assignment?']);
        $due = trim((string)($b['dueDate'] ?? ''));
        $dueOk = $due === '' || (preg_match('/^\d{4}-\d{2}-\d{2}$/', $due) && ($d = DateTimeImmutable::createFromFormat('!Y-m-d', $due)) && $d->format('Y-m-d') === $due);
        if (!$dueOk) {
            fhc_json(400, ['ok' => false, 'message' => 'The due date is not valid.']);
        }
        $id = bin2hex(random_bytes(16));
        $pdo->prepare('INSERT INTO fhc_desk_assignments (id, family_id, child_id, title, subject, due_date, notes, created_by_user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
            ->execute([$id, $m['family_id'], $child['user_id'], $title, $deskSubject($b['subject'] ?? ''), $due !== '' ? $due : null,
                mb_substr(trim((string)($b['notes'] ?? '')), 0, 2000), $userId]);
        fhc_json(201, ['ok' => true, 'id' => $id]);
    }

    if (preg_match('#^/api/family/desk/assignments/([a-f0-9]+)(?:/(done|todo))?$#i', $path, $matches) && ($method === 'POST' || $method === 'DELETE')) {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(403, ['ok' => false, 'message' => 'Forbidden.']);
        $q = $pdo->prepare('SELECT child_id FROM fhc_desk_assignments WHERE id = ? AND family_id = ?');
        $q->execute([$matches[1], $m['family_id']]);
        $owner = $q->fetchColumn();
        if ($owner === false || $deskChild($m, (string)$owner) === null) fhc_json(404, ['ok' => false, 'message' => 'Assignment not found.']);
        if ($method === 'DELETE' && ($matches[2] ?? '') === '') {
            $pdo->prepare('DELETE FROM fhc_desk_assignments WHERE id = ?')->execute([$matches[1]]);
            fhc_json(200, ['ok' => true]);
        }
        if ($method !== 'POST' || ($matches[2] ?? '') === '') fhc_json(405, ['ok' => false, 'message' => 'Method not allowed.']);
        $done = strtolower($matches[2]) === 'done';
        $pdo->prepare('UPDATE fhc_desk_assignments SET status = ?, done_at = ' . ($done ? 'CURRENT_TIMESTAMP' : 'NULL') . ' WHERE id = ?')
            ->execute([$done ? 'done' : 'todo', $matches[1]]);
        fhc_json(200, ['ok' => true, 'status' => $done ? 'done' : 'todo']);
    }

    if ($method === 'POST' && $path === '/api/family/desk/profile') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null || !$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can set a learning profile.']);
        $b = fhc_read_json_body();
        $child = $deskChild($m, (string)($b['childId'] ?? ''));
        if ($child === null) fhc_json(404, ['ok' => false, 'message' => 'Choose a child in your family.']);
        $pdo->prepare('INSERT INTO fhc_tutor_profiles (family_id, child_id, grade, learning_style, focus) VALUES (?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE grade = VALUES(grade), learning_style = VALUES(learning_style), focus = VALUES(focus)')
            ->execute([$m['family_id'], $child['user_id'], mb_substr(trim((string)($b['grade'] ?? '')), 0, 40),
                mb_substr(trim((string)($b['learningStyle'] ?? '')), 0, 300), mb_substr(trim((string)($b['focus'] ?? '')), 0, 500)]);
        fhc_json(200, ['ok' => true]);
    }

    if ($method === 'POST' && $path === '/api/family/desk/tutor') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(403, ['ok' => false, 'message' => 'Forbidden.']);
        if (!fhc_ai_configured($cfg)) fhc_json(503, ['ok' => false, 'error' => 'ai_not_configured', 'message' => 'The AI Tutor is not connected yet.']);
        $b = fhc_read_json_body();
        $child = $deskChild($m, (string)($b['childId'] ?? ''));
        if ($child === null) fhc_json(404, ['ok' => false, 'message' => 'Choose a child in your family.']);
        $question = mb_substr(trim((string)($b['message'] ?? '')), 0, 1500);
        if ($question === '') fhc_json(400, ['ok' => false, 'message' => 'Ask the tutor a question.']);
        $subject = $deskSubject($b['subject'] ?? '');
        $fid = $m['family_id']; $cid = $child['user_id'];
        $today = $pdo->prepare("SELECT COUNT(*) FROM fhc_tutor_messages WHERE family_id = ? AND child_id = ? AND sender = 'child' AND created_at >= CURRENT_DATE");
        $today->execute([$fid, $cid]);
        if ((int)$today->fetchColumn() >= 60) fhc_json(429, ['ok' => false, 'message' => 'That is a lot of questions for one day. The tutor will be ready again tomorrow.']);

        $p = $pdo->prepare('SELECT grade, learning_style, focus FROM fhc_tutor_profiles WHERE family_id = ? AND child_id = ?');
        $p->execute([$fid, $cid]);
        $profile = $p->fetch() ?: ['grade' => '', 'learning_style' => '', 'focus' => ''];
        $struggles = array_map(fn($h) => $h['subject'], array_slice(array_filter($deskHelp($fid, $cid), fn($h) => $h['confused'] > 0), 0, 3));
        $who = $profile['grade'] !== '' ? "a student in {$profile['grade']}" : 'a school-age child';
        $system = "You are a kind, patient tutor for {$child['display_name']}, $who. "
            . 'Help them understand and work it out themselves: give a hint or a small example, then ask one short question to check. '
            . 'Give the full answer only after they have tried, and explain why. Use short sentences and words right for their age. '
            . 'Only help with schoolwork and learning. If they mention being hurt, unsafe or upset, kindly tell them to talk to a parent or trusted adult. '
            . 'Never ask for personal information.'
            . ($profile['learning_style'] !== '' ? " They learn best: {$profile['learning_style']}." : '')
            . ($profile['focus'] !== '' ? " Their family wants extra practice on: {$profile['focus']}." : '')
            . ($struggles ? ' They have found these harder lately, so go slower there: ' . implode(', ', $struggles) . '.' : '')
            . ($subject !== '' ? " This question is about $subject." : '');
        $h = $pdo->prepare('SELECT sender, content FROM (SELECT sender, content, created_at FROM fhc_tutor_messages
            WHERE family_id = ? AND child_id = ? AND created_at >= NOW() - INTERVAL 1 DAY ORDER BY created_at DESC, sender DESC LIMIT 6) t ORDER BY created_at ASC, sender ASC');
        $h->execute([$fid, $cid]);
        $history = array_map(fn($r) => ['role' => $r['sender'] === 'child' ? 'user' : 'assistant', 'content' => $r['content']], $h->fetchAll());
        $reply = fhc_ai_chat($cfg, $system, $question, $history);
        if ($reply === null) fhc_json(502, ['ok' => false, 'message' => 'The tutor did not answer. Try again in a moment.']);
        $askId = bin2hex(random_bytes(16)); $replyId = bin2hex(random_bytes(16));
        $ins = $pdo->prepare('INSERT INTO fhc_tutor_messages (id, family_id, child_id, sender, asked_by_user_id, subject, content) VALUES (?, ?, ?, ?, ?, ?, ?)');
        $ins->execute([$askId, $fid, $cid, 'child', $userId, $subject, $question]);
        $ins->execute([$replyId, $fid, $cid, 'tutor', null, $subject, $reply]);
        fhc_json(200, ['ok' => true, 'id' => $replyId, 'text' => $reply]);
    }

    if ($method === 'POST' && preg_match('#^/api/family/desk/tutor/([a-f0-9]+)/feedback$#i', $path, $matches)) {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(403, ['ok' => false, 'message' => 'Forbidden.']);
        $helped = fhc_read_json_body()['helped'] ?? null;
        if (!is_bool($helped)) fhc_json(400, ['ok' => false, 'message' => 'Say whether it helped.']);
        $q = $pdo->prepare("SELECT child_id FROM fhc_tutor_messages WHERE id = ? AND family_id = ? AND sender = 'tutor'");
        $q->execute([$matches[1], $m['family_id']]);
        $owner = $q->fetchColumn();
        if ($owner === false || $deskChild($m, (string)$owner) === null) fhc_json(404, ['ok' => false, 'message' => 'Answer not found.']);
        $pdo->prepare('UPDATE fhc_tutor_messages SET helped = ? WHERE id = ?')->execute([$helped ? 1 : 0, $matches[1]]);
        fhc_json(200, ['ok' => true]);
    }

    if ($method === 'DELETE' && $path === '/api/family/desk/tutor') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null || !$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can clear the tutor history.']);
        $child = $deskChild($m, (string)($_GET['child'] ?? ''));
        if ($child === null) fhc_json(404, ['ok' => false, 'message' => 'Choose a child in your family.']);
        $pdo->prepare('DELETE FROM fhc_tutor_messages WHERE family_id = ? AND child_id = ?')->execute([$m['family_id'], $child['user_id']]);
        fhc_json(200, ['ok' => true]);
    }

    // --- Family Calendar. Times are the family's local wall-clock time.
    // GET returns every occurrence between from and to (at most 62 days),
    // repeats expanded, with the family's sports events folded in.
    $calendarInput = static function (array $body, PDO $pdo, string $familyId): array {
        $title = mb_substr(trim((string)($body['title'] ?? '')), 0, 160);
        if ($title === '') fhc_json(400, ['ok' => false, 'message' => 'Give the event a title.']);
        $allDay = (bool)($body['allDay'] ?? false);
        $parse = static function ($v) {
            if (!is_string($v) || !preg_match('/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/', $v)) return null;
            $d = DateTimeImmutable::createFromFormat(strlen($v) === 10 ? '!Y-m-d' : 'Y-m-d\TH:i', $v);
            return $d ?: null;
        };
        $start = $parse($body['startsAt'] ?? null);
        if (!$start) fhc_json(400, ['ok' => false, 'message' => 'Choose when the event starts.']);
        $end = isset($body['endsAt']) && $body['endsAt'] !== '' && $body['endsAt'] !== null ? $parse($body['endsAt']) : null;
        if (isset($body['endsAt']) && $body['endsAt'] !== '' && $body['endsAt'] !== null && !$end) fhc_json(400, ['ok' => false, 'message' => 'The end time is not valid.']);
        if ($end && $end < $start) fhc_json(400, ['ok' => false, 'message' => 'The event cannot end before it starts.']);
        $repeat = (string)($body['repeat'] ?? 'none');
        if (!in_array($repeat, ['none', 'weekly', 'monthly'], true)) fhc_json(400, ['ok' => false, 'message' => 'Repeat must be none, weekly or monthly.']);
        $until = null;
        if ($repeat !== 'none' && !empty($body['repeatUntil'])) {
            $u = $parse((string)$body['repeatUntil']);
            if (!$u || strlen((string)$body['repeatUntil']) !== 10) fhc_json(400, ['ok' => false, 'message' => 'The repeat end date is not valid.']);
            if ($u < $start->setTime(0, 0)) fhc_json(400, ['ok' => false, 'message' => 'Repeats cannot end before the event starts.']);
            $until = $u->format('Y-m-d');
        }
        $memberIds = array_values(array_unique(array_map('strval', is_array($body['memberIds'] ?? null) ? $body['memberIds'] : [])));
        if ($memberIds) {
            $in = implode(',', array_fill(0, count($memberIds), '?'));
            $chk = $pdo->prepare("SELECT COUNT(*) FROM fhc_family_members WHERE family_id = ? AND status = 'active' AND user_id IN ($in)");
            $chk->execute(array_merge([$familyId], $memberIds));
            if ((int)$chk->fetchColumn() !== count($memberIds)) fhc_json(400, ['ok' => false, 'message' => 'Choose people from this family.']);
        }
        return [
            'title' => $title,
            'notes' => mb_substr(trim((string)($body['notes'] ?? '')), 0, 2000),
            'location' => mb_substr(trim((string)($body['location'] ?? '')), 0, 160),
            'starts_at' => $allDay ? $start->format('Y-m-d 00:00:00') : $start->format('Y-m-d H:i:00'),
            'ends_at' => $end ? ($allDay ? $end->format('Y-m-d 00:00:00') : $end->format('Y-m-d H:i:00')) : null,
            'all_day' => $allDay ? 1 : 0,
            'repeat_rule' => $repeat,
            'repeat_until' => $until,
            'member_ids' => $memberIds,
        ];
    };
    $saveCalendarMembers = static function (PDO $pdo, string $eventId, array $memberIds): void {
        $pdo->prepare('DELETE FROM fhc_calendar_event_members WHERE event_id = ?')->execute([$eventId]);
        $ins = $pdo->prepare('INSERT INTO fhc_calendar_event_members (event_id, user_id) VALUES (?, ?)');
        foreach ($memberIds as $uid) $ins->execute([$eventId, $uid]);
    };

    if ($method === 'GET' && $path === '/api/family/calendar') {
        $m = $getActiveMembership();
        if ($m === null) fhc_json(200, ['ok' => true, 'events' => []]);
        $isAdult = $isAdultRole((string)$m['role']);
        $from = DateTimeImmutable::createFromFormat('!Y-m-d', (string)($_GET['from'] ?? ''));
        $to = DateTimeImmutable::createFromFormat('!Y-m-d', (string)($_GET['to'] ?? ''));
        if (!$from || !$to || $to < $from || $from->diff($to)->days > 62) {
            fhc_json(400, ['ok' => false, 'message' => 'Ask for a date range of up to 62 days.']);
        }
        $toEnd = $to->setTime(23, 59, 59);
        $stmt = $pdo->prepare(
            "SELECT e.*, (SELECT GROUP_CONCAT(em.user_id) FROM fhc_calendar_event_members em WHERE em.event_id = e.id) AS member_csv
             FROM fhc_calendar_events e
             WHERE e.family_id = ? AND e.starts_at <= ?
               AND ((e.repeat_rule = 'none' AND COALESCE(e.ends_at, e.starts_at) >= ?)
                    OR (e.repeat_rule <> 'none' AND (e.repeat_until IS NULL OR e.repeat_until >= ?)))"
        );
        $stmt->execute([$m['family_id'], $toEnd->format('Y-m-d H:i:s'), $from->format('Y-m-d 00:00:00'), $from->format('Y-m-d')]);
        $events = [];
        foreach ($stmt->fetchAll() as $e) {
            $memberIds = $e['member_csv'] ? explode(',', (string)$e['member_csv']) : [];
            // Children see events for everyone and events that include them.
            if (!$isAdult && $memberIds && !in_array($userId, $memberIds, true)) continue;
            $start = new DateTimeImmutable((string)$e['starts_at']);
            $length = $e['ends_at'] ? (new DateTimeImmutable((string)$e['ends_at']))->getTimestamp() - $start->getTimestamp() : null;
            $until = $e['repeat_until'] ? (new DateTimeImmutable((string)$e['repeat_until']))->setTime(23, 59, 59) : null;
            $limit = $until && $until < $toEnd ? $until : $toEnd;
            $occurrences = [];
            if ($e['repeat_rule'] === 'none') {
                $occurrences[] = $start;
            } elseif ($e['repeat_rule'] === 'weekly') {
                $o = $start;
                if ($o < $from) {
                    $weeks = intdiv((int)$start->diff($from)->days, 7);
                    $o = $start->modify("+$weeks weeks");
                }
                for (; $o <= $limit; $o = $o->modify('+1 week')) $occurrences[] = $o;
            } else {
                $day = (int)$start->format('j');
                $cursor = $start->modify('first day of this month');
                if ($cursor < $from->modify('first day of this month')) $cursor = $from->modify('first day of this month')->setTime((int)$start->format('G'), (int)$start->format('i'));
                for ($i = 0; $i < 4 && $cursor <= $limit; $i++, $cursor = $cursor->modify('first day of next month')) {
                    // A month without that day (the 31st in April) is skipped.
                    if ($day > (int)$cursor->format('t')) continue;
                    $o = $cursor->setDate((int)$cursor->format('Y'), (int)$cursor->format('n'), $day);
                    if ($o >= $start && $o <= $limit) $occurrences[] = $o;
                }
            }
            foreach ($occurrences as $o) {
                $oEnd = $length !== null ? $o->modify("+$length seconds") : null;
                if (($oEnd ?? $o) < $from || $o > $toEnd) continue;
                $events[] = [
                    'id' => $e['id'],
                    'source' => 'family',
                    'title' => $e['title'],
                    'notes' => $e['notes'] ?? '',
                    'location' => $e['location'],
                    'starts_at' => $o->format('Y-m-d\TH:i'),
                    'ends_at' => $oEnd ? $oEnd->format('Y-m-d\TH:i') : null,
                    'all_day' => (bool)$e['all_day'],
                    'repeat' => $e['repeat_rule'],
                    'repeat_until' => $e['repeat_until'],
                    // Editing a repeating event edits the whole series from its first date.
                    'series_starts_at' => $start->format('Y-m-d\TH:i'),
                    'series_ends_at' => $e['ends_at'] ? (new DateTimeImmutable((string)$e['ends_at']))->format('Y-m-d\TH:i') : null,
                    'member_ids' => $memberIds,
                    'can_edit' => $isAdult || $e['created_by_user_id'] === $userId,
                ];
            }
        }
        // Sports events (starts_at is the same local "YYYY-MM-DDTHH:MM" text).
        $sp = $pdo->prepare('SELECT s.id, s.title, s.kind, s.starts_at, s.location, t.name AS team_name
                             FROM fhc_sports_events s INNER JOIN fhc_sports_teams t ON t.id = s.team_id
                             WHERE s.family_id = ?');
        $sp->execute([$m['family_id']]);
        foreach ($sp->fetchAll() as $s) {
            $raw = substr(str_replace(' ', 'T', (string)$s['starts_at']), 0, 16);
            $o = DateTimeImmutable::createFromFormat('Y-m-d\TH:i', $raw);
            if (!$o || $o < $from || $o > $toEnd) continue;
            $events[] = [
                'id' => $s['id'], 'source' => 'sports', 'title' => $s['team_name'] . ': ' . $s['title'],
                'notes' => '', 'location' => $s['location'], 'starts_at' => $o->format('Y-m-d\TH:i'), 'ends_at' => null,
                'all_day' => false, 'repeat' => 'none', 'repeat_until' => null, 'member_ids' => [], 'can_edit' => false,
            ];
        }
        usort($events, static fn($a, $b) => [$a['starts_at'], $a['title']] <=> [$b['starts_at'], $b['title']]);
        fhc_json(200, ['ok' => true, 'events' => $events]);
    }

    if ($method === 'POST' && $path === '/api/family/calendar') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(400, ['ok' => false, 'message' => 'Create or join a family first.']);
        $in = $calendarInput(fhc_read_json_body(), $pdo, (string)$m['family_id']);
        $id = bin2hex(random_bytes(16));
        $pdo->beginTransaction();
        $pdo->prepare(
            'INSERT INTO fhc_calendar_events (id, family_id, created_by_user_id, title, notes, location, starts_at, ends_at, all_day, repeat_rule, repeat_until)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([$id, $m['family_id'], $userId, $in['title'], $in['notes'], $in['location'], $in['starts_at'], $in['ends_at'], $in['all_day'], $in['repeat_rule'], $in['repeat_until']]);
        $saveCalendarMembers($pdo, $id, $in['member_ids']);
        $pdo->commit();
        fhc_json(200, ['ok' => true, 'id' => $id]);
    }

    if (($method === 'POST' || $method === 'DELETE') && preg_match('#^/api/family/calendar/([a-f0-9]+)$#i', $path, $matches)) {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(404, ['ok' => false, 'message' => 'Event not found.']);
        $find = $pdo->prepare('SELECT created_by_user_id FROM fhc_calendar_events WHERE id = ? AND family_id = ?');
        $find->execute([$matches[1], $m['family_id']]);
        $owner = $find->fetchColumn();
        if ($owner === false) fhc_json(404, ['ok' => false, 'message' => 'Event not found.']);
        // The person who added an event, or any adult, can change or remove it.
        if ($owner !== $userId && !$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only an adult or the person who added this event can change it.']);
        if ($method === 'DELETE') {
            $pdo->prepare('DELETE FROM fhc_calendar_event_members WHERE event_id = ?')->execute([$matches[1]]);
            $pdo->prepare('DELETE FROM fhc_calendar_events WHERE id = ?')->execute([$matches[1]]);
            fhc_json(200, ['ok' => true]);
        }
        $in = $calendarInput(fhc_read_json_body(), $pdo, (string)$m['family_id']);
        $pdo->beginTransaction();
        $pdo->prepare(
            'UPDATE fhc_calendar_events SET title = ?, notes = ?, location = ?, starts_at = ?, ends_at = ?, all_day = ?, repeat_rule = ?, repeat_until = ? WHERE id = ?'
        )->execute([$in['title'], $in['notes'], $in['location'], $in['starts_at'], $in['ends_at'], $in['all_day'], $in['repeat_rule'], $in['repeat_until'], $matches[1]]);
        $saveCalendarMembers($pdo, $matches[1], $in['member_ids']);
        $pdo->commit();
        fhc_json(200, ['ok' => true]);
    }

    if ($method === 'GET' && $path === '/api/family/sports') {
        $m = $getActiveMembership();
        if ($m === null) fhc_json(200, ['ok' => true, 'teams' => [], 'events' => [], 'checklist' => [], 'contacts' => [], 'messages' => []]);
        $fid = $m['family_id'];
        $teams = $pdo->prepare('SELECT * FROM fhc_sports_teams WHERE family_id = ? ORDER BY created_at ASC');
        $teams->execute([$fid]);
        $events = $pdo->prepare('SELECT * FROM fhc_sports_events WHERE family_id = ? ORDER BY starts_at ASC');
        $events->execute([$fid]);
        $check = $pdo->prepare('SELECT * FROM fhc_sports_checklist WHERE family_id = ? ORDER BY created_at ASC');
        $check->execute([$fid]);
        $contacts = $pdo->prepare('SELECT * FROM fhc_sports_contacts WHERE family_id = ? ORDER BY created_at ASC');
        $contacts->execute([$fid]);
        $msgs = $pdo->prepare("SELECT id, team_id, family_id, sender_id, body, created_at,
                    IF(attachment_media_id IS NULL, NULL, CONCAT(family_id, '/', attachment_media_id)) AS attachment_path
             FROM fhc_team_chat_messages WHERE family_id = ? ORDER BY created_at ASC LIMIT 100");
        $msgs->execute([$fid]);
        fhc_json(200, [
            'ok' => true,
            'teams' => $teams->fetchAll(),
            'events' => $events->fetchAll(),
            'checklist' => array_map(static function (array $r): array { $r['critical'] = (bool)$r['critical']; $r['packed'] = (bool)$r['packed']; return $r; }, $check->fetchAll()),
            'contacts' => $contacts->fetchAll(),
            'messages' => $msgs->fetchAll(),
        ]);
    }

    if ($method === 'POST' && $path === '/api/family/sports/team') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null || !$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can add teams.']);
        $body = fhc_read_json_body();
        $id = bin2hex(random_bytes(16));
        $pdo->prepare('INSERT INTO fhc_sports_teams (id, family_id, name, league) VALUES (?, ?, ?, ?)')
            ->execute([$id, $m['family_id'], trim((string)($body['name'] ?? '')), trim((string)($body['league'] ?? ''))]);
        fhc_json(201, ['ok' => true, 'id' => $id]);
    }

    if ($method === 'POST' && $path === '/api/family/sports/event') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null || !$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Forbidden.']);
        $body = fhc_read_json_body();
        $id = bin2hex(random_bytes(16));
        $pdo->prepare('INSERT INTO fhc_sports_events (id, team_id, family_id, kind, title, starts_at, location) VALUES (?, ?, ?, ?, ?, ?, ?)')
            ->execute([$id, (string)($body['teamId'] ?? ''), $m['family_id'], in_array($body['kind'] ?? '', ['practice', 'game', 'tournament'], true) ? $body['kind'] : 'practice', trim((string)($body['title'] ?? '')), trim((string)($body['when'] ?? '')), trim((string)($body['location'] ?? ''))]);
        fhc_json(201, ['ok' => true, 'id' => $id]);
    }

    if ($method === 'POST' && $path === '/api/family/sports/message') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(403, ['ok' => false, 'message' => 'Forbidden.']);
        $body = fhc_read_body();
        $teamId = (string)($body['teamId'] ?? '');
        $text = mb_substr(trim((string)($body['body'] ?? '')), 0, 4000);
        $team = $pdo->prepare('SELECT id FROM fhc_sports_teams WHERE id = ? AND family_id = ?');
        $team->execute([$teamId, $m['family_id']]);
        if (!$team->fetch()) fhc_json(404, ['ok' => false, 'message' => 'Team not found.']);
        if ($text === '' && !isset($_FILES['file'])) fhc_json(400, ['ok' => false, 'message' => 'Write a message or attach a photo.']);
        $attachmentId = isset($_FILES['file']) ? $storeUpload((string)$m['family_id'], 'photo') : null;
        $id = bin2hex(random_bytes(16));
        $pdo->prepare('INSERT INTO fhc_team_chat_messages (id, team_id, family_id, sender_id, body, attachment_media_id) VALUES (?, ?, ?, ?, ?, ?)')
            ->execute([$id, $teamId, $m['family_id'], $userId, $text, $attachmentId]);
        fhc_json(201, ['ok' => true, 'id' => $id]);
    }

    // --- 9. Maintenance ---
    if ($method === 'GET' && $path === '/api/family/maintenance') {
        $m = $getActiveMembership();
        if ($m === null) fhc_json(200, ['ok' => true, 'items' => []]);
        $stmt = $pdo->prepare('SELECT * FROM fhc_maintenance_items WHERE family_id = ? ORDER BY created_at DESC');
        $stmt->execute([$m['family_id']]);
        $items = array_map(static function (array $r): array {
            $r['monthly_cost_cents'] = $r['monthly_cost_cents'] !== null ? (int)$r['monthly_cost_cents'] : null;
            return $r;
        }, $stmt->fetchAll());
        fhc_json(200, ['ok' => true, 'items' => $items]);
    }

    if ($method === 'POST' && $path === '/api/family/maintenance') {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null || !$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Only adults can add maintenance items.']);
        $body = fhc_read_json_body();
        $id = bin2hex(random_bytes(16));
        $section = in_array($body['section'] ?? '', ['vehicles', 'home', 'subscriptions'], true) ? (string)$body['section'] : 'vehicles';
        $cost = is_numeric($body['monthlyCost'] ?? null) ? (int)round((float)$body['monthlyCost'] * 100) : null;
        $pdo->prepare('INSERT INTO fhc_maintenance_items (id, family_id, section, title, detail, due_on, monthly_cost_cents) VALUES (?, ?, ?, ?, ?, ?, ?)')
            ->execute([$id, $m['family_id'], $section, trim((string)($body['title'] ?? '')), trim((string)($body['detail'] ?? '')), !empty($body['dueOn']) ? $body['dueOn'] : null, $cost]);
        fhc_json(201, ['ok' => true, 'id' => $id]);
    }

    if ($method === 'POST' && preg_match('#^/api/family/maintenance/([a-f0-9]+)/toggle$#i', $path, $matches)) {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null || !$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Forbidden.']);
        $body = fhc_read_json_body();
        $handled = !empty($body['handled']);
        $pdo->prepare('UPDATE fhc_maintenance_items SET handled_at = ? WHERE id = ? AND family_id = ?')
            ->execute([$handled ? gmdate('Y-m-d H:i:s') : null, $matches[1], $m['family_id']]);
        fhc_json(200, ['ok' => true]);
    }
}

// 4. Google Play notifications and reconciliation (no session; own authentication)
if (str_starts_with($path, '/api/billing/play/')) {
    $cfg = fhc_load_config();
    $play = fhc_play_cfg($cfg);
    if ($cfg === null || $play === null) fhc_json(503, ['ok' => false, 'error' => 'billing_unavailable']);
    $pdo = fhc_db($cfg);

    if ($method === 'POST' && $path === '/api/billing/play/rtdn') {
        if (!fhc_play_rtdn_authorized($play)) fhc_json(401, ['ok' => false, 'error' => 'unauthorized']);
        $raw = (string)file_get_contents('php://input', false, null, 0, 65537);
        if (strlen($raw) > 65536) fhc_json(413, ['ok' => false, 'error' => 'too_large']);
        $msg = json_decode($raw, true)['message'] ?? null;
        $messageId = (string)($msg['messageId'] ?? ($msg['message_id'] ?? ''));
        if ($messageId === '' || strlen($messageId) > 128) fhc_json(400, ['ok' => false, 'error' => 'bad_message']);
        $data = json_decode((string)base64_decode((string)($msg['data'] ?? ''), true), true);
        $token = (string)($data['subscriptionNotification']['purchaseToken'] ?? '');
        if (($data['packageName'] ?? $play['package']) !== $play['package'] || !preg_match('/^[A-Za-z0-9._-]{1,4096}$/', $token)) {
            fhc_json(200, ['ok' => true, 'status' => 'ignored']); // test pings and other notification kinds
        }
        // Store it durably before saying yes to Google. If this insert fails, Google
        // gets an error and sends it again; if processing below fails, the stored
        // row is retried by reconciliation.
        $ins = $pdo->prepare('INSERT IGNORE INTO fhc_billing_rtdn_inbox (message_id, token_hash, purchase_token) VALUES (?, ?, ?)');
        $ins->execute([$messageId, hash('sha256', $token), $token]);
        $q = $pdo->prepare('SELECT * FROM fhc_billing_rtdn_inbox WHERE message_id = ?');
        $q->execute([$messageId]);
        $row = $q->fetch();
        if ($ins->rowCount() === 0 && in_array($row['status'], ['done', 'failed'], true)) fhc_json(200, ['ok' => true, 'status' => 'duplicate']);
        // The notification only says something changed: ask Google for the current state.
        fhc_json(200, ['ok' => true, 'status' => fhc_play_process_inbox($pdo, $play, $row)]);
    }
    if ($method === 'POST' && $path === '/api/billing/play/reconcile') {
        $key = (string)($play['reconcile_key'] ?? '');
        if (strlen($key) < 32 || !hash_equals($key, (string)($_SERVER['HTTP_X_RECONCILE_KEY'] ?? ''))) fhc_json(401, ['ok' => false, 'error' => 'unauthorized']);
        // 1. Stored notifications not yet handled (crash, busy, Google down, not yet bound).
        // F004 (Codex audit 20261210): selecting the oldest 200 by received_at let a
        // backlog of >=200 old 'unbound' (unknown-token) rows starve newer 'pending'
        // (bound, known-token) notifications forever — the same stale rows were
        // re-picked every run. Fix: give each class its own bounded slice so neither
        // starves the other, and rotate by attempts ASC (least-attempted first) so a
        // row processed this run yields to not-yet-attempted rows next run. attempts
        // is an integer bumped on every pass by fhc_play_process_inbox, so the
        // rotation is exact regardless of TIMESTAMP's one-second resolution (ordering
        // by updated_at alone does not rotate when many rows are touched in the same
        // second). unbound rows age out to 'failed' after 7 days, so unknown-token
        // recovery is preserved and the backlog drains over repeated runs.
        // updated_at/received_at/message_id are stable tie-breaks within one attempts
        // bucket.
        $sel = "ORDER BY attempts ASC, updated_at ASC, received_at ASC, message_id ASC LIMIT 100";
        $pendingRows = $pdo->query("SELECT * FROM fhc_billing_rtdn_inbox WHERE status = 'pending' $sel")->fetchAll();
        $unboundRows = $pdo->query("SELECT * FROM fhc_billing_rtdn_inbox WHERE status = 'unbound' $sel")->fetchAll();
        $inbox = array_merge($pendingRows, $unboundRows);
        $msgs = ['done' => 0, 'pending' => 0, 'unbound' => 0, 'failed' => 0];
        foreach ($inbox as $msg) $msgs[fhc_play_process_inbox($pdo, $play, $msg)]++;
        // 2. Every token that can still change or still owes Google an acknowledgement:
        // unacknowledged, any state other than long-expired, or expired in the last 7 days.
        $rows = $pdo->prepare("SELECT purchase_token FROM fhc_play_purchases WHERE superseded = 0
            AND (acknowledged = 0 OR state <> 'SUBSCRIPTION_STATE_EXPIRED' OR expiry_at IS NULL OR expiry_at > ?)
            ORDER BY updated_at LIMIT 500");
        $rows->execute([gmdate('Y-m-d H:i:s', time() - 7 * 86400)]);
        $done = 0; $failed = 0;
        foreach ($rows->fetchAll(PDO::FETCH_COLUMN) as $t) {
            // A failed check changes nothing: no grant is added or removed on a Google error.
            fhc_play_apply($pdo, $play, (string)$t, null)['ok'] ? $done++ : $failed++;
        }
        fhc_json(200, ['ok' => true, 'checked' => $done, 'failed' => $failed, 'notifications' => $msgs]);
    }
    fhc_json(404, ['ok' => false, 'error' => 'not_found']);
}

fhc_json(404, [
    'ok' => false,
    'error' => 'not_found',
    'path' => $path,
]);
