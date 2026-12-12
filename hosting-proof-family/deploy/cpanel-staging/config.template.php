<?php
declare(strict_types=1);

/**
 * Outside-webroot staging configuration template for Namecheap cPanel.
 * - SubMinder target account: Stellar18 / server241 (MariaDB 11.4.13; published Stellar mail limit 50/hr/domain).
 * - Family Hub target account (working assumption): StellarBus18 / business151 (MariaDB 11.4.13).
 * Keep each product's sessions, config, database, and media root strictly separate per account.
 * Deploy to: /home/<cpanel_user>/config/<app>-staging.php (chmod 0640).
 * NEVER commit populated credentials or place this file inside public_html.
 */
return [
    'app_env' => 'staging',
    // Canonical staging host/origin; do NOT derive deployment identity from arbitrary Host headers.
    'canonical_host' => '[STAGING-SUBDOMAIN-SELECTED-IN-CPANEL]',
    'app_origin' => 'https://[STAGING-SUBDOMAIN-SELECTED-IN-CPANEL]',
    // Host-specific proxy trust only; never blindly trust X-Forwarded-* headers.
    'trusted_proxies' => [],
    'db' => [
        'dsn' => 'mysql:host=localhost;port=3306;dbname=[CPANEL_DB_NAME];charset=utf8mb4',
        'user' => '[CPANEL_RUNTIME_DB_USER]', // Least-privilege: SELECT, INSERT, UPDATE, DELETE only
        'pass' => '[SET_OUTSIDE_REPO]',
    ],
    'session' => [
        // __Host- prefix requires: HTTPS Secure=true, Path='/', and NO Domain attribute (domain => null).
        // Provider/framework must enforce these exact attributes on Set-Cookie.
        'cookie_name' => '__Host-app_session',
        'path' => '/',
        'domain' => null,
        'lifetime_sec' => 1800,
        'secure' => true,
        'httponly' => true,
        'samesite' => 'Lax',
    ],
    'storage' => [
        'private_media_root' => '/home/[CPANEL_USER]/private_media/[APP]-staging', // chmod 0750
        'max_upload_bytes' => 10 * 1024 * 1024, // 10 MB per file
    ],
    // Password reset emails use this mailbox (create it in cPanel > Email Accounts).
    // /api/health shows mail.transport = smtp once host is filled in.
    'smtp' => [
        'host' => '[VERIFIED_CPANEL_SMTP_HOST]',
        'port' => 465,
        'encryption' => 'smtps',
        'user' => '[STAGING_MAILBOX]',
        'pass' => '[SET_OUTSIDE_REPO]',
        'from' => '[STAGING_MAILBOX]',
    ],
    // Meal ideas (and later the AI Tutor) come from a small open model served by
    // Ollama on a machine you control (e.g. gemma3:1b). Leave url empty until it
    // exists; the app then says the AI is not connected. Keep Ollama off the
    // open internet: only this server should reach it.
    'ai' => [
        'url' => '', // e.g. 'https://ai.example.internal' (Ollama, /api/chat)
        'model' => 'gemma3:1b',
        'token' => '', // optional: sent as "Authorization: Bearer <token>" to a proxy in front of Ollama
        'timeout_sec' => 60,
    ],
    // Google Play subscriptions. Leave out (or leave 'package' empty) to keep billing off.
    // The service account key file must live OUTSIDE the webroot, readable only by PHP,
    // and the account needs only the Play Console permissions for this app's orders.
    'play' => [
        'package' => '', // e.g. 'online.familyhubconnect.app'
        // Closed product => base plan => allowed offer IDs map. null means no offer.
        // Configure only after the matching Play products/offers are ready:
        // ['family_hub_premium' => ['premium-monthly' => [null, 'premium-monthly-trial'], 'premium-yearly' => [null]]]
        // Legacy flat base-plan lists are rejected; no offers are implicitly allowed.
        'products' => [],
        'service_account_json' => '', // absolute path outside the webroot
        'rtdn' => [
            'audience' => '', // the push endpoint URL set on the Pub/Sub subscription
            'push_email' => '', // the push subscription's service account email
        ],
        'reconcile_key' => '', // 32+ random characters, sent by the daily cron as X-Reconcile-Key
    ],
    // Outside-webroot config only; prefer a restricted Stripe key with the documented API permissions.
    'stripe' => [
        'secret_key' => '', 'webhook_secret' => '', 'account_id' => '',
        'managed_payments'=>true,'tax_code'=>'txcd_10103000',
    'api_version' => '2026-11-18.endive',
        'prices' => [], // monthly => price_..., yearly => price_...; empty disables Stripe
        'unit_amounts' => ['monthly'=>999,'yearly'=>9999], // USD cents, verified against Stripe Price
        'trial_days' => 7, // first eligible family, monthly only
        'success_url' => 'https://[STAGING-SUBDOMAIN-SELECTED-IN-CPANEL]/more/subscription?checkout=success',
        'cancel_url' => 'https://[STAGING-SUBDOMAIN-SELECTED-IN-CPANEL]/more/subscription?checkout=cancel',
        'reconcile_key' => '', // 32+ random characters; private hourly cron uses X-Reconcile-Key
        'live_activation_approved' => false, // owner-reviewed tax, risk/revocation policy, sandbox acceptance first
    ],
    'staging_access' => [
        // Server-controlled synthetic test cohort only; no unrestricted public paywall bypass
        'allowlist_emails' => [],
    ],
];
