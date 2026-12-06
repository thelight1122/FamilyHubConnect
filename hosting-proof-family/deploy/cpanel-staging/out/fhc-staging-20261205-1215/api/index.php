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
            "SELECT m.family_id, m.role, m.display_name, m.joined_at,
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
            'families' => $family,
        ];

        $membersStmt = $pdo->prepare(
            "SELECT family_id, user_id, role, display_name, joined_at AS created_at
             FROM fhc_family_members
             WHERE family_id = ? AND status = 'active'
             ORDER BY joined_at ASC"
        );
        $membersStmt->execute([$familyId]);
        $members = array_map(static function (array $r): array {
            $r['role'] = $r['role'] === 'child' ? 'child' : 'adult';
            return $r;
        }, $membersStmt->fetchAll());

        $choresStmt = $pdo->prepare(
            'SELECT id, family_id, title, assigned_to, points, completed_at, created_at
             FROM fhc_chores WHERE family_id = ? ORDER BY created_at DESC'
        );
        $choresStmt->execute([$familyId]);
        $chores = array_map(static function (array $c): array {
            $c['points'] = (int)$c['points'];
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
        $assignedTo = !empty($body['assignedTo']) ? (string)$body['assignedTo'] : null;
        $id = bin2hex(random_bytes(16));
        $pdo->prepare(
            'INSERT INTO fhc_chores (id, family_id, title, assigned_to, points) VALUES (?, ?, ?, ?, ?)'
        )->execute([$id, $m['family_id'], $title, $assignedTo, $points]);
        fhc_json(201, ['ok' => true, 'id' => $id]);
    }

    if ($method === 'POST' && preg_match('#^/api/family/chores/([a-f0-9]+)/toggle$#i', $path, $matches)) {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null) fhc_json(403, ['ok' => false, 'message' => 'Active family membership required.']);
        $choreId = $matches[1];
        $body = fhc_read_json_body();
        $completed = !empty($body['completed']);
        $stmt = $pdo->prepare(
            'UPDATE fhc_chores SET completed_at = ? WHERE id = ? AND family_id = ?'
        );
        $stmt->execute([$completed ? gmdate('Y-m-d H:i:s') : null, $choreId, $m['family_id']]);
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
        $displayName = trim((string)($body['displayName'] ?? ''));
        $email = strtolower(trim((string)($body['email'] ?? '')));
        $code = strtoupper(bin2hex(random_bytes(4)));
        $codeHash = hash('sha256', $code);
        $id = bin2hex(random_bytes(16));
        $expiresAt = gmdate('Y-m-d H:i:s', time() + 7 * 86400);
        $pdo->prepare(
            'INSERT INTO fhc_family_invites (id, family_id, created_by_user_id, code, code_hash, target_email, role, display_name, expires_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([$id, $m['family_id'], $userId, $code, $codeHash, $email !== '' ? $email : null, $role, $displayName, $expiresAt]);
        fhc_json(201, ['ok' => true, 'code' => $code]);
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
        $pdo->beginTransaction();
        try {
            $pdo->prepare(
                "INSERT INTO fhc_family_members (family_id, user_id, role, display_name, status)
                 VALUES (?, ?, ?, ?, 'active')
                 ON DUPLICATE KEY UPDATE status = 'active', role = VALUES(role), display_name = VALUES(display_name), removed_at = NULL"
            )->execute([$inv['family_id'], $userId, $inv['role'], $inv['display_name'] ?: $session['display_name']]);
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

    if ($method === 'DELETE' && preg_match('#^/api/family/members/([a-f0-9]+)$#i', $path, $matches)) {
        fhc_require_csrf($session);
        $m = $getActiveMembership();
        if ($m === null || !$isAdultRole((string)$m['role'])) fhc_json(403, ['ok' => false, 'message' => 'Forbidden.']);
        $targetUserId = $matches[1];
        if ($targetUserId === $userId) fhc_json(400, ['ok' => false, 'message' => 'You cannot remove yourself.']);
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
                    m.display_name, m.role
             FROM fhc_family_locations l
             INNER JOIN fhc_family_members m ON m.family_id = l.family_id AND m.user_id = l.user_id AND m.status = 'active'
             WHERE l.family_id = ? AND l.sharing_enabled = 1
             ORDER BY l.updated_at DESC"
        );
        $stmt->execute([$m['family_id']]);
        $locations = array_map(static function (array $row): array {
            return [
                'user_id' => $row['user_id'],
                'display_name' => $row['display_name'] !== '' ? $row['display_name'] : 'Family Member',
                'role' => $row['role'] === 'child' ? 'child' : 'adult',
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
        $pdo->prepare('DELETE FROM fhc_family_locations WHERE family_id = ? AND user_id = ?')
            ->execute([$m['family_id'], $userId]);
        fhc_json(200, ['ok' => true]);
    }
}

fhc_json(404, [
    'ok' => false,
    'error' => 'not_found',
    'path' => $path,
]);
