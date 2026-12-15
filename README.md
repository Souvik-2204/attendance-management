# Employee Attendance & Salary Management System

Full-stack attendance and payroll web application built for mobile and desktop browsers.

- **Frontend:** React + Vite (`frontend/`) — hosted on **Vercel**
- **Backend:** Node.js + Express (`backend/`) — hosted on **Render**
- **Database:** TiDB Cloud Serverless (MySQL-compatible)

---

## Features

- **Two Roles Only:** Owner (single admin login) and Worker (no self-registration, no HR role).
- **Owner Panel:**
  - Add, view, edit, and deactivate/reactivate workers.
  - Reset worker passwords.
  - View all workers' attendance with exact punch-in and punch-out timestamps.
  - View daily and monthly attendance reports.
  - Review and complete incomplete attendance records.
  - Set and update worker monthly salaries, bonuses, and deductions.
  - Generate, publish, and download monthly salary slips in PDF format.
- **Worker Panel:**
  - Login with Worker ID and password.
  - Punch In / Punch Out using authoritative **backend server time** (mobile/device clocks are ignored).
  - Duplicate punch-ins and invalid punch-outs are blocked.
  - View today's attendance, monthly attendance history, total working hours, present & absent days.
  - View monthly salary details and download published salary slips as PDF.
  - Strict data isolation: workers can only access their own records.

---

## Cloud Deployment Guide (Free Tier)

### Step 1: Database Setup (TiDB Cloud)
1. Create a free Serverless cluster in **TiDB Cloud**.
2. Open **Connect** in your cluster and note:
   - `Host` (`DB_HOST`)
   - `Port` (`4000`)
   - `User` (`DB_USER`)
   - `Password` (`DB_PASSWORD`)
3. Create a database (or use `attendance_payroll`) in TiDB Cloud SQL Editor:
   ```sql
   CREATE DATABASE IF NOT EXISTS attendance_payroll;
   ```
   *(Tables and the single Owner account are created automatically when the backend starts, or you can run `backend/src/db/schema.sql` directly.)*

### Step 2: Backend Deployment (Render)
1. Push this repository to GitHub/GitLab.
2. In **Render**, click **New + -> Web Service** and connect your repository.
3. Set:
   - **Root Directory:** `backend`
   - **Runtime:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
4. Add **Environment Variables** in Render (see `backend/.env.example`):
   - `NODE_ENV=production`
   - `APP_TIMEZONE=Asia/Kolkata` *(or your business timezone)*
   - `COMPANY_NAME=Your Company Name`
   - `FRONTEND_URL=https://your-vercel-domain.vercel.app` *(update after Step 3)*
   - `JWT_SECRET=<random-32+-char-string>`
   - `OWNER_USERNAME=owner`
   - `OWNER_NAME=Business Owner`
   - `OWNER_PASSWORD=<strong-owner-password>`
   - `DB_HOST=<your-tidb-host>`
   - `DB_PORT=4000`
   - `DB_USER=<your-tidb-user>`
   - `DB_PASSWORD=<your-tidb-password>`
   - `DB_NAME=attendance_payroll`
   - `DB_SSL=true`
   - `DB_SSL_REJECT_UNAUTHORIZED=true`
5. Deploy and copy your Render URL (e.g., `https://attendance-api.onrender.com`).
   Verify `https://attendance-api.onrender.com/api/health` returns `{"status":"ok","database":"connected",...}`.

### Step 3: Frontend Deployment (Vercel)
1. In **Vercel**, click **Add New -> Project** and import the same repository.
2. Configure Project Settings:
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Add Environment Variable:
   - `VITE_API_URL=https://attendance-api.onrender.com` *(your Render backend URL, no trailing slash)*
4. Deploy on Vercel, copy your Vercel URL (e.g., `https://your-app.vercel.app`), and paste it into `FRONTEND_URL` on Render (then redeploy/restart Render if needed).

---

## Local Development

### Backend
```bash
cd backend
cp .env.example .env
# Edit .env with your TiDB Cloud (or local MySQL) credentials
npm install
npm run dev
```

### Frontend
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```
