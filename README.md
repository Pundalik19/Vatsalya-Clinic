# Vatsalya Mother and Child Care Clinic

This is a separate Expo/React Native and PHP/MySQL project for Vatsalya in Mapusa. It has its own source tree, app identifiers, tenant data, and database setup. Do not configure it to use the Dr Pratik Care or MultiClinic database.

## What is included

- Vatsalya-branded public clinic pages, appointment information, and a tenant-aware public booking flow.
- A clinic workspace with owner, admin, doctor, receptionist, and custom roles; server-side permission checks and per-user permission overrides.
- Tenant-scoped patients, appointments, visits, revenue, expenses, and seminar APIs, with transactional user activity logs.
- Integer auto-increment IDs for clinics, patients, appointments, visits, revenue entries, expenses, and seminars. User and tenant identities remain UUIDs.
- Two appointment sessions per day, with the supplied Mapusa clinic hours seeded by the tenant migration.
- Android-ready Expo configuration. iOS release work is intentionally deferred.

The public website can be previewed without an API, but appointment submission remains disabled until a separately hosted Vatsalya API, database, and verified domain are configured. This repository is not a production release: several inherited screens and workflows remain disabled until they are explicitly converted and tested for tenant isolation.

## Database and API setup

1. Provision a new, empty MySQL database and dedicated database user for Vatsalya. Never point it at either existing Dr Pratik database.
2. Import `backend/database.sql`.
3. Apply these migrations once, in order:
   - `backend/migrations/20261209_multi_tenant_foundation.sql`
   - `backend/migrations/20261210_tenant_integrity_constraints.sql`
   - `backend/migrations/20261211_public_tenant_booking.sql`
4. Bootstrap the clinic owner using a trusted, private process. Register the owner's account, retrieve its `profiles.user_id`, and verify whether the tenant migration already created its membership. If it did not, add that user to `tenant_memberships` for the seeded Vatsalya tenant with the `owner` role before exposing the app publicly. For example, after replacing the placeholder with the verified profile UUID:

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
5. Copy `backend/api/config.example.php` to `backend/api/config.php`. Set unique Vatsalya database credentials, a high-entropy application key, the API origin, and the allowed website origins. Keep `enabled_legacy_actions` empty.
6. Publish the `_vatsalya-clinic-verification` TXT record returned by the API, verify the hostname, and separately configure website hosting and HTTPS/TLS. A domain name has not yet been supplied, so no production domain is configured here.

The migrations seed the Vatsalya tenant and Mapusa clinic schedules in the dedicated database. The owner membership is intentionally a controlled deployment step. Staff should register their own accounts and be added by the clinic owner through the staff-management flow.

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

The web build is a static preview; appointment booking stays disabled until the Vatsalya API and verified domain are configured.

For Android device testing, use Expo Go for the web-compatible preview, or build a development client when native-module functionality needs to be tested. Production Android builds require a configured EAS project, signing credentials, and a release profile; none are included in this repository.

## Validation

The GitHub Actions workflow runs frontend lint, TypeScript checks, Expo configuration and web export, PHP syntax checks, and tenant schema/API integration tests against disposable MySQL databases. Run the PHP integration tests locally only against a disposable test database:

```powershell
php backend/tests/legacy_route_policy_test.php
php backend/tests/tenant_schema_test.php
php backend/tests/tenant_api_integration_test.php
```

## Production launch blockers

- Select and configure the clinic's domain, DNS, hosting, HTTPS/TLS, API endpoint, database, secrets, and Android signing/build profile.
- Complete tenant-safe implementations and end-to-end tests for any inherited reports, attachments, exports, email/background jobs, and other screens before enabling those legacy routes.
- Review consent and privacy wording with the clinic; configure secure backups, restore drills, monitoring, and incident response.
- Run staging acceptance using synthetic patient data and verify staff permissions, audit logs, booking concurrency, and Android behavior before using real patient data.
