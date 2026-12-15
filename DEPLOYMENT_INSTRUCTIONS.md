# CountMe Deployment Guide

CountMe has three runtime components: a Laravel 12 API, a static React/Vite frontend, and a private Python face-matcher service. Keep the face matcher reachable only from the API network. Camera and location access require HTTPS in browsers.

## Runtime layout

```text
Browser ──HTTPS──> Static frontend host
Browser ──HTTPS──> Laravel API ──private HTTPS/network──> Face matcher
                         │
                         ├── MySQL or PostgreSQL
                         ├── Queue worker
                         └── Laravel scheduler
```

The SPA can be hosted on its own domain or served from `backend/public`. For independent deploys, set `VITE_API_URL` to the API base ending in `/api` and set `FRONTEND_URL` / `CORS_ALLOWED_ORIGINS` on the API. Laravel's CORS allowlist must contain the exact frontend origin.

## 1. Laravel API

Requirements: PHP 8.2+, Composer 2, and MySQL 8 or PostgreSQL. SQLite is suitable for local development and small single-process trials; use a managed relational database for concurrent institutional traffic.

```sh
cd backend
composer install --no-dev --optimize-autoloader
cp .env.example .env
php artisan key:generate
php artisan migrate --force
php artisan countme:create-super-admin
```

Set deployment secrets in the host environment or an untracked `.env`; never commit them. At minimum configure:

```ini
APP_ENV=production
APP_DEBUG=false
APP_URL=https://api.example.edu
FRONTEND_URL=https://countme.example.edu
CORS_ALLOWED_ORIGINS=https://countme.example.edu

DB_CONNECTION=mysql
DB_HOST=database.internal
DB_PORT=3306
DB_DATABASE=countme
DB_USERNAME=countme_app
DB_PASSWORD=<managed-secret>

QUEUE_CONNECTION=database
SESSION_DRIVER=database
CACHE_STORE=database
MAIL_MAILER=smtp
MAIL_HOST=<smtp-host>
MAIL_PORT=587
MAIL_USERNAME=<smtp-user>
MAIL_PASSWORD=<managed-secret>
MAIL_FROM_ADDRESS=<verified-sender>

FACE_MATCHER_URL=https://face.internal.example.edu
FACE_MATCHER_TOKEN=<shared-random-secret>
```

Keep `APP_KEY` stable across deploys and instances. Laravel's configured cipher is AES-256-CBC; changing the key without retaining the prior key makes encrypted face references unreadable. `FACE_MATCHER_TOKEN` must match the matcher environment and must not be sent to the browser. Configure HTTPS between services when the network is not private.

Build frontend assets separately when serving through Laravel:

```sh
cd frontend
npm ci
npm run build
```

Publish `frontend/dist` to a static host with SPA fallback to `index.html`, or copy the generated contents into `backend/public` as part of the release. Set `VITE_API_URL=https://api.example.edu/api` at build time for a cross-origin API. The same-origin deployment can use the `/api` default.

## 2. Face matcher service

Build `backend/face-matcher/Dockerfile` and run one or more private instances. Supply `FACE_MATCHER_TOKEN`; keep port 8100 internal. The container downloads and checksum-verifies the YuNet and SFace ONNX model files. Do not expose the matcher directly to browsers or the public internet.

The matcher processes submitted frames in memory and does not retain them after the request. Web server upload handling can temporarily spool request bodies to disk, so configure temporary storage and access controls accordingly. Enrolled reference images are encrypted by Laravel using `APP_KEY` and the configured AES-256-CBC cipher. Keep the existing consent flow and lecturer fallback available.

## 3. Queue and scheduler

Run the queue worker as a supervised process, separate from web requests:

```sh
cd backend
php artisan queue:work --tries=3 --timeout=90
```

Run Laravel's scheduler every minute (cron, platform scheduler, or a supervised `php artisan schedule:work` process):

```cron
* * * * * cd /srv/countme/backend && php artisan schedule:run >/dev/null 2>&1
```

The queue sends guardian notifications and other deferred mail. The scheduler runs retention jobs, including inactive face-reference cleanup. Use a queue backend and worker capacity sized for class-change peaks, when attendance messages can arrive in bursts.

## 4. Release and operations

For each release:

1. Back up the database and deploy API code.
2. Run `composer install --no-dev --optimize-autoloader` and `php artisan migrate --force` once for the release, not from every web process.
3. Build and publish the frontend; ensure its API base and CORS origin match the deployed API.
4. Restart queue workers and clear/rebuild Laravel config, route, and view caches.
5. Verify `GET /up`, sign in, confirm student portal access, and complete a check-in and guardian notification path in a controlled environment.

Run Laravel behind a production web server/PHP-FPM or the hosting platform's supported PHP runtime. Do not use `php artisan serve` as the public production web server. Keep `storage/` and `bootstrap/cache/` writable by the application user, restrict database and matcher ingress, and monitor worker failures, API latency and matcher availability.

## 5. Student portal and clearance

Students need an active `STUDENT` account whose email matches the email on their student record. Authorized HOD/Super Admin users can issue a portal password-setup link from the Students page. The exam attendance threshold defaults to 75% and is configurable in System Settings. Docket verification recalculates current eligibility, so a docket becomes invalid if later attendance/session data changes.
