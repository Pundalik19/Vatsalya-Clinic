# Vatsalya Clinic

One Expo/React Native application and one PHP/MySQL API can serve multiple independent clinics from a single shared database. Each clinic has its own tenant ID, staff memberships, clinic locations, public-site profile, appointment schedule, and patient data. Staff APIs continue to enforce tenant membership and permissions; a public URL path only selects public clinic information and booking.

## Public clinic websites

- `https://<domain>/` and `/book` use the published `vatsalya` public-site profile.
- `https://<domain>/drtanvi/` and `/drtanvi/book` use the tenant whose public-site path is `drtanvi`.
- Other clinics can use any available lowercase path such as `/drmehta/`; no separate website or database is required.
- Public profiles, services, specialties, locations, and schedules come from the shared API/database. An unpublished or unknown path does not fall back to another clinic.
- Appointment bookings resolve the selected public path on the server, then write the appointment and patient under that tenant. The path is not a staff authorization mechanism and does not allow access to another clinic's patient records.

The Apache `.htaccess` included in web exports sends non-file routes to the Expo single-page app so direct loads and refreshes such as `/drtanvi/book` work. Keep the existing API, asset files, and `.htaccess` in the deployed export.

## Shared database setup

Use one MySQL database and one dedicated MySQL user for the shared API. Do not put database credentials in the Expo build, a public-site profile, or a clinic JSON file.

For a new API deployment, copy `backend/api/config.example.php` to `backend/api/config.php` on the server and replace every placeholder there. The example is safe to keep in GitHub; the real config, database password, and application key must remain server-only.

### Existing Vatsalya database

1. Take a verified, restorable backup of the current database before changing its schema.
2. Apply **only once** `backend/migrations/20261219_tenant_public_sites.sql` to the database that already has the Vatsalya tenant migrations through `20261218_vatsalya_schedule_repair.sql`. It publishes the Vatsalya homepage at `/`.
3. Keep the existing server-side `backend/api/config.php` pointed at this shared database. Add the website origin (scheme and hostname, no path) to `allowed_origins` if it is not already allowed. Keep `allow_user_tenant_creation` false and `enabled_legacy_actions` empty.
4. Do not apply `20261216_dr_tanvi_deployment_seed.sql` to the shared Vatsalya database: it is a dedicated-database migration that renames the seeded tenant. For a new empty shared database, import `backend/database.sql`, apply the tenant migrations `20261209` through `20261215`, then `20261217_appointment_slot_settings.sql`, `20261217_prescription_templates.sql`, `20261218_vatsalya_schedule_repair.sql`, and finally `20261219_tenant_public_sites.sql`. Skip `20261216` in this shared-database sequence.
5. Verify the Vatsalya owner is linked to tenant slug `vatsalya` in `tenant_memberships` using the UUID in `profiles.user_id` (not the numeric `profiles.id`). Bootstrap owner access privately; never enable public self-service workspace creation.

The `20261219` migration also publishes `/drtanvi` if a `dr-tanvis-eye-care` tenant already exists in the same database. Otherwise, use the private onboarding process below to create that tenant and its two clinic locations in the shared database.

## Privately enrolling a clinic

The deployment administrator creates clinic workspaces from a trusted shell with access to the shared `backend/api/config.php`. The tool is CLI-only, creates a new tenant, owner membership, public-site profile, clinic locations, schedules, and a tenant audit entry in one transaction. It refuses to overwrite an existing tenant or public path.

1. Create the clinic owner's account through the approved private process, then verify the owner's UUID in `profiles.user_id`.
2. Identify the provisioning operator's UUID in `profiles.user_id` for the audit record. The current system has no global platform-superadmin role; database/server access is therefore restricted to the trusted deployment administrator.
3. Copy the example profile into `backend/examples/` and edit the copy:

   ```powershell
   Copy-Item backend/examples/drtanvi-shared-site.json backend/examples/new-clinic.json
   ```

   Replace both UUID placeholders. Set the tenant slug/name, a globally unique public `path_slug`, the public branding/services/specialties, and each location's address, maps URL, 15- or 30-minute slot length, per-slot capacity, and all 14 weekly schedule sessions. The provided file is an editable public-profile example; it contains no credentials.
4. Run the provisioning tool once:

   ```powershell
   php backend/tools/provision_clinic.php backend/examples/new-clinic.json
   ```

5. Build and deploy the web app once for the shared API. The new path works without a per-clinic build. In staff access, add clinic users to the new tenant only; clinic staff cannot read another tenant's patient records.

For Dr Tanvi, the example creates a **new empty tenant** with path `/drtanvi/`, Panaji and Healthway locations, profile content, and the sample hours. It does not import records from a separate Dr Tanvi database. If that older database contains patient or appointment data that must be retained, do not create a duplicate tenant or run a direct cross-database copy: take backups and prepare a separately verified tenant/patient/clinic mapping and transactional migration first. Existing records must remain in their original tenant until that migration is approved and tested.

For later clinics, copy the example and replace all public details and schedules. Changing a clinic's public content or URL after enrollment is a controlled database update; keep the path unique and update links/DNS only where appropriate. Schedule capacity and hours can also be managed from the authenticated clinic Settings screen.

## Web and Android development

Use Node.js 22.13 or newer.

```powershell
Copy-Item .env.example .env
# Set EXPO_PUBLIC_API_URL to the shared API URL before building.
npm ci
npm run lint
npm run typecheck
npm run build:web
```

Set `EXPO_PUBLIC_API_URL` in the build environment to the shared API URL. It is embedded in the web/mobile client and must not contain database credentials. Upload the contents of `dist/` (including hidden `.htaccess`) to the website document root.

For local development:

```powershell
npx expo start
```

Android release builds still require the configured EAS project, signing credentials, and release profile. The public website uses one build; do not create a separate `dr-tanvi` website build for shared-database clinic routing.

The checked-in frontend environment files contain only `EXPO_PUBLIC_` settings; those values are public in the exported app. Never put database passwords, API keys, or patient data in a frontend environment variable. Keep backend API configuration files with real credentials off GitHub; only the placeholder `backend/api/config.example.php` belongs in the repository.

The checked-in `dist-dr-tanvi/` folder is an archived older export retained for reference. It predates path-based shared-clinic booking and displays a notice that online booking is being connected; do not deploy it. Build the current shared website from source using `npm run build:web`.

## Validation and production readiness

The backend GitHub Actions workflow runs frontend lint/type checks and PHP/MySQL migration and tenant-isolation integration tests. Run PHP tests only against disposable databases:

```powershell
php backend/tests/legacy_route_policy_test.php
php backend/tests/tenant_schema_test.php
php backend/tests/tenant_api_integration_test.php
php backend/tests/dr_tanvi_seed_test.php
```

Before using real patient data, verify backups and restore drills, HTTPS, API configuration, audit logging, staff permissions, booking concurrency, and Android behavior in staging with synthetic data. This code change does not apply migrations to Hostinger or write to a live database.
