# Academia–Industry Collaboration Portal

Simple PHP + PDO + MySQL backend integrated with the existing frontend.

## Project Locations

- **PHP Backend:** `backend/` (front controller at `backend/public/index.php`, modules in `backend/src/modules/`)
- **MySQL Schema:** `database/schema.sql`
- **Frontend:** Root directory (`*.html`, `scripts/`, `styles/`, `shared/`), configured in `scripts/api-client.js` to call `http://127.0.0.1:8000` (or `http://localhost:8000`)

## Prerequisites & Setup Dependencies

- **PHP 8.2+** with extensions: `pdo_mysql`, `mbstring`, `openssl`, `fileinfo`, `json`, `session`
  - Note: On this system, `php` is not on `PATH`, while PHP 8.2.12 is installed at `C:\xampp\php\php.exe`. `cd backend && npm run dev` uses [bin/dev.js](backend/bin/dev.js) to locate `php` on `PATH` or fall back to `C:\xampp\php\php.exe` and start PHP's built-in server (`-S 127.0.0.1:8000 -t public public/index.php`). For direct `php` CLI commands, add `C:\xampp\php` to `PATH` or use `C:\xampp\php\php.exe`.
- **MySQL 8.0** running locally (not currently on `PATH`; `mysql.exe` is present under `C:\Program Files\MySQL\MySQL Server 8.0\bin\`).
- **Node.js & npm** (for running the terminal `npm` scripts).

## 1. Create and Import the MySQL Database

Create the database and import `database/schema.sql` using MySQL:

```sql
CREATE DATABASE IF NOT EXISTS academia_collaboration
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
USE academia_collaboration;
```

Then run `database/schema.sql` from your MySQL client or CLI:

```powershell
mysql -u root -p academia_collaboration < database\schema.sql
```

## 2. Configure Local Backend Environment

Copy `backend\.env.example` to `backend\.env` and fill in your MySQL settings (never commit real credentials):

```powershell
Copy-Item backend\.env.example backend\.env
```

Required values in `backend/.env`:
- `DB_HOST=127.0.0.1`
- `DB_PORT=3306`
- `DB_NAME=academia_collaboration`
- `DB_USER=<your-mysql-user>`
- `DB_PASSWORD=<your-mysql-password>`
- `FRONTEND_ORIGIN=http://127.0.0.1:3000,http://localhost:3000`

## 3. Provision a Platform Admin Account (CLI Only)

Public Admin registration is disabled. Provision an admin account securely using PHP CLI after importing the schema:

```powershell
cd backend
php bin/provision-admin.php --email admin@example.org --name "Portal Admin" --password "<strong-password>"
```

## 4. Run With Two Terminals

**Terminal 1 — Frontend** (run from the project root `d:\academia_collaboration`):
- The existing root `package.json` defines `"start": "node server.js"` (it was preserved intact and does not have a `"dev"` script):

```powershell
npm start
```

- Frontend URL: `http://127.0.0.1:3000`

**Terminal 2 — PHP Backend** (run from `d:\academia_collaboration\backend`):

```powershell
cd backend
npm run dev
```

- Backend API URL: `http://127.0.0.1:8000`
- Health Check: `http://127.0.0.1:8000/api/v1/health`

## API Modules

- `backend/src/modules/auth.php` — Registration, login, logout, session info, catalog, approved institutions
- `backend/src/modules/student.php` — Profile, documents, certificate-backed skills, opportunities, applications, trainings, internships, events, portfolio
- `backend/src/modules/faculty.php` — Profile, approved opportunities & FDPs/trainings, collaborations, research/engagements, events, activities
- `backend/src/modules/company.php` — Profile, opportunities & trainings, applicant review, internships, training capacity/registrations, events & representatives, collaborations, reports
- `backend/src/modules/institute.php` — Profile, student/faculty verification, company post review & audience routing, credential verification, applications, internships, faculty activities, event requests, reports
- `backend/src/modules/admin.php` — Institute/company verification, user/organization access management, role/permission updates, opportunity oversight, audit logs, reports
