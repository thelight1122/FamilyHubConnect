<?php
declare(strict_types=1);

/**
 * Family Hub Connect — Zero-Supabase PHP Front Controller for Namecheap cPanel.
 *
 * Guarantees JSON responses for /api and /api/* (never SPA HTML fallback).
 * Loads runtime configuration from outside public_html (e.g. /home/<user>/config/fhc-staging.php).
 */

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');
header('X-Content-Type-Options: nosniff');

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

function fhc_user_payload(array $row): array
{
    return [
        'id' => $row['id'],
        'email' => $row['email'],
        'display_name' => $row['display_name'] !== '' ? $row['display_name'] : $row['email'],
        'family_role' => $row['family_role'] === 'child' ? 'child' : 'adult',
        'avatar_url' => $row['avatar_url'] ?? '',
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

function fhc_current_session(PDO $pdo, array $cfg): ?array
{
    $cookieName = fhc_cookie_name($cfg);
    $rawToken = $_COOKIE[$cookieName] ?? '';
    if (!is_string($rawToken) || strlen($rawToken) !== 64 || !ctype_xdigit($rawToken)) {
        return null;
    }
    $tokenHash = hash('sha256', $rawToken);
    $stmt = $pdo->prepare(
        'SELECT s.id AS session_id, s.csrf_token, s.expires_at,
                u.id, u.email, u.display_name, u.family_role, u.avatar_url
         FROM fhc_sessions s
         INNER JOIN fhc_users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP()
         LIMIT 1'
    );
    $stmt->execute([$tokenHash]);
    $row = $stmt->fetch();
    return is_array($row) ? $row : null;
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
        $email = strtolower(trim((string)($body['email'] ?? '')));
        $password = (string)($body['password'] ?? '');

        $stmt = $pdo->prepare(
            'SELECT id, email, password_hash, display_name, family_role, avatar_url FROM fhc_users WHERE email = ? LIMIT 1'
        );
        $stmt->execute([$email]);
        $user = $stmt->fetch();
        if (!is_array($user) || !password_verify($password, (string)$user['password_hash'])) {
            fhc_json(401, ['ok' => false, 'message' => 'Invalid email or password.']);
        }

        $sess = fhc_create_session($pdo, $cfg, (string)$user['id']);
        fhc_json(200, [
            'ok' => true,
            'csrf_token' => $sess['csrf_token'],
            'user' => fhc_user_payload($user),
        ]);
    }

    if ($method === 'POST' && $path === '/api/auth/logout') {
        $session = fhc_current_session($pdo, $cfg);
        if ($session !== null) {
            fhc_require_csrf($session);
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
        $body = fhc_read_json_body();
        $role = ($body['family_role'] ?? '') === 'child' ? 'child' : 'adult';
        $upd = $pdo->prepare('UPDATE fhc_users SET family_role = ? WHERE id = ?');
        $upd->execute([$role, $session['id']]);
        $session['family_role'] = $role;
        fhc_json(200, ['ok' => true, 'user' => fhc_user_payload($session)]);
    }
}

fhc_json(404, [
    'ok' => false,
    'error' => 'not_found',
    'path' => $path,
]);
