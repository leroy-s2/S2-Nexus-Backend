# Current app versions API and static administrator

The VM runs only the Node.js/PostgreSQL API. The administrator is a static site published separately from this repository to GitHub Pages. Each app stores one current version and download URL; publishing replaces both without release history or push delivery.

## Run locally

Requirements: Node.js 22+, npm and PostgreSQL 16+.

1. Run `npm ci` and create a dedicated PostgreSQL database/user.
2. Copy `.env.example` to `.env`; set `DATABASE_URL` and `ADMIN_USERNAME`.
3. Run `npm run password`. Enter at least 12 characters; input is hidden. Copy the resulting `scrypt$...` hash into `ADMIN_PASSWORD_HASH` in `.env`, inside single quotes.
4. Run `npm run migrate`, `npm run build`, then `npm start` for the API at `http://localhost:3000`.
5. In another terminal, run `npm run build:admin` and `npm run preview:admin`.
6. Open `http://localhost:5174` and sign in. `ADMIN_ORIGIN` defaults to that exact origin in development.

The API no longer serves `/admin/` or static assets. For a different local API address, set `API_BASE_URL` when running `npm run build:admin`. Rebuild the static site when the address changes. The preview server binds to loopback and serves generated files only.

## Publish administrator to GitHub Pages

In `.github/workflows/release.yaml`, fill the single public API destination:

```yaml
env:
  dominio: 'https://api.your-domain.com'
```

This is the backend API origin: include HTTPS, without a trailing slash or path. It is not the Pages website domain. Empty/invalid values fail the workflow before publishing. No actual production domain has been supplied in this repository.

In the repository Settings → Pages, select **GitHub Actions** as the source. The workflow runs on pushes to `main` or manually. It publishes only `dist-admin`, with repository-relative assets, generated public API configuration and `.nojekyll`. It does not publish `.env`, server files, database settings or credentials. No `CNAME` is created.

On the API server, configure:

```dotenv
NODE_ENV=production
PUBLIC_ORIGIN=https://api.your-domain.com
ADMIN_ORIGIN=https://YOUR-USER.github.io
ALLOWED_ORIGINS=https://YOUR-USER.github.io
```

`ADMIN_ORIGIN` is the administrator website's scheme and host, without `/repository/`. `ALLOWED_ORIGINS` lists exact public catalog origins, comma-separated. Replace these examples with your actual Pages/custom origins. Both frontends may share one origin. Restart the API after changing its private environment configuration.

If the administrator must remain on HTTP, explicitly allow that origin in the API's private `.env`:

```dotenv
ADMIN_ORIGIN=http://lrydev.me
ALLOW_HTTP_ADMIN_ORIGIN=true
```

`PUBLIC_ORIGIN` must still use HTTPS in production. The opt-in changes only the administrator-origin validation; CORS still accepts exactly `ADMIN_ORIGIN`. It does not enable another domain, change the public API URL, or require a new static build. Restart the API after changing these values.

Changing `dominio` requires rebuilding/redeploying the static administrator. Configure the same API origin in the catalog repository's `release.yaml`. GitHub Actions has not been run or deployed by this local change.

## Administrator workflow and authentication

Register an app with its display name and stable identifier, then choose **Register new version** and enter only version and download link. A newly registered app has no public version until published. Use a direct file URL; the backend neither hosts nor fetches files, and preview/authentication links may not download directly.

Login returns an opaque eight-hour Bearer session token. The static administrator holds it only in JavaScript memory and sends it with `Authorization: Bearer ...`; it never stores it in a URL, localStorage, sessionStorage or cookies. Refreshing/closing the page signs you out. Logout revokes the token; restarting the API invalidates all sessions. This works across Pages/API domains without third-party cookies.

Administrator CORS and requests accept only `ADMIN_ORIGIN`; preflight permits the required methods/headers. Public reads use `ALLOWED_ORIGINS` without credentials. Passwords/hashes remain server-only, never in `dominio` or Pages configuration. Login attempts are limited to ten per minute per connection IP; the sample reverse proxy does not trust forwarded client IPs.

## Public API for installed apps and catalog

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

Both endpoints remain public. The optional version query prevents requesting a link for a different version after a concurrent administrator update.

| Status | Meaning |
| --- | --- |
| 200 | Current version or download pair |
| 400 | Invalid request |
| 404 | Unknown app or no current version |
| 409 | Requested version changed; check again |
| 500 | Service/database failure; retry later |

Responses use `Cache-Control: no-store`. `/health` reports process liveness, without querying PostgreSQL. Native apps compare the received version with their installed version on launch, at a bounded active interval, or on manual check; obtain the link only if different and show a local notification. Remember the notified version to avoid repeated alerts. Native permissions/browser opening are implemented in each Android project, separately.

## Deploy the API on a small VM

Configure `.env`, migrate and build, then run Node behind an HTTPS reverse proxy; examples are in `deploy/`. Use a dedicated PostgreSQL user, keep `.env` readable only by the service user, and back up PostgreSQL. Pool size is capped at three connections. VM capacity has not been load-tested. No remote deployment is performed by these files.

## Checks

```sh
npm test
npm run typecheck
npm run build
npm run build:admin
```

Production static build: `dominio=https://api.your-domain.com npm run build:pages`.

Set `TEST_DATABASE_URL` to a dedicated disposable local database to include the PostgreSQL/real-HTTP integration test. The test creates and drops its own schema only, verifies current-record replacement/reconnect persistence and cross-origin Bearer administration. Without that variable it is explicitly skipped.
