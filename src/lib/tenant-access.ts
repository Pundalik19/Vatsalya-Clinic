export const clinicModules = [
  'appointments',
  'patients',
  'visits',
  'prescriptions',
  'revenue',
  'expenses',
  'seminars',
] as const;

export type ClinicModule = (typeof clinicModules)[number];
export type ClinicPermissionAction = 'view' | 'create' | 'update' | 'delete';
export type ClinicModulePermissions = Record<ClinicPermissionAction, boolean> & {
  master_manage?: boolean;
};

export type ClinicUpcomingAppointment = {
  id: string | number;
  patient_id: string | number;
  appointment_at: string;
  service_type: string;
  status: string;
  patient_name: string;
  patient_code: string;
  clinic_name: string;
};

export function formatPatientDisplayId(value: number | string | null | undefined) {
  const id = String(value ?? '').trim();
  return /^\d+$/.test(id) ? `PAT${id.padStart(6, '0')}` : '—';
}

export type ClinicDashboard = {
  tenant: { id: string; slug: string; name: string; role: string };
  counts: Record<ClinicModule, number | null>;
  overview?: {
    appointmentsToday: number | null;
    pendingCaseCount: number | null;
    upcomingSeminars: number | null;
    revenueThisMonth: number | string | null;
    expensesThisMonth: number | string | null;
  };
  upcomingAppointments?: ClinicUpcomingAppointment[] | null;
  financialTotals?: {
    revenueCollected: number | string | null;
    billedTotal: number | string | null;
    pendingBalance: number | string | null;
    pendingCases: number | string | null;
    expensesTotal: number | string | null;
  };
  permissions?: Record<ClinicModule, ClinicModulePermissions>;
  sharedPermissions?: Record<'clinics.view' | 'audit.view' | 'reports.view', boolean>;
};
