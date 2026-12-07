# Production Setup

Production runs on the same cPanel stack as staging: the PHP API in
`hosting-proof-family/deploy/cpanel-staging/api/` and a MariaDB database
built from the files in `hosting-proof-family/sql/`.

The step-by-step launch list lives in the Claude Doc
"Family Hub Connect: Production Launch Checklist". In short:

1. Create a separate production MariaDB database and user in cPanel. Never
   reuse the staging database.
2. Apply the SQL files in order, ending with `mariadb114_child_usernames.sql`,
   before uploading the API.
3. Write the production `config.php` (database, site address, session length)
   and keep it out of reach of the web.
4. Build the bundle with `package-release.ps1`; it refuses to package a build
   that mentions an outside backend.
5. Keep a copy of the coming-soon page so launch can be undone.

Deploy history and checks are in `hosting-proof-family/deploy/cpanel-staging/TOTEM.md`.
