# CountMe — Geo-QR Attendance System

A secure, web-based attendance management system that combines **dynamic QR verification**, **passive facial biometric liveness**, **geolocation proximity checks**, and **academic performance analytics** to eliminate attendance fraud in tertiary institutions.

---

## 🏗️ Tech Stack

| Layer | Technology |
|---|---|
| Backend API | Laravel 12 (PHP 8.2) + Sanctum Auth |
| Frontend Client | React 19 + TypeScript + Vite + React Router + Recharts |
| Biometrics Service | Python 3.11 + FastAPI + OpenCV (YuNet & SFace ONNX) |
| Database | SQLite for local development; MySQL/PostgreSQL supported; AES-256-CBC encrypted face references |
| External Services | SmsOnlineGH (Ghanaian E.164 SMS) + SMTP Email Verification |

---

## 📁 Project Structure

```
CountMe/
├── backend/          # Laravel 12 API & Business Logic
│   ├── app/
│   │   ├── Http/Controllers/Api/
│   │   ├── Models/
│   │   ├── Services/ (FaceMatcher, CorrelationAnalytics, SmsOnlineGH)
│   │   └── ...
│   ├── database/
│   │   ├── migrations/
│   │   └── seeders/
│   ├── face-matcher/ # Python 3.11 FastAPI OpenCV YuNet + SFace Service
│   └── routes/api.php
│
└── frontend/         # React 19 + TypeScript + Vite SPA
    ├── src/
    │   ├── pages/
    │   │   ├── admin/ (Code-split with React.lazy)
    │   │   ├── lecturer/
    │   │   └── ...
    │   └── lib/api.ts
    └── index.html
```

---

## ✨ Key Features

- 🔐 **Dynamic QR Codes** — 15-second rotating HMAC-SHA256 tokens with a 10-second sliding grace window
- 👤 **Passive Biometric Liveness** — OpenCV YuNet landmark yaw estimation with 3-frame challenge sequences ([Left, Right] or [Right, Left])
- 🎯 **Deep Metric Feature Matching** — SFace 128-dimensional embedding extraction and cosine similarity verification ($\ge 0.363$)
- 🔒 **Biometric Data Privacy** — Zero probe-image disk persistence in RAM, reference images encrypted at rest via AES-256-CBC
- 📍 **Geolocation Geofencing** — Spherical Haversine distance verification with subterranean venue exemption toggle
- 📱 **Zero-Lockout BYOD Architecture** — HTML5 mobile browser compatibility allowing shared or replaced handsets without administrative lockouts
- 📊 **Educational Analytics Engine** — Automated Pearson correlation coefficient ($r$), OLS linear regression, and 4-quadrant at-risk diagnostic segmentation
- **Role-Based Access Control** — Super Admin, HOD, Lecturer, Parent, and invited Student portals with server-side route-role checks
- **Automated checks** — The PHPUnit suite and Vite/TypeScript production build are defined in project tooling.


---

## Student Portal, Clearance and Audit Review

Invited student accounts can review per-course attendance, see the configured clearance threshold, and display an HMAC-signed docket for live verification. Authorized staff can inspect paged audit events and review signals for shared device hashes, repeated failed check-ins, and manual entries. These flags prompt human review; they do not establish fraud.

## 🚀 Getting Started

### Backend (Laravel)

Start MySQL from the XAMPP Control Panel and create a database named `countmedb`
in phpMyAdmin (or use the MySQL command line). Configure the `DB_*` values in
`backend/.env`; the defaults below match a local XAMPP installation with the
default root account.

```bash
cd backend
composer install
cp .env.example .env
php artisan key:generate
php artisan migrate
php artisan countme:create-super-admin
php artisan serve
```

The setup command securely prompts for the initial Super Admin name, email, and
password. It requires a password of at least 12 characters and refuses to create
a second Super Admin. `php artisan db:seed` does not add demo accounts or sample
academic records.

### Frontend (React)

```bash
cd frontend
npm install
npm run dev
```

---

Open http://localhost:5173/ to sign in. Super Admin and HOD accounts go to /admin; Lecturer accounts go to /dashboard; students use /student after an administrator has invited the student email on record. Sign-in credentials are isolated per browser tab.

---

## 👪 Parent Portal and Attendance SMS

Students provide a guardian’s name, email, phone number, and relationship during first face enrollment. In local development, parents can temporarily sign in using only that phone number while SMS sender setup is pending. **Phone-only access is intentionally disabled outside local development** because anyone who knows the number could access linked attendance records. Once SMS is configured, use the verification-code activation flow instead. Parents can view linked students’ attendance and manage SMS attendance alerts in the portal.

To enable SMS, set `SMS_ONLINE_GH_API_KEY` and `SMS_ONLINE_GH_SENDER` in `backend/.env`. The sender name must be approved by SMSOnlineGH. Keep API credentials in the local environment, never in source control. The `.env.example` contains placeholders.

### Face enrollment camera access on a phone

Mobile browsers require HTTPS before they allow a website opened over Wi-Fi to use the camera. For local LAN testing on Windows, run `frontend/setup-lan-https.ps1` in PowerShell and enter the computer's current LAN IP address. This creates local development certificates under the ignored `frontend/certs/` folder.

Install `frontend/certs/countme-lan-root.cer` as a trusted CA certificate on both the computer and phone, then restart Vite and open `https://<computer-LAN-IP>:5173`. Set `FRONTEND_URL` in `backend/.env` to that same HTTPS URL and clear Laravel's config cache with `php artisan config:clear`. The Vite development server proxies API requests over the local computer connection, so the browser uses HTTPS for both the enrollment page and its API calls. The certificate is specific to the current LAN IP; rerun the script if that IP changes. Do not share or commit the generated private key (`countme-lan.pfx`).

The backend uses the database queue by default and schedules a daily purge of inactive student face references (`countme:purge-inactive-student-faces`). Keep both the queue worker and scheduler running alongside the API server:

```bash
cd backend
php artisan queue:work
```

For local development, run the scheduler loop (or configure a cron entry for `php artisan schedule:run` every minute in production):

```bash
cd backend
php artisan schedule:work
```

Apply database changes with `php artisan migrate` before using the parent portal or system settings. Ensure `FACE_MATCHER_URL` and `FACE_MATCHER_TOKEN` are also configured in `backend/.env` for biometric enrollment and check-in.

### Open the local app on a phone

Connect the phone and development computer to the same Wi-Fi or mobile hotspot. Set `FRONTEND_URL` in `backend/.env` to the computer's LAN address, such as `http://172.20.10.7:5173`. Start the frontend with `npm run dev` (Vite listens on network interfaces) and the backend with `php artisan serve --host=0.0.0.0 --port=8000`. Open `http://172.20.10.7:5173` on the phone. The frontend uses the same host on port 8000 for its API. Allow these ports through the computer's firewall if prompted. The LAN address can change when reconnecting to a network.

---

## 📄 License

This project is for academic/prototype purposes.
