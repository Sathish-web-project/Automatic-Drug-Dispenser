# MediMate – Smart Automatic Medicine Dispensing System

Full-stack healthcare IoT platform featuring a public MediMate website, secure backend-validated authentication (`ADMIN` & `CLIENT` RBAC), admin-controlled client user management, an interactive **3D Hardware Architecture** viewer (React 19 + Three.js + React Three Fiber), **Express + Socket.IO + MQTT + SQLite** backend, **MySQL / PostgreSQL** migration schemas, and **ESP32** firmware.

## Project Structure

- `src/` — React 19 + TypeScript + Vite + Tailwind CSS v4 frontend, public MediMate website, auth pages, Admin & Client dashboards, User Management, and interactive 3D Hardware Viewer
- `backend/` — Node.js + Express v5 + SQLite (`node:sqlite`) + Socket.IO + MQTT + JWT (HTTP-only cookies) + bcrypt API server
- `database/` — Normalized MySQL & Supabase PostgreSQL schemas plus safe `medimate_migration.sql`
- `iot/esp32/` — ESP32 Arduino firmware (`smart_dispenser.ino`)

## Setup

### 1. Backend
```bash
cd backend
cp .env.example .env   # Configure JWT_SECRET, ADMIN_EMAIL, ADMIN_INITIAL_PASSWORD
npm install
npm run dev            # Runs on http://localhost:4000
```

The backend automatically initializes the persistent SQLite database (`backend/data/medimate.db`), removes legacy dummy/test accounts safely, and seeds the single authorized `ADMIN` account using bcrypt password hashing.

### 2. Frontend
```bash
npm install
npm run dev            # Runs on http://localhost:8443 (proxies /api -> :4000)
```

Opening the site always loads the **public MediMate landing page** first. Users can sign in as Admin or Client using backend-validated credentials; public registration is disabled.

### 3. External Database Migration (Optional)
Import `database/medimate_migration.sql` on an existing MySQL database (or `database/schema.sql` + `database/seed.sql` for a fresh database, or `database/supabase_users.sql` for PostgreSQL/Supabase).
