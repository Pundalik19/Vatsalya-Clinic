# Vatsalya Mother and Child Care Clinic

This Expo/React Native and PHP/MySQL project supports two independently branded clinic deployments: Vatsalya (the default) and DR.TANVIS_EYECARE. Each deployment has its own app identity, API configuration, and database. Do not configure either deployment to use the Dr Pratik Care or MultiClinic database.

## What is included

- Vatsalya-branded public clinic pages, appointment information, and a tenant-aware public booking flow.
- A clinic workspace with owner, admin, doctor, receptionist, and custom roles; server-side permission checks and per-user permission overrides.
- Admins can grant module-level view, add, edit, and delete rights; prescription dose-master access is a separate grant, and the tenant API enforces each permission.
- Tenant-scoped, audited reports show appointments by doctor, service, and specialty alongside clinic financial summaries. Public booking collects the same specialty and service selections as staff booking.
- Tenant-scoped patients, appointments, visits, revenue, expenses, and seminar APIs, with transactional user activity logs.
- Patient-linked prescriptions, clinic-managed medicine and dose masters, clinician-entered directions, and printable PDF output; prescriptions remain separate from bills and payments.
- Integer auto-increment IDs for clinics, patients, appointments, visits, revenue entries, expenses, and seminars. `profiles.id` is a numeric display ID; `profiles.user_id` and tenant IDs remain UUIDs for internal references. Tenant workspace screens format numeric patient IDs as `PAT000001` and retain the stored `patient_code` for compatibility.
- Two appointment sessions per day, with the supplied Mapusa clinic hours seeded by the tenant migration.
- A build-time `dr-tanvi` profile for a separate eye-care website and staff workspace, including Panaji and Healthway Hospital locations, ophthalmologist scheduling, and a separate database seed.
- Management date entry and display use `DD/MM/YYYY`; appointment, visit, and availability-block timestamps are validated and saved in UTC using clinic-local Asia/Kolkata time.
- Android-ready Expo configuration. iOS release work is intentionally deferred.

The public website can be previewed without an API, but appointment submission remains disabled until a separately hosted Vatsalya API, database, and verified domain are configured. This repository is not a production release: several inherited screens and workflows remain disabled until they are explicitly converted and tested for tenant isolation.

## Database and API setup

1. Provision a new, empty MySQL database and dedicated database user for Vatsalya. Never point it at either existing Dr Pratik database or the Dr Tanvi database.
2. Import `backend/database.sql`.
3. Apply these migrations once, in order:
   - `backend/migrations/20261209_multi_tenant_foundation.sql`
   - `backend/migrations/20261210_tenant_integrity_constraints.sql`
   - `backend/migrations/20261211_public_tenant_booking.sql`
   - `backend/migrations/20261212_profile_display_ids.sql`
   - `backend/migrations/20261213_appointment_specialties.sql`
   - `backend/migrations/20261214_clinic_prescriptions.sql`
   - `backend/migrations/20261215_ophthalmology_specialty.sql`
   - `backend/migrations/20261217_appointment_slot_settings.sql`
   - `backend/migrations/20261217_prescription_templates.sql`
   - `backend/migrations/20261218_vatsalya_schedule_repair.sql`
4. Bootstrap the clinic owner using a trusted, private process. Register the owner's account, retrieve its `profiles.user_id`, and verify whether the tenant migration already created its membership. If it did not, add that user to `tenant_memberships` for the seeded Vatsalya tenant with the `owner` role before exposing the app publicly. For example, after replacing the placeholder with the verified profile UUID:

   `profiles.id` is the numeric display ID; membership links must use `profiles.user_id` (the UUID). Do not use the display ID in tenant membership SQL.

   ```sql
   INSERT INTO tenant_memberships (tenant_id, user_id, role)
   SELECT t.id, '<owner-profile-user-id>', 'owner'
   FROM tenants t
   WHERE t.slug = 'vatsalya'
     AND NOT EXISTS (
       SELECT 1 FROM tenant_memberships m
       WHERE m.tenant_id = t.id AND m.user_id = '<owner-profile-user-id>'
     );
   ```

   Do not grant owner access through public self-registration.
5. Copy `backend/api/config.example.php` to `backend/api/config.php`. Set unique Vatsalya database credentials, a high-entropy application key, the API origin, and the allowed website origins. Keep `enabled_legacy_actions` empty and `allow_user_tenant_creation` false (the API denies self-service workspace creation by default).
6. Publish the `_vatsalya-clinic-verification` TXT record returned by the API, verify the hostname, and separately configure website hosting and HTTPS/TLS. A domain name has not yet been supplied, so no production domain is configured here.

The migrations seed the Vatsalya tenant and Mapusa clinic schedules in the dedicated database. The final schedule repair migration restores the supplied Vatsalya hours if a deployment has no active schedule entries. Do not apply `20261216_dr_tanvi_deployment_seed.sql` to the Vatsalya database. The owner membership is intentionally a controlled deployment step. After the owner is bootstrapped, clinic owners and administrators can create staff accounts directly in Staff & access. Share initial passwords privately; staff can change their password in Account & security. Public self-registration does not grant clinic membership or owner access.

## Separate Dr Tanvi deployment

The Dr Tanvi profile is a separate deployment, not another clinic inside Vatsalya's database. It shares the application code and workflows but has its own branding, specialty, clinic locations, API credentials, and database. Its web build uses the `/drtanvi` base path, so it can be served from a `drtanvi` folder under the same website domain as Vatsalya.

1. Provision a new empty MySQL database and dedicated database user for Dr Tanvi. Import `backend/database.sql`.
2. Apply the migrations in order: `20261209_multi_tenant_foundation.sql`, `20261210_tenant_integrity_constraints.sql`, `20261211_public_tenant_booking.sql`, `20261212_profile_display_ids.sql`, `20261213_appointment_specialties.sql`, `20261214_clinic_prescriptions.sql`, `20261215_ophthalmology_specialty.sql`, `20261216_dr_tanvi_deployment_seed.sql`, `20261217_appointment_slot_settings.sql`, and `20261217_prescription_templates.sql`. The `20261216` migration is only for this new Dr Tanvi database; it renames the seeded tenant and configures the two clinic locations and their schedules.
3. Copy `backend/api/config.dr-tanvi.example.php` to `backend/api/config.php` in the dedicated API deployment. Set its database credentials, high-entropy secrets, actual API URL, and allowed website origin. Do not reuse the Vatsalya API configuration or secrets.
4. Privately create the owner's account, retrieve the matching `profiles.user_id`, then insert or verify an `owner` membership against tenant slug `dr-tanvis-eye-care`. For example, after replacing the placeholder with the verified profile UUID:

   ```sql
   INSERT INTO tenant_memberships (tenant_id, user_id, role)
   SELECT t.id, '<owner-profile-user-id>', 'owner'
   FROM tenants t
   WHERE t.slug = 'dr-tanvis-eye-care'
     AND NOT EXISTS (
       SELECT 1 FROM tenant_memberships m
       WHERE m.tenant_id = t.id AND m.user_id = '<owner-profile-user-id>'
     );
   ```

   Never grant owner access through public self-registration. `allow_user_tenant_creation` is explicitly false in the Tanvi API example; no owner account is included in the migration.
5. Set `EXPO_PUBLIC_API_URL` to the dedicated Dr Tanvi API URL for a connected build. Keep it separate from Vatsalya's API URL; the example uses a placeholder domain. Do not configure Tanvi's build to use the Vatsalya API.
6. Upload the **contents** of `dist-dr-tanvi/`, including `.htaccess`, into `public_html/drtanvi/` (or the matching `drtanvi` folder under your website document root). The site will then be available at `https://<your-domain>/drtanvi/`. Do not add another nested `dist-dr-tanvi` folder. The API remains a separate deployment/database; its CORS `allowed_origins` entry should be the shared website origin (scheme and domain only, without `/drtanvi`).

Build the subfolder version from PowerShell:

```powershell
$env:EXPO_PUBLIC_CLINIC_BRAND = 'dr-tanvi'
$env:EXPO_PUBLIC_API_URL = 'https://<your-dr-tanvi-api-domain>/api/index.php'
npx expo export --platform web --output-dir dist-dr-tanvi
```

If the Tanvi API is not configured yet, omit its URL and keep the build disconnected; login, booking submission, and clinic data will not work until a dedicated API is available.

The database migration seeds the clinics and appointment schedules from the supplied clinic profile. It does not create clinician accounts or prepopulate medication, dose, or prescription templates. The clinic's authorised clinician should review and enter its own prescription master.

## Android app and local preview

Use Node.js 22.13 or newer.

```powershell
Copy-Item .env.example .env
# Set EXPO_PUBLIC_API_URL in .env to the Vatsalya API URL when it is available.
npm ci
npm run lint
npm run typecheck
npx expo start
```

## Static website build

The exported static website is in `dist/`. Rebuild it after source changes with:

```powershell
npm run build:web
```

For Apache-based static hosting, the export includes `public/.htaccess` to resolve extensionless and dynamic Expo routes on direct navigation and refresh. Upload the contents of `dist/` to the website document root, including the hidden `.htaccess` file. Without these rewrite rules, in-app navigation may work while refreshing a nested route returns the host's 404 page.

The web build is a static preview; appointment booking stays disabled until the Vatsalya API and verified domain are configured.

To export the separate Dr Tanvi web build from PowerShell, configure `.env` for the Tanvi API and select the profile at build time:

```powershell
$env:EXPO_PUBLIC_CLINIC_BRAND = 'dr-tanvi'
npx expo export --platform web --output-dir dist-dr-tanvi
```

Upload the contents of `dist-dr-tanvi/` to the Dr Tanvi website host, not the Vatsalya host. The default profile remains Vatsalya; build it explicitly with `$env:EXPO_PUBLIC_CLINIC_BRAND = 'vatsalya'` and `npm run build:web`.

For Android device testing, use Expo Go for the web-compatible preview, or build a development client when native-module functionality needs to be tested. Production Android builds require a configured EAS project, signing credentials, and a release profile; none are included in this repository.

## Validation

The GitHub Actions workflow runs frontend lint, TypeScript checks, Expo configuration and web export, PHP syntax checks, and tenant schema/API integration tests against disposable MySQL databases. Run the PHP integration tests locally only against a disposable test database:

```powershell
php backend/tests/legacy_route_policy_test.php
php backend/tests/tenant_schema_test.php
php backend/tests/tenant_api_integration_test.php
php backend/tests/dr_tanvi_seed_test.php
```

## Production launch blockers

- Select and configure the clinic's domain, DNS, hosting, HTTPS/TLS, API endpoint, database, secrets, and Android signing/build profile.
- Keep inherited reports, attachments, exports, email/background jobs, and other legacy routes disabled until each is replaced with a tenant-scoped, permission-checked, audited implementation.
- Review consent and privacy wording with the clinic; configure secure backups, restore drills, monitoring, and incident response.
- Run staging acceptance using synthetic patient data and verify staff permissions, audit logs, booking concurrency, and Android behavior before using real patient data.
