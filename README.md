# Smart Medi Dispenser — AI-Powered Automatic Medication Management System

Full-stack healthcare IoT platform with an interactive **3D Hardware Architecture** viewer (React 19 + Three.js + React Three Fiber), **Express + Socket.IO + MQTT** backend, **MySQL** relational schema, and **ESP32** firmware.

## Project Structure

- `src/` — React 19 + TypeScript + Vite + Tailwind CSS v4 frontend & interactive 3D Hardware Viewer (`DispenserModel.tsx`, `HardwareViewer.tsx`, `HardwareArchitecture.tsx`, `Platform.tsx`)
- `backend/` — Node.js + Express v5 + Socket.IO + MQTT + JWT + bcrypt API server
- `database/` — Normalized MySQL `schema.sql` and `seed.sql`
- `iot/esp32/` — ESP32 Arduino firmware (`smart_dispenser.ino`)

## Quick Start

### Frontend
```bash
npm install
npm run dev
```

### Backend
```bash
cd backend
npm install
npm run dev
```

### Database
Import `database/schema.sql` and `database/seed.sql` into MySQL.
