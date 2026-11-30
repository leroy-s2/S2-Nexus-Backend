# Current app versions API

A small Node.js/PostgreSQL service that stores one current version and download URL per app. The same process serves the administrator console. Publishing replaces the current pair; it does not keep release history or send push messages.

## Run locally

Requirements: Node.js 22+, npm and PostgreSQL 16+.

1. Install dependencies: `npm ci`.
2. Create a dedicated PostgreSQL user and database. Keep its password outside source control.
3. Copy `.env.example` to `.env`. Set `DATABASE_URL`, `ADMIN_USERNAME` and the generated password hash.
4. Run `npm run password`. Type a password of at least 12 characters; input is hidden. Copy only the resulting `scrypt$...` line into `ADMIN_PASSWORD_HASH` in `.env`, inside single quotes.
5. Run `npm run migrate`, then `npm run build` and `npm start`.
6. Open `http://localhost:3000/admin/` and sign in.

For development, use `npm run dev` instead of building. Database migration is explicit and idempotent; the service refuses to start against a missing table.

## Admin workflow

Register an application with a display name and an identifier such as `galleryseek`. The identifier is stable and used by websites and installed apps.

Select **Register new version**, enter **Version** and **Download link**, and save. Both fields replace the current values in one database operation. A new app has no public version until this step is completed.

Use a direct downloadable file URL. The backend neither hosts files nor retrieves or validates the remote file. Preview pages, expired links and links requiring authentication may not download directly.

Sessions expire after eight hours and disappear when the process restarts. Signing out revokes the current session. Admin routes require same-origin requests; writes also require the session's CSRF token. Login attempts are limited to ten per minute per connection IP. Behind the example reverse proxy, this limit is shared because forwarded client IPs are deliberately not trusted.

## Public API

Replace the hostname below with your own domain. Public reads need no account or API key.

```http
GET /api/v1/apps/galleryseek/version
```

```json
{ "version": "1.0.2" }
```

```http
GET /api/v1/apps/galleryseek/download?version=1.0.2
```

```json
{ "version": "1.0.2", "url": "https://files.example/galleryseek.apk" }
```

| Response | Meaning |
| --- | --- |
| 200 | Current version or download pair |
| 400 | Invalid identifier or query |
| 404 | Unknown app or no current version registered |
| 409 | The requested download version changed; check the version again |
| 500 | Database or service failure; retry later |

The download endpoint also works without `?version`. Providing it prevents a client from presenting a link for a different version if the administrator updates the app between requests. API responses use `Cache-Control: no-store`.

`GET /health` reports process liveness; it does not query PostgreSQL.

## Connect installed apps and the website

Each native app configures the API base URL, its stable app identifier and its installed version string. Compare version strings exactly, as requested; any difference is an update signal, including a rollback or spelling change.

On launch, on a manual check, or at a bounded interval while the app is open:

1. Request the version endpoint. On network errors, keep the app usable and retry later.
2. If the version differs, request the download endpoint with that version.
3. On 409, restart the check. On success, show a local notification with the returned URL as the click target.
4. Remember the last notified version to avoid repeated automatic notifications. Opening the notification should launch the browser. Download/install behavior depends on the external host and Android settings.

Native notification permissions and handling must be implemented in each Android project. No Android project is included here, and this backend does not send background notifications.

The website can use these same endpoints for version/link only. Add its exact origin to `ALLOWED_ORIGINS`; credentials are never included in public CORS responses. Descriptions, technical details, screenshots and other editorial content stay local. No changes to the existing website are included in this standalone backend.

## Deploy on a small VM

Set `NODE_ENV=production`, `PUBLIC_ORIGIN=https://your-domain.example`, `HOST=127.0.0.1`, and the allowed website origins. Production rejects HTTP download links and requires HTTPS for the public origin. Cookies are HttpOnly, SameSite=Strict and Secure in production.

Run PostgreSQL on the VM with a dedicated minimally privileged database user. The application pool is capped at three connections. Tune PostgreSQL's total memory/connections for the other services on your 1 GB VM; capacity has not been load-tested.

Run `npm ci`, migrate and build before starting. Put an HTTPS reverse proxy in front of `127.0.0.1:3000`. The `deploy/` examples show Caddy and systemd configuration; replace their placeholders and install them yourself. Neither script deploys or connects to a remote server.

Keep `.env` readable only by the service user. When changing credentials, restart the service to invalidate existing admin sessions. Back up PostgreSQL before operational changes: there is no built-in version history or rollback catalog.

## Checks

```sh
npm test
npm run typecheck
npm run build
```

Without `TEST_DATABASE_URL`, the PostgreSQL integration test is explicitly skipped. To run every test, point it at a dedicated disposable local database:

```sh
TEST_DATABASE_URL=postgresql://test_user@127.0.0.1:5432/apps_test npm test
```

The integration test creates a unique schema, verifies replacement, concurrent atomic updates, reconnect persistence and real HTTP authentication/public reads, then drops its schema. It never drops the database.
