# Production Setup

Production runs on the same cPanel stack as staging: the PHP API in
`hosting-proof-family/deploy/cpanel-staging/api/` and a MariaDB database
built from the files in `hosting-proof-family/sql/`.

The step-by-step launch list lives in the Claude Doc
"Family Hub Connect: Production Launch Checklist". In short:

1. Create a separate production MariaDB database and user in cPanel. Never
   reuse the staging database.
2. Apply the SQL files in order, ending with `mariadb114_loan_repayments.sql`,
   before uploading the API.
3. Write the production config file (database, site address, session length) as
   `config/fhc-staging.php` in a `config` folder above the site folder: that is
   the only name and place the API reads. Keep it out of reach of the web.
   Include `storage.private_media_root`: a folder outside `public_html` that the
   web server can write (chmod 0750), for family photos and voice memos. Use a
   different folder from staging.
   Fill in `app_origin` (the site address used in password reset links) and the
   `smtp` section (a cPanel mailbox, port 465, `smtps`) so reset emails can send.
   `/api/health` shows `mail.transport` and `mail.app_origin_set`.
4. Build the bundle with `package-release.ps1`; it refuses to package a build
   that mentions an outside backend.
5. Keep a copy of the coming-soon page so launch can be undone.

Deploy history and checks are in `hosting-proof-family/deploy/cpanel-staging/TOTEM.md`.
