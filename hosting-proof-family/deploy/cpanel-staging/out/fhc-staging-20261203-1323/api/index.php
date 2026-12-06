<?php
declare(strict_types=1);

/**
 * Family Hub Connect — Thin PHP Front Controller for Namecheap cPanel Staging.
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
    // Standard isolated cPanel layout: /home/<user>/releases/<release>/api/index.php -> /home/<user>/config/fhc-staging.php
    $candidates[] = dirname(__DIR__, 3) . '/config/fhc-staging.php';
    // Fallback if deployed directly under /home/<user>/public_html/<domain>/api/index.php
    $candidates[] = dirname(__DIR__, 4) . '/config/fhc-staging.php';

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

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/api', PHP_URL_PATH);
$path = is_string($uriPath) ? rtrim($uriPath, '/') : '/api';
if ($path === '') {
    $path = '/api';
}

if ($method === 'GET' && $path === '/api/health') {
    $cfg = fhc_load_config();
    $dbReachable = false;
    if ($cfg !== null && isset($cfg['db']['dsn'], $cfg['db']['user'], $cfg['db']['pass'])) {
        try {
            $pdo = new PDO(
                (string)$cfg['db']['dsn'],
                (string)$cfg['db']['user'],
                (string)$cfg['db']['pass'],
                [
                    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                    PDO::ATTR_TIMEOUT => 3,
                ]
            );
            $pdo->query('SELECT 1');
            $dbReachable = true;
        } catch (Throwable) {
            $dbReachable = false;
        }
    }

    fhc_json(200, [
        'ok' => true,
        'service' => 'family-hub-connect',
        'env' => $cfg['app_env'] ?? 'unconfigured',
        'php_version' => PHP_VERSION,
        'config_loaded' => $cfg !== null,
        'db_reachable' => $dbReachable,
    ]);
}

fhc_json(404, [
    'ok' => false,
    'error' => 'not_found',
    'path' => $path,
]);
