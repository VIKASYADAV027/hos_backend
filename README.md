# Hospital Management System — REST API Backend

Production-ready JSON REST API built with **Node.js (22+ LTS, ES Modules)**, **Express 5**, and **Neon Serverless PostgreSQL**.

No frontend/UI is included—this service exposes clean `/api/v1/...` endpoints including read-only analytics and alert endpoints ready for dashboard charts.

## Tech Stack

- **Runtime:** Node.js 22+ LTS (`"type": "module"`)
- **Framework:** Express 5 (native async error forwarding)
- **Database:** Neon Serverless PostgreSQL (`@neondatabase/serverless` — `neon()` for queries, `Pool` for transactions)
- **Validation:** Zod
- **Security & Auth:** JWT (`jsonwebtoken`), `bcryptjs`, `helmet`, `cors`, `express-rate-limit`
- **Logging:** `morgan` + structured startup/shutdown JSON logs

## Project Structure

```text
src/
  config/         # env.js (Zod-validated env vars), db.js (Neon client & Pool)
  db/             # schema.sql, seed.sql, init.js, seed.js
  middleware/     # auth.js, validate.js, errorHandler.js, notFound.js
  utils/          # apiError.js, response.js, pagination.js
  modules/
    auth/         # POST /login, GET /me
    users/        # Admin-only POST /, GET /
    patients/     # POST /, GET /, GET /:id, PATCH /:id, POST/DELETE /:patientId/relatives
    relatives/    # GET /by-phone/:phone, GET /shared
    symptoms/     # GET /, POST /, PATCH /:id, DELETE /:id (Admin)
    diagnoses/    # POST /, GET /, PATCH /:id/status
    products/     # GET /, POST / (Admin), PATCH /:id (Admin)
    dashboard/    # Read-only KPIs, chart series, and low-stock alerts
  app.js
  server.js
```

## Response Envelope

All endpoints return a consistent JSON structure:

**Success:**
```json
{
  "success": true,
  "data": {},
  "meta": null
}
```

**Error:**
```json
{
  "success": false,
  "message": "Validation failed",
  "errors": []
}
```

## Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` and fill in your **Neon** PostgreSQL connection string and a strong `JWT_SECRET`:

```bash
cp .env.example .env
```

On Windows PowerShell:
```powershell
Copy-Item .env.example .env
```

Example `DATABASE_URL`:
```env
DATABASE_URL=postgresql://neondb_owner:PASSWORD@ep-cool-name-123456.us-east-2.aws.neon.tech/neondb?sslmode=require
```

### 3. Initialize Schema & Seed Data

```bash
npm run db:init
npm run db:seed
```

The seed script is idempotent (`ON CONFLICT DO NOTHING`) and creates:
- Roles: `Admin`, `Staff`
- Default Admin user from `ADMIN_*` env vars (defaults: username `admin`, email `admin@hospital.local`, password `Admin@12345` — **change in production**)
- 12 common symptoms (`Fever`, `Cough`, `Headache`, `Fatigue`, `Nausea`, `Body Ache`, etc.)
- 7 pre-seeded common medicines (`Paracetamol 500mg`, `Pantoprazole 40mg`, `Amoxicillin 500mg`, `Cetirizine 10mg`, `Ibuprofen 400mg`, `Azithromycin 500mg`, `ORS Powder 21g`)

### 4. Run the Server

```bash
# Development (with built-in Node --watch)
npm run dev

# Production
npm start
```

## API Endpoints Overview

### Health Check
- `GET /health` — Server status and live Neon DB ping

### Auth (`/api/v1/auth`)
- `POST /signup` — Self-register a new `Staff` account (returns JWT + user info)
- `POST /login` — Authenticate using `username`, `email`, or `identifier` + `password`
- `GET /me` — Current authenticated user profile

### Users (`/api/v1/users`) — Admin only
- `POST /` — Create a `Staff` or `Admin` account
- `GET /` — List users (`?role=`, `?is_active=`, `?search=`, `?page=`, `?limit=`)

### Patients (`/api/v1/patients`) — Admin / Staff
- `POST /` — Create patient (supports inline `relatives[]` reusing existing `relative_id` by phone inside a transaction; `Admin` may also pass optional `assigned_to` for an active `Staff` user)
- `GET /` — List patients (`Admin` sees all with `?assigned_to=<staff_id>` and `?unassigned=true` filters; `Staff` sees only patients assigned to them; supports `?search=`, `?gender=`, `?blood_group=`, `?page=`, `?limit=`)
- `GET /patients/:id` — Full patient profile (includes `assigned_to_name`, `assigned_by_name`, `assigned_at`), linked relatives, and diagnosis history. `Admin` can view any patient; `Staff` can only view patients assigned to them (`403` otherwise)
- `PATCH /:id` — Update patient fields
- `PATCH /:id/assign` — **Admin only**: assign or reassign patient to an active `Staff` user (`{ "staff_id": number }`)
- `POST /:patientId/relatives` — Upsert relative by phone and link to patient
- `DELETE /:patientId/relatives/:relativeId` — Unlink relative from patient

### Relatives (`/api/v1/relatives`) — Admin / Staff
- `GET /by-phone/:phone` — Check if a contact number exists and return linked patients
- `GET /shared` — Relatives linked to more than 1 patient (includes `STRING_AGG` patient names)

### Symptoms (`/api/v1/symptoms`) — Admin / Staff
- `GET /` — List master symptoms (`?search=`)
- `POST /` — Create symptom
- `PATCH /:id` — Update symptom
- `DELETE /:id` — Delete symptom (Admin only)

### Diagnoses (`/api/v1/diagnoses`) — Admin / Staff
- `POST /` — Transactional create: inserts diagnosis, attaches symptoms w/ severity, inserts prescribed products, and atomically decrements `products.stock_quantity` (returns `400` and rolls back if stock is insufficient)
- `GET /` — List diagnoses (`?patient_id=`, `?status=`, `?from_date=`, `?to_date=`, `?page=`, `?limit=`)
- `PATCH /:id/status` — Update status (`Active`, `Recovered`, `Under Observation`)

### Products / Medicines (`/api/v1/products`)
- `GET /` — List medicines (Admin / Staff; `?is_common=`, `?category=`, `?search=`, `?low_stock=true`, `?page=`, `?limit=`)
- `POST /` — Add medicine (Admin only)
- `PATCH /:id` — Update details or adjust stock via `stock_quantity` or `stock_adjustment` (Admin only)

### Dashboard Analytics (`/api/v1/dashboard`) — Admin / Staff (Read-only)
- `GET /summary` — `total_patients`, `unassigned_patients`, `total_diagnoses`, `diagnoses_today`, `low_stock_count`, `total_products`
- `GET /charts/diagnosis-status` — Pie chart series: `[{ status, count, percentage }]`
- `GET /charts/diagnoses-today` — Today's breakdown by `diagnosis_title`
- `GET /charts/most-used-products?limit=10` — Top prescribed medicines
- `GET /alerts/low-stock` — Common medicines where `stock_quantity <= reorder_level`

## Example `curl` Requests

### Health check
```bash
curl http://localhost:5000/health
```

### Login
```bash
curl -X POST http://localhost:5000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"Admin@12345"}'
```

### Create a Patient with an Inline Relative
```bash
curl -X POST http://localhost:5000/api/v1/patients \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "full_name": "Aarav Sharma",
    "date_of_birth": "1995-04-12",
    "gender": "Male",
    "phone": "9876543210",
    "blood_group": "O+",
    "relatives": [
      {
        "full_name": "Rajesh Sharma",
        "phone": "9123456789",
        "relationship": "Father",
        "is_emergency": true
      }
    ]
  }'
```

### Create a Diagnosis (with Symptoms & Prescribed Medicines)
```bash
curl -X POST http://localhost:5000/api/v1/diagnoses \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "patient_id": 1,
    "diagnosis_title": "Viral Fever",
    "notes": "Rest and hydration advised for 3 days.",
    "status": "Active",
    "symptoms": [
      { "symptom_id": 1, "severity": "Moderate" },
      { "symptom_id": 3, "severity": "Mild" }
    ],
    "products": [
      { "product_id": 1, "quantity": 10, "dosage_notes": "1 tablet twice daily after food" }
    ]
  }'
```

### Dashboard Summary & Pie Chart
```bash
curl http://localhost:5000/api/v1/dashboard/summary \
  -H "Authorization: Bearer <TOKEN>"

curl http://localhost:5000/api/v1/dashboard/charts/diagnosis-status \
  -H "Authorization: Bearer <TOKEN>"
```
