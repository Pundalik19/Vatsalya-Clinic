import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type TextStyle } from 'react-native';
import { StaffArea } from '@/components/StaffArea';
import { AppButton, Card, Field, Notice } from '@/components/ui';
import { DateTimeField } from '@/components/DateTimeField';
import { ReportingPeriodFilter } from '@/components/ReportingPeriodFilter';
import { appointmentServices } from '@/constants/appointment-services';
import { clinicBrand, type ClinicSpecialty } from '@/constants/clinic-brand';
import { useAutoRefresh } from '@/hooks/useAutoRefresh';
import { apiDelete, apiGet, apiPatch, apiPost } from '@/lib/api';
import { theme } from '@/constants/theme';
import { formatDateDisplay, formatGoaDateTimeParts, goaDateInput, goaDateIso, goaDateTimeStorage } from '@/lib/dates';
import { formatPatientDisplayId, type ClinicDashboard, type ClinicModule, type ClinicModulePermissions } from '@/lib/tenant-access';
import { getReportingRange, type ReportingPeriod } from '@/lib/reporting-period';

type ModuleName = Exclude<ClinicModule, 'prescriptions'>;
type Row = Record<string, string | number | null | undefined>;
type Clinic = { id: string; name: string; slug?: string };
type Patient = {
  id: number | string;
  full_name: string;
  patient_code: string;
  phone?: string | null;
};
type Doctor = { user_id: string; full_name: string | null; clinical_specialty: ClinicSpecialty | 'both' };
type ClinicSchedule = Clinic & {
  schedules: { day_of_week: number; session_number: number; opens_at: string; closes_at: string; is_active: boolean }[];
};
type ModuleSummary = {
  bill_count?: number | string;
  billed_total?: number | string;
  collected_total?: number | string;
  pending_balance?: number | string;
  pending_cases?: number | string;
  expenses_total?: number | string;
  entry_count?: number | string;
};
type ModulePermissions = ClinicModulePermissions;
type ModuleConfig = {
  title: string;
  listKey: ModuleName;
  create: { key: string; label: string; placeholder?: string; multiline?: boolean }[];
  update: { key: string; label: string; placeholder?: string; multiline?: boolean }[];
};

function formatClinicDateTime(value: unknown): string {
  const text = String(value ?? '');
  const parts = formatGoaDateTimeParts(text);
  return parts.date && parts.time ? `${parts.date} · ${parts.time}` : text || '—';
}

function formatCurrency(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  const amount = Number(value);
  return Number.isFinite(amount)
    ? `₹${amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
    : '—';
}

function formatClinicSlot(totalMinutes: number) {
  const hour = Math.floor(totalMinutes / 60);
  const minute = totalMinutes % 60;
  const suffix = hour >= 12 ? 'PM' : 'AM';
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${suffix}`;
}

function getAppointmentSlots(dateText: string, schedule?: ClinicSchedule) {
  const date = goaDateIso(dateText);
  if (!date || !schedule) return [];
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  const clinicDay = day === 0 ? 7 : day;
  const currentDate = goaDateIso(goaDateInput());
  const currentTime = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date());
  const nowMinutes = Number(currentTime.slice(0, 2)) * 60 + Number(currentTime.slice(3, 5));
  const slots: string[] = [];
  for (const session of schedule.schedules) {
    if (!session.is_active || session.day_of_week !== clinicDay) continue;
    const [openHour, openMinute] = session.opens_at.split(':').map(Number);
    const [closeHour, closeMinute] = session.closes_at.split(':').map(Number);
    const opens = openHour * 60 + openMinute;
    const closes = closeHour * 60 + closeMinute;
    for (let time = opens; time + 30 <= closes; time += 30) {
      if (date === currentDate && time <= nowMinutes) continue;
      slots.push(formatClinicSlot(time));
    }
  }
  return slots;
}

function getPatientAge(value: unknown) {
  const birth = goaDateIso(String(value ?? ''));
  const today = goaDateIso(goaDateInput());
  if (!birth || !today) return null;
  const [birthYear, birthMonth, birthDay] = birth.split('-').map(Number);
  const [year, month, day] = today.split('-').map(Number);
  let age = year - birthYear;
  if (month < birthMonth || (month === birthMonth && day < birthDay)) age -= 1;
  return age >= 0 && age <= 130 ? age : null;
}

const dateTimeKeys = ['appointment_at', 'visited_at', 'spent_at', 'seminar_at'] as const;
function isDateTimeKey(key: string): key is (typeof dateTimeKeys)[number] {
  return dateTimeKeys.some((dateTimeKey) => dateTimeKey === key);
}

const configs: Record<ModuleName, ModuleConfig> = {
  patients: {
    title: 'Patients',
    listKey: 'patients',
    create: [
      { key: 'full_name', label: 'Patient name' },
      { key: 'phone', label: 'Mobile number' },
      { key: 'email', label: 'Email (optional)' },
      { key: 'date_of_birth', label: 'Date of birth (optional)' },
      { key: 'age_years', label: 'Age (optional)' },
    ],
    update: [
      { key: 'full_name', label: 'Patient name' },
      { key: 'phone', label: 'Mobile number' },
      { key: 'email', label: 'Email' },
      { key: 'date_of_birth', label: 'Date of birth' },
      { key: 'age_years', label: 'Age' },
    ],
  },
  appointments: {
    title: 'Appointments',
    listKey: 'appointments',
    create: [{ key: 'service_type', label: 'Service' }],
    update: [
      { key: 'appointment_at', label: 'Appointment date and time' },
      { key: 'service_type', label: 'Service' },
      { key: 'status', label: 'Status', placeholder: 'confirmed, completed, cancelled, no_show' },
    ],
  },
  visits: {
    title: 'Visits',
    listKey: 'visits',
    create: [
      { key: 'visited_at', label: 'Visit date and time' },
      { key: 'chief_complaint', label: 'Chief complaint', multiline: true },
      { key: 'history', label: 'History', multiline: true },
      { key: 'diagnosis', label: 'Diagnosis', multiline: true },
      { key: 'treatment_plan', label: 'Treatment plan', multiline: true },
      { key: 'clinical_notes', label: 'Clinical notes', multiline: true },
    ],
    update: [
      { key: 'visited_at', label: 'Visit date and time' },
      { key: 'chief_complaint', label: 'Chief complaint', multiline: true },
      { key: 'history', label: 'History', multiline: true },
      { key: 'diagnosis', label: 'Diagnosis', multiline: true },
      { key: 'treatment_plan', label: 'Treatment plan', multiline: true },
      { key: 'clinical_notes', label: 'Clinical notes', multiline: true },
    ],
  },
  revenue: {
    title: 'Revenue',
    listKey: 'revenue',
    create: [
      { key: 'gross_amount', label: 'Bill amount' },
      { key: 'discount_amount', label: 'Discount amount' },
      { key: 'amount_paid', label: 'Amount received' },
      { key: 'payment_mode', label: 'Payment mode', placeholder: 'cash or online' },
      { key: 'description', label: 'Description' },
    ],
    update: [
      { key: 'gross_amount', label: 'Bill amount' },
      { key: 'discount_amount', label: 'Discount amount' },
      { key: 'amount_paid', label: 'Amount received' },
      { key: 'payment_mode', label: 'Payment mode', placeholder: 'cash or online' },
      { key: 'description', label: 'Description' },
      { key: 'payment_remarks', label: 'Payment remarks', multiline: true },
    ],
  },
  expenses: {
    title: 'Expenses',
    listKey: 'expenses',
    create: [
      { key: 'category', label: 'Category' },
      { key: 'description', label: 'Description' },
      { key: 'amount', label: 'Amount' },
      { key: 'spent_at', label: 'Date and time' },
    ],
    update: [
      { key: 'category', label: 'Category' },
      { key: 'description', label: 'Description' },
      { key: 'amount', label: 'Amount' },
      { key: 'spent_at', label: 'Date and time' },
    ],
  },
  seminars: {
    title: 'Seminars',
    listKey: 'seminars',
    create: [
      { key: 'title', label: 'Seminar title' },
      { key: 'seminar_at', label: 'Date and time' },
      { key: 'slots', label: 'Available seats' },
    ],
    update: [
      { key: 'title', label: 'Seminar title' },
      { key: 'seminar_at', label: 'Date and time' },
      { key: 'slots', label: 'Available seats' },
    ],
  },
};

const rowHeading: Record<ModuleName, (row: Row) => string> = {
  patients: (row) => String(row.full_name ?? 'Patient'),
  appointments: (row) => `${String(row.patient_name ?? 'Patient')} · ${String(row.service_type ?? 'OPD')}`,
  visits: (row) => `${String(row.patient_name ?? 'Patient')} · ${String(row.diagnosis || row.chief_complaint || 'Visit')}`,
  revenue: (row) => `${String(row.invoice_number ?? 'Invoice')} · ${String(row.description ?? '')}`,
  expenses: (row) => `${String(row.category ?? 'Expense')} · ${String(row.description ?? '')}`,
  seminars: (row) => String(row.title ?? 'Seminar'),
};

function rowDetails(module: ModuleName, row: Row) {
  switch (module) {
    case 'patients': return `${formatPatientDisplayId(row.id)}  ·  ${row.phone ?? ''}`;
    case 'appointments': return `${formatPatientDisplayId(row.patient_id)}  ·  ${row.clinic_name ?? ''}  ·  ${formatClinicDateTime(row.appointment_at)}  ·  ${row.status ?? ''}`;
    case 'visits': return `${formatPatientDisplayId(row.patient_id)}  ·  ${row.clinic_name ?? ''}  ·  ${formatClinicDateTime(row.visited_at)}`;
    case 'revenue': return `${formatPatientDisplayId(row.patient_id)}  ·  ${row.clinic_name ?? ''}  ·  ₹${row.amount_paid ?? 0} received of ₹${row.amount ?? 0}  ·  ${row.payment_status ?? ''}`;
    case 'expenses': return `${row.clinic_name ?? ''}  ·  ₹${row.amount ?? 0}  ·  ${formatClinicDateTime(row.spent_at)}`;
    case 'seminars': return `${formatClinicDateTime(row.seminar_at)}  ·  ${row.registration_count ?? 0}/${row.slots ?? 0} registrations`;
  }
}

export default function ClinicModuleScreen() {
  const { module: moduleParam, create: createParam } = useLocalSearchParams<{ module: string; create?: string }>();
  const { width } = useWindowDimensions();
  const wideForm = width >= 720;
  const moduleName = (Array.isArray(moduleParam) ? moduleParam[0] : moduleParam) as ModuleName;
  const config = configs[moduleName];
  const [rows, setRows] = useState<Row[]>([]);
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [clinicSchedules, setClinicSchedules] = useState<ClinicSchedule[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [dashboard, setDashboard] = useState<ClinicDashboard | null>(null);
  const [moduleSummary, setModuleSummary] = useState<ModuleSummary | null>(null);
  const [modulePermissions, setModulePermissions] = useState<ModulePermissions | null>(null);
  const [canViewClinics, setCanViewClinics] = useState(false);
  const [canViewPatients, setCanViewPatients] = useState(false);
  const [canCreatePatients, setCanCreatePatients] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<Row | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [patientEntryMode, setPatientEntryMode] = useState<'existing' | 'new'>('existing');
  const [newPatientName, setNewPatientName] = useState('');
  const [newPatientPhone, setNewPatientPhone] = useState('');
  const [newPatientEmail, setNewPatientEmail] = useState('');
  const [newPatientDateOfBirth, setNewPatientDateOfBirth] = useState('');
  const [paymentModeOpen, setPaymentModeOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [patientPickerSearch, setPatientPickerSearch] = useState('');
  const [clinicFilter, setClinicFilter] = useState('all');
  const [appointmentFilter, setAppointmentFilter] = useState<'all' | ClinicSpecialty>('all');
  const [revenueFilter, setRevenueFilter] = useState<'all' | 'pending' | 'paid'>('all');
  const [period, setPeriod] = useState<ReportingPeriod>('all');
  const [customFrom, setCustomFrom] = useState(goaDateInput());
  const [customTo, setCustomTo] = useState(goaDateInput());
  const [patientSort, setPatientSort] = useState<'created_at' | 'full_name' | 'id'>('created_at');
  const [patientSortDirection, setPatientSortDirection] = useState<'asc' | 'desc'>('asc');
  const createRequestHandled = useRef<string | null>(null);

  const reportingRange = useMemo(
    () => getReportingRange(period, customFrom, customTo),
    [period, customFrom, customTo],
  );
  const load = useCallback(async () => {
    if (!config) return;
    if (period === 'custom' && reportingRange === null) {
      setRows([]);
      setModuleSummary(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [response, access] = await Promise.all([
        apiGet<Record<string, unknown> & Partial<Record<ModuleName, Row[]>> & { financial_summary?: ModuleSummary }>(
          'mt-module',
          {
            module: moduleName,
            ...reportingRange,
            clinic_id: moduleName !== 'seminars' && clinicFilter !== 'all' ? clinicFilter : undefined,
            payment_status: moduleName === 'revenue' && revenueFilter !== 'all' ? revenueFilter : undefined,
          },
        ),
        apiGet<ClinicDashboard>('mt-dashboard'),
      ]);
      setDashboard(access);
      setModuleSummary(response.financial_summary ?? null);
      const moduleAccess = access.permissions?.[moduleName] ?? {
        view: access.counts[moduleName] !== null,
        create: ['owner', 'admin'].includes(access.tenant.role),
        update: ['owner', 'admin'].includes(access.tenant.role),
        delete: ['owner', 'admin'].includes(access.tenant.role),
      };
      setModulePermissions(moduleAccess);
      setRows(response[config.listKey] ?? []);
      const needsClinic = ['patients', 'appointments', 'visits', 'revenue', 'expenses'].includes(moduleName);
      const hasClinicAccess = Boolean(access.sharedPermissions?.['clinics.view']);
      setCanViewClinics(hasClinicAccess);
      if (needsClinic && hasClinicAccess) {
        const clinicResponse = await apiGet<{ clinics: Clinic[] }>('mt-clinics');
        setClinics(clinicResponse.clinics);
      } else {
        setClinics([]);
      }
      const needsPatient = ['appointments', 'visits', 'revenue'].includes(moduleName);
      const hasPatientAccess = Boolean(access.permissions?.patients.view);
      setCanViewPatients(hasPatientAccess);
      setCanCreatePatients(Boolean(access.permissions?.patients.create));
      if (needsPatient && hasPatientAccess) {
        const patientResponse = await apiGet<{ patients: Patient[] }>('mt-module', { module: 'patients' });
        setPatients(patientResponse.patients);
      } else {
        setPatients([]);
      }
      if (moduleName === 'appointments' && hasClinicAccess) {
        const [scheduleResponse, doctorResponse] = await Promise.all([
          apiGet<{ clinics: ClinicSchedule[] }>('tenant-clinic-schedules'),
          apiGet<{ doctors: Doctor[] }>('mt-appointment-doctors'),
        ]);
        setClinicSchedules(scheduleResponse.clinics);
        setDoctors(doctorResponse.doctors);
      } else {
        setClinicSchedules([]);
        setDoctors([]);
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load this clinic module.');
    } finally {
      setLoading(false);
    }
  }, [clinicFilter, config, moduleName, period, reportingRange, revenueFilter]);

  const refreshAppointments = useCallback(async () => {
    if (moduleName !== 'appointments' || (period === 'custom' && reportingRange === null)) return;
    try {
      const response = await apiGet<{ appointments: Row[] }>('mt-module', {
        module: 'appointments',
        ...(reportingRange ?? {}),
        clinic_id: clinicFilter !== 'all' ? clinicFilter : undefined,
      });
      setRows(response.appointments ?? []);
      setError(null);
    } catch (refreshError) {
      setError(refreshError instanceof Error ? refreshError.message : 'Could not refresh appointments.');
      throw refreshError;
    }
  }, [clinicFilter, moduleName, period, reportingRange]);

  useAutoRefresh(refreshAppointments, moduleName === 'appointments', 30_000);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void load();
    });
    return () => { active = false; };
  }, [load]);

  const fields = useMemo(() => editing ? config?.update ?? [] : config?.create ?? [], [config, editing]);
  const clinicOptions = useMemo(
    () => clinics.map((clinic) => ({ id: String(clinic.id), name: clinic.name })),
    [clinics],
  );
  const activeClinicFilter = clinicOptions.some(({ id }) => id === clinicFilter) ? clinicFilter : 'all';
  const visibleRows = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    const queryDigits = query.replace(/\D/g, '');
    const searchKeys: Record<ModuleName, string[]> = {
      patients: ['full_name', 'patient_code', 'phone', 'email', 'clinic_name'],
      appointments: ['patient_name', 'patient_code', 'service_type', 'clinic_name', 'status', 'appointment_at'],
      visits: ['patient_name', 'patient_code', 'diagnosis', 'chief_complaint', 'clinic_name', 'visited_at'],
      revenue: ['invoice_number', 'patient_name', 'patient_code', 'patient_phone', 'description', 'clinic_name', 'payment_status', 'payment_mode', 'paid_at', 'created_at'],
      expenses: ['category', 'description', 'clinic_name', 'amount', 'spent_at'],
      seminars: ['title', 'seminar_at', 'registration_count', 'slots'],
    };
    return rows.filter((row) => {
      if (moduleName === 'appointments'
        && appointmentFilter !== 'all'
        && row.specialty !== appointmentFilter) return false;
      if (moduleName === 'revenue'
        && revenueFilter !== 'all'
        && row.payment_status !== revenueFilter) return false;
      if (activeClinicFilter !== 'all' && String(row.clinic_id ?? '') !== activeClinicFilter) return false;
      if (!query) return true;
      return searchKeys[moduleName].some((key) => {
        const value = row[key];
        if (value === null || value === undefined) return false;
        const text = String(value).toLocaleLowerCase();
        return text.includes(query)
          || (queryDigits.length >= 5 && String(value).replace(/\D/g, '').includes(queryDigits));
      }) || formatPatientDisplayId(row.id ?? row.patient_id).toLocaleLowerCase().includes(query);
    });
  }, [activeClinicFilter, appointmentFilter, moduleName, revenueFilter, rows, search]);
  const sortedRows = useMemo(() => {
    if (moduleName !== 'patients') return visibleRows;
    return [...visibleRows].sort((first, second) => {
      let comparison = 0;
      if (patientSort === 'created_at') {
        comparison = new Date(String(first.created_at ?? '')).getTime() - new Date(String(second.created_at ?? '')).getTime();
      } else if (patientSort === 'full_name') {
        comparison = String(first.full_name ?? '').localeCompare(String(second.full_name ?? ''));
      } else {
        comparison = Number(first.id ?? 0) - Number(second.id ?? 0);
      }
      return patientSortDirection === 'asc' ? comparison : -comparison;
    });
  }, [moduleName, patientSort, patientSortDirection, visibleRows]);
  const orderedAppointments = useMemo(() => moduleName === 'appointments'
    ? [...visibleRows].sort((first, second) => String(first.appointment_at ?? '').localeCompare(String(second.appointment_at ?? '')))
    : [], [moduleName, visibleRows]);
  const patientPickerRows = useMemo(() => {
    const query = patientPickerSearch.trim().toLocaleLowerCase();
    const digits = query.replace(/\D/g, '');
    return patients.filter((patient) => !query
      || patient.full_name.toLocaleLowerCase().includes(query)
      || patient.patient_code.toLocaleLowerCase().includes(query)
      || String(patient.phone ?? '').toLocaleLowerCase().includes(query)
      || formatPatientDisplayId(patient.id).toLocaleLowerCase().includes(query)
      || (digits.length >= 4 && String(patient.id).includes(digits)))
      .slice(0, 8);
  }, [patientPickerSearch, patients]);
  const selectedAppointmentDoctors = doctors.filter((doctor) => (
    doctor.clinical_specialty === draft.specialty || doctor.clinical_specialty === 'both'
  ));
  const appointmentClinicSchedule = clinicSchedules.find((clinic) => String(clinic.id) === draft.clinic_id);
  const appointmentSlots = getAppointmentSlots(
    draft.appointment_date ?? goaDateInput(),
    appointmentClinicSchedule,
  );
  const collectedAmount = Number(moduleSummary?.collected_total ?? 0);
  const outstandingAmount = Number(moduleSummary?.pending_balance ?? 0);
  const expenseAmount = Number(moduleSummary?.expenses_total ?? 0);
  const financialSummary = moduleName === 'revenue'
    ? [
      {
        key: 'billed',
        label: 'Total billed',
        value: formatCurrency(moduleSummary?.billed_total),
        detail: 'Net bill value · selected period',
        tone: 'neutral',
      },
      {
        key: 'collected',
        label: 'Revenue collected',
        value: formatCurrency(moduleSummary?.collected_total),
        detail: 'Payments received · selected period',
        tone: 'positive',
      },
      {
        key: 'pending',
        label: 'Pending balance',
        value: formatCurrency(moduleSummary?.pending_balance),
        detail: 'Unpaid balance on selected bills',
        tone: 'warning',
      },
      {
        key: 'pendingCases',
        label: 'Pending cases',
        value: moduleSummary?.pending_cases === undefined ? '—' : String(moduleSummary.pending_cases),
        detail: 'Bills with balance due',
        tone: 'warning',
      },
      {
        key: 'bills',
        label: 'Bills in period',
        value: moduleSummary?.bill_count === undefined ? '—' : String(moduleSummary.bill_count),
        detail: 'Invoices in selected period',
        tone: 'neutral',
      },
    ]
    : moduleName === 'expenses'
      ? [
        {
          key: 'total',
          label: 'Total expenses',
          value: formatCurrency(moduleSummary?.expenses_total),
          detail: 'Selected period',
          tone: 'warning',
        },
        {
          key: 'entries',
          label: 'Expense records',
          value: moduleSummary?.entry_count === undefined ? '—' : String(moduleSummary.entry_count),
          detail: 'Selected period',
          tone: 'neutral',
        },
      ]
      : [];
  const showFinancialSummary = financialSummary.length > 0
    && dashboard?.counts[moduleName] !== null
    && dashboard?.counts[moduleName] !== undefined;
  const needsClinic = ['patients', 'appointments', 'visits', 'revenue', 'expenses'].includes(moduleName);
  const needsPatient = ['visits', 'revenue'].includes(moduleName);
  const canCreate = Boolean(modulePermissions?.create)
    && (!needsClinic || (canViewClinics && clinics.length > 0))
    && (!needsPatient || (canViewPatients && patients.length > 0))
    && (moduleName !== 'appointments' || canCreatePatients || (canViewPatients && patients.length > 0));
  const appointmentTenantMismatch = moduleName === 'appointments'
    && dashboard !== null
    && dashboard.tenant.slug !== clinicBrand.tenantSlug;
  const createParamValue = Array.isArray(createParam) ? createParam[0] : createParam;
  const createRequestKey = `${moduleName}:${createParamValue ?? ''}`;

  useEffect(() => {
    if (!config || !createParamValue || loading || !canCreate || createRequestHandled.current === createRequestKey) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      createRequestHandled.current = createRequestKey;
      const values: Record<string, string> = {};
      for (const field of config.create) {
        if (isDateTimeKey(field.key)) values[`${field.key}_date`] = goaDateInput();
      }
      if (moduleName === 'appointments') {
        const specialty = appointmentFilter === 'all'
          ? clinicBrand.appointmentSpecialties[0]?.value
          : appointmentFilter;
        if (!specialty) {
          setError('Configure an appointment specialty before creating an appointment.');
          return;
        }
        values.appointment_date = goaDateInput();
        values.specialty = specialty;
        values.service_type = 'OPD';
        values.doctor_user_id = doctors.find((doctor) => (
          doctor.clinical_specialty === specialty || doctor.clinical_specialty === 'both'
        ))?.user_id ?? '';
      }
      setEditing(null);
      setDraft(values);
      setPatientPickerSearch('');
      setPatientEntryMode(canViewPatients && patients.length > 0 ? 'existing' : 'new');
      setNewPatientName('');
      setNewPatientPhone('');
      setNewPatientEmail('');
      setNewPatientDateOfBirth('');
      setError(null);
      setShowForm(true);
    });
    return () => { active = false; };
  }, [  appointmentFilter, canCreate, canViewPatients, config, createParamValue, createRequestKey, doctors, loading, moduleName, patients.length]);

  if (!config) {
    return <StaffArea active="" title="Unknown clinic module"><Notice tone="error">This clinic module is not available.</Notice></StaffArea>;
  }

  const canUpdate = Boolean(modulePermissions?.update);
  const canDelete = Boolean(modulePermissions?.delete);

  const startCreate = () => {
    setEditing(null);
    const values: Record<string, string> = {};
    for (const field of config.create) {
      if (isDateTimeKey(field.key)) values[`${field.key}_date`] = goaDateInput();
    }
    if (moduleName === 'appointments') {
      const specialty = appointmentFilter === 'all'
        ? clinicBrand.appointmentSpecialties[0]?.value
        : appointmentFilter;
      if (!specialty) {
        setError('Configure an appointment specialty before creating an appointment.');
        return;
      }
      values.appointment_date = goaDateInput();
      values.specialty = specialty;
      values.service_type = 'OPD';
      values.doctor_user_id = doctors.find((doctor) => (
        doctor.clinical_specialty === specialty || doctor.clinical_specialty === 'both'
      ))?.user_id ?? '';
      setPatientEntryMode(canViewPatients && patients.length > 0 ? 'existing' : 'new');
      setNewPatientName('');
      setNewPatientPhone('');
      setNewPatientEmail('');
      setNewPatientDateOfBirth('');
    }
    setDraft(values);
    setPatientPickerSearch('');
    setError(null);
    setShowForm(true);
  };

  const startEdit = (row: Row) => {
    const values: Record<string, string> = {};
    for (const field of config.update) {
      const value = row[field.key];
      if (isDateTimeKey(field.key)) {
        const parts = formatGoaDateTimeParts(String(value ?? ''));
        values[`${field.key}_date`] = parts.date;
        values[`${field.key}_time`] = parts.time;
      } else if (field.key === 'date_of_birth') {
        values[field.key] = formatDateDisplay(String(value ?? '')) === '—' ? '' : formatDateDisplay(String(value ?? ''));
      } else {
        values[field.key] = String(value ?? '');
      }
    }
    if (['appointments', 'visits', 'revenue'].includes(moduleName)) {
      values.patient_id = String(row.patient_id ?? '');
    }
    if (['appointments', 'visits', 'revenue', 'expenses'].includes(moduleName)) {
      values.clinic_id = String(row.clinic_id ?? '');
    }
    setEditing(row);
    setDraft(values);
    if (moduleName === 'appointments') setPatientEntryMode('existing');
    setError(null);
    setShowForm(true);
  };

  const save = async () => {
    if (saving) return;
    if (editing && !canUpdate) return;
    if (!editing && !canCreate) {
      setError('Your account does not have the access needed to add this entry.');
      return;
    }
    const body: Record<string, string | number | null> = {};
    for (const field of fields) {
      const value = draft[field.key]?.trim() ?? '';
      if (isDateTimeKey(field.key)) {
        const dateTime = goaDateTimeStorage(draft[`${field.key}_date`] ?? '', draft[`${field.key}_time`] ?? '');
        if (!dateTime) {
          setError(`Choose a valid date and time for ${field.label.toLowerCase()}.`);
          return;
        }
        body[field.key] = dateTime;
      } else if (field.key === 'date_of_birth') {
        if (value) {
          const date = goaDateIso(value);
          if (!date) {
            setError('Enter a valid date of birth as DD/MM/YYYY.');
            return;
          }
          body[field.key] = date;
        } else if (editing) {
          body[field.key] = null;
        }
      } else if (value !== '') body[field.key] = ['age_years', 'slots'].includes(field.key) ? Number(value) : value;
      else if (editing && field.key === 'age_years') body[field.key] = null;
    }
    if (['visits', 'revenue'].includes(moduleName) || (moduleName === 'appointments' && patientEntryMode === 'existing')) {
      body.patient_id = draft.patient_id ?? '';
    }
    if (['appointments', 'visits', 'revenue', 'expenses'].includes(moduleName) && draft.clinic_id) {
      body.clinic_id = draft.clinic_id;
    }
    if (!editing && moduleName === 'appointments') {
      const appointmentAt = goaDateTimeStorage(draft.appointment_date ?? '', draft.appointment_time ?? '');
      if (!appointmentAt) {
        setError('Choose an appointment day and one of the available clinic times.');
        return;
      }
      if (!draft.specialty || !draft.doctor_user_id) {
        setError('Choose the appointment specialty and doctor.');
        return;
      }
      if (patientEntryMode === 'existing') {
        if (!draft.patient_id) {
          setError('Choose a registered patient or select New patient.');
          return;
        }
      } else {
        const name = newPatientName.trim();
        if (!name) {
          setError('Enter the new patient’s full name.');
          return;
        }
        body.patient_name = name;
        if (newPatientPhone.trim()) body.patient_phone = newPatientPhone.trim();
        if (newPatientEmail.trim()) body.patient_email = newPatientEmail.trim();
        if (newPatientDateOfBirth.trim()) {
          const dateOfBirth = goaDateIso(newPatientDateOfBirth);
          if (!dateOfBirth) {
            setError('Enter a valid date of birth as DD/MM/YYYY.');
            return;
          }
          body.patient_date_of_birth = dateOfBirth;
        }
      }
      body.appointment_at = appointmentAt;
      body.specialty = draft.specialty;
      body.doctor_user_id = draft.doctor_user_id;
    }
    setSaving(true);
    setError(null);
    try {
      if (editing) await apiPatch('mt-module', body, { module: moduleName, id: String(editing.id) });
      else await apiPost('mt-module', body, { module: moduleName });
      setShowForm(false);
      setEditing(null);
      setPaymentModeOpen(false);
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save this entry.');
    } finally {
      setSaving(false);
    }
  };

  const remove = (row: Row) => Alert.alert(
    'Delete this entry?',
    'The action will be recorded in the clinic activity log.',
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          if (!canDelete) return;
          void apiDelete('mt-module', { module: moduleName, id: String(row.id) })
            .then(load)
            .catch((deleteError: unknown) => setError(deleteError instanceof Error ? deleteError.message : 'Could not delete this entry.'));
        },
      },
    ],
  );
  const periodLabel = period === 'today' ? 'TODAY'
    : period === 'yesterday' ? 'YESTERDAY'
      : period === 'week' ? 'LAST 7 DAYS'
        : period === 'month' ? 'THIS MONTH'
          : period === 'year' ? 'THIS YEAR'
            : period === 'custom' ? 'CUSTOM RANGE' : 'ALL TIME';
  const togglePatientSort = (key: 'created_at' | 'full_name' | 'id') => {
    if (patientSort === key) setPatientSortDirection((direction) => direction === 'asc' ? 'desc' : 'asc');
    else {
      setPatientSort(key);
      setPatientSortDirection('asc');
    }
  };
  const appointmentColumns: { label: string; style: StyleProp<TextStyle> }[] = [
    { label: '#', style: styles.patientSerial },
    { label: 'Date & time', style: styles.appointmentDateCell },
    { label: 'Patient', style: styles.patientName },
    { label: 'Specialty', style: styles.appointmentSpecialty },
    { label: 'Doctor', style: styles.appointmentDoctor },
    { label: 'Service', style: styles.appointmentService },
    { label: 'Clinic', style: styles.patientClinic },
    { label: 'Status', style: styles.appointmentStatusCell },
    { label: 'Actions', style: styles.patientActions },
  ];

  return (
    <StaffArea active={config.title} title={config.title}>
      <View style={styles.content}>
        {appointmentTenantMismatch ? (
          <Notice tone="error">
            This login is viewing {dashboard?.tenant.name} ({dashboard?.tenant.slug}), but public bookings are saved in the {clinicBrand.tenantName} workspace ({clinicBrand.tenantSlug}). Use Switch workspace if that workspace is listed; if it is not, its owner must grant this account membership first.
          </Notice>
        ) : null}
        {error ? <Notice tone="error">{error}</Notice> : null}
        {canCreate || showForm ? (
          <AppButton onPress={showForm ? () => setShowForm(false) : startCreate} disabled={!canCreate && !showForm}>
            {showForm ? 'Close form' : `Add ${moduleName === 'patients' ? 'patient' : moduleName === 'visits' ? 'visit' : moduleName === 'seminars' ? 'seminar' : moduleName === 'expenses' ? 'expense' : moduleName === 'revenue' ? 'bill' : 'appointment'}`}
          </AppButton>
        ) : null}
        {!canCreate && needsPatient && canViewPatients && patients.length === 0 ? (
          <Notice>Add a patient record before creating this {moduleName === 'appointments' ? 'appointment' : moduleName === 'revenue' ? 'payment' : 'visit'}.</Notice>
        ) : null}
        {!canCreate && modulePermissions && (!modulePermissions.create || (needsClinic && !canViewClinics)) ? (
          <Text style={styles.helper}>This workspace is read-only for your role. Ask an administrator to update your access rights.</Text>
        ) : null}

        <Card style={styles.periodCard}>
          <Text style={styles.periodTitle}>Filter by date</Text>
          <ReportingPeriodFilter
            value={period}
            onChange={setPeriod}
            customFrom={customFrom}
            customTo={customTo}
            onCustomFromChange={setCustomFrom}
            onCustomToChange={setCustomTo}
          />
          {period === 'custom' && reportingRange === null ? (
            <Text style={styles.helper}>Choose a valid start and end date to view records.</Text>
          ) : null}
        </Card>
        {moduleName === 'appointments' ? (
          <AppButton compact variant="outline" onPress={() => void load()} disabled={loading}>
            Refresh appointments
          </AppButton>
        ) : null}

        {showFinancialSummary ? (
          <View style={styles.financialSection}>
            <View style={styles.financialHeading}>
              <View>
                <Text style={styles.financialTitle}>
                  {moduleName === 'revenue' ? 'Revenue overview' : 'Expense overview'}
                </Text>
                <Text style={styles.financialDescription}>Amounts and counts for the selected date range</Text>
              </View>
              <Text style={styles.financialPeriod}>{periodLabel}</Text>
            </View>
            <View style={styles.financialGrid}>
              {financialSummary.map(({ key, label, value, detail, tone }) => (
                <Card key={key} style={styles.financialCard}>
                  <Text style={styles.financialCardLabel}>{label}</Text>
                  <Text style={[
                    styles.financialCardValue,
                    tone === 'positive' && styles.financialCardPositive,
                    tone === 'warning' && styles.financialCardWarning,
                  ]}>{loading ? '—' : value}</Text>
                  <Text style={styles.financialCardDetail}>{detail}</Text>
                </Card>
              ))}
            </View>
          </View>
        ) : null}

        {(
          <Card style={styles.registerFilters}>
            <Field
              label={`Search ${moduleName === 'patients' ? 'patient records' : config.title.toLowerCase()}`}
              placeholder={{
                patients: 'Patient name, mobile, patient ID or clinic',
                appointments: 'Patient, patient ID, service or date',
                visits: 'Patient, visit notes, diagnosis or date',
                revenue: 'Patient, mobile, patient ID, bill no. or clinic',
                expenses: 'Description, category, clinic, date or amount',
                seminars: 'Seminar title or date',
              }[moduleName]}
              value={search}
              onChangeText={setSearch}
              autoCapitalize="none"
            />
            {clinicOptions.length > 0 ? (
              <View style={styles.registerTabs}>
                {[{ id: 'all', name: 'All clinics' }, ...clinicOptions].map((clinic) => (
                  <Pressable
                    key={clinic.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: activeClinicFilter === clinic.id }}
                    onPress={() => setClinicFilter(clinic.id)}
                    style={[styles.registerTab, activeClinicFilter === clinic.id && styles.registerTabActive]}
                  >
                    <Text style={[styles.registerTabText, activeClinicFilter === clinic.id && styles.registerTabTextActive]}>
                      {clinic.name}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {moduleName === 'appointments' ? (
              <View style={styles.registerTabs}>
                {([
                  { value: 'all', label: `All appointments (${rows.length})` },
                  ...clinicBrand.appointmentSpecialties.map((specialty) => ({
                    value: specialty.value,
                    label: `${specialty.label} (${rows.filter((row) => row.specialty === specialty.value).length})`,
                  })),
                ] satisfies { value: 'all' | ClinicSpecialty; label: string }[]).map((filter) => (
                  <Pressable
                    key={filter.value}
                    accessibilityRole="button"
                    accessibilityState={{ selected: appointmentFilter === filter.value }}
                    onPress={() => setAppointmentFilter(filter.value)}
                    style={[styles.registerTab, appointmentFilter === filter.value && styles.registerTabActive]}
                  >
                    <Text style={[styles.registerTabText, appointmentFilter === filter.value && styles.registerTabTextActive]}>
                      {filter.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {moduleName === 'revenue' ? (
              <View style={styles.registerTabs}>
                {([
                  { value: 'all', label: 'All bills' },
                  { value: 'pending', label: 'Pending' },
                  { value: 'paid', label: 'Paid' },
                ] as const).map((filter) => (
                  <Pressable
                    key={filter.value}
                    accessibilityRole="button"
                    accessibilityState={{ selected: revenueFilter === filter.value }}
                    onPress={() => setRevenueFilter(filter.value)}
                    style={[styles.registerTab, revenueFilter === filter.value && styles.registerTabActive]}
                  >
                    <Text style={[styles.registerTabText, revenueFilter === filter.value && styles.registerTabTextActive]}>
                      {filter.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <View style={styles.registerSummary}>
              <Text style={styles.registerSummaryLabel}>
                {visibleRows.length} matching {moduleName === 'revenue' ? 'bills' : moduleName}
              </Text>
              {moduleName === 'revenue' ? (
                <View style={styles.registerTotals}>
                  <Text style={styles.registerCollected}>Collected ₹{collectedAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</Text>
                  <Text style={styles.registerOutstanding}>Due ₹{outstandingAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</Text>
                </View>
              ) : (
                <Text style={styles.registerExpenseTotal}>
                  ₹{expenseAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                </Text>
              )}
            </View>
            <Text style={styles.registerNote}>
              {moduleName === 'revenue' || moduleName === 'expenses'
                ? 'Showing up to 500 records for the selected filters. Financial totals include all matching entries.'
                : 'Showing up to 500 records for the selected filters.'}
            </Text>
          </Card>
        )}

        {showForm ? (
          <Card>
            <Text style={styles.formTitle}>{editing ? 'Edit entry' : `New ${config.title.toLowerCase().replace(/s$/, '')}`}</Text>
            {['appointments', 'visits', 'revenue', 'expenses'].includes(moduleName) ? (
              <>
                <Text style={styles.pickerTitle}>Clinic location</Text>
                <View style={styles.choiceList}>
                  {clinics.map((clinic) => (
                    <Pressable
                      key={clinic.id}
                      onPress={() => setDraft((current) => ({
                        ...current,
                        clinic_id: clinic.id,
                        appointment_time: moduleName === 'appointments' ? '' : current.appointment_time,
                      }))}
                      style={[styles.choice, draft.clinic_id === clinic.id && styles.choiceSelected]}
                    >
                      <Text style={[styles.choiceText, draft.clinic_id === clinic.id && styles.choiceTextSelected]}>{clinic.name}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : null}
            {moduleName === 'appointments' && !editing ? (
              <>
                <Text style={styles.pickerTitle}>Choose a specialty</Text>
                <View style={styles.specialtyGrid}>
                  {clinicBrand.appointmentSpecialties.map((specialty) => (
                    <Pressable
                      key={specialty.value}
                      accessibilityRole="button"
                      accessibilityState={{ selected: draft.specialty === specialty.value }}
                      onPress={() => {
                        const doctor = doctors.find((item) => item.clinical_specialty === specialty.value || item.clinical_specialty === 'both');
                        setDraft((current) => ({
                          ...current,
                          specialty: specialty.value,
                          doctor_user_id: doctor?.user_id ?? '',
                          appointment_time: '',
                        }));
                      }}
                      style={[styles.specialtyCard, draft.specialty === specialty.value && styles.choiceSelected]}
                    >
                      <Text style={[styles.choiceText, draft.specialty === specialty.value && styles.choiceTextSelected]}>{specialty.label}</Text>
                      <Text style={styles.specialtyDescription}>{specialty.description}</Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={styles.pickerTitle}>Service</Text>
                <View style={styles.choiceList}>
                  {appointmentServices.map((service) => (
                    <Pressable
                      key={service.value}
                      accessibilityRole="button"
                      accessibilityState={{ selected: draft.service_type === service.value }}
                      onPress={() => setDraft((current) => ({ ...current, service_type: service.value }))}
                      style={[styles.choice, draft.service_type === service.value && styles.choiceSelected]}
                    >
                      <Text style={[styles.choiceText, draft.service_type === service.value && styles.choiceTextSelected]}>{service.label}</Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={styles.pickerTitle}>Doctor</Text>
                {selectedAppointmentDoctors.length > 0 ? (
                  <View style={styles.choiceList}>
                    {selectedAppointmentDoctors.map((doctor) => (
                      <Pressable
                        key={doctor.user_id}
                        accessibilityRole="button"
                        accessibilityState={{ selected: draft.doctor_user_id === doctor.user_id }}
                        onPress={() => setDraft((current) => ({ ...current, doctor_user_id: doctor.user_id }))}
                        style={[styles.choice, draft.doctor_user_id === doctor.user_id && styles.choiceSelected]}
                      >
                        <Text style={[styles.choiceText, draft.doctor_user_id === doctor.user_id && styles.choiceTextSelected]}>
                          {doctor.full_name || 'Clinic doctor'}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : (
                  <Notice>No active doctor is assigned to this specialty yet. Ask an administrator to set it in Staff & Access.</Notice>
                )}
                <Text style={styles.pickerTitle}>Appointment day and time</Text>
                <View style={styles.dateTimeInput}>
                  <DateTimeField
                    label="Appointment date"
                    mode="date"
                    minimumDate={new Date()}
                    value={draft.appointment_date ?? ''}
                    onChangeText={(value) => setDraft((current) => ({ ...current, appointment_date: value, appointment_time: '' }))}
                  />
                </View>
                {!appointmentClinicSchedule ? (
                  <Text style={styles.helper}>Select a clinic to load its saved opening hours.</Text>
                ) : appointmentSlots.length === 0 ? (
                  <Text style={styles.helper}>The clinic is closed on this day or has no future appointment slots.</Text>
                ) : (
                  <View style={styles.choiceList}>
                    {appointmentSlots.map((time) => (
                      <Pressable
                        key={time}
                        accessibilityRole="button"
                        accessibilityState={{ selected: draft.appointment_time === time }}
                        onPress={() => setDraft((current) => ({ ...current, appointment_time: time }))}
                        style={[styles.choice, draft.appointment_time === time && styles.choiceSelected]}
                      >
                        <Text style={[styles.choiceText, draft.appointment_time === time && styles.choiceTextSelected]}>{time}</Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </>
            ) : null}
            {moduleName === 'appointments' && !editing ? (
              <View>
                <Text style={styles.pickerTitle}>Patient record</Text>
                <View style={styles.choiceList}>
                  {canViewPatients ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected: patientEntryMode === 'existing' }}
                      onPress={() => setPatientEntryMode('existing')}
                      style={[styles.choice, patientEntryMode === 'existing' && styles.choiceSelected]}
                    >
                      <Text style={[styles.choiceText, patientEntryMode === 'existing' && styles.choiceTextSelected]}>Select registered patient</Text>
                    </Pressable>
                  ) : null}
                  {canCreatePatients ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected: patientEntryMode === 'new' }}
                      onPress={() => {
                        setPatientEntryMode('new');
                        setDraft((current) => ({ ...current, patient_id: '' }));
                      }}
                      style={[styles.choice, patientEntryMode === 'new' && styles.choiceSelected]}
                    >
                      <Text style={[styles.choiceText, patientEntryMode === 'new' && styles.choiceTextSelected]}>Create new patient</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            ) : null}
            {moduleName === 'appointments' && !editing && patientEntryMode === 'new' ? (
              <View style={[styles.fieldGrid, wideForm && styles.fieldGridWide]}>
                <View style={[styles.fieldSlot, wideForm && styles.fieldHalfWidth]}>
                  <Field
                    label="Patient full name"
                    placeholder="Enter the patient’s name"
                    value={newPatientName}
                    onChangeText={setNewPatientName}
                    maxLength={120}
                    autoCapitalize="words"
                  />
                </View>
                <View style={[styles.fieldSlot, wideForm && styles.fieldHalfWidth]}>
                  <Field
                    label="Mobile number (optional)"
                    placeholder="10-digit mobile number"
                    value={newPatientPhone}
                    onChangeText={(value) => setNewPatientPhone(value.replace(/[^\d+]/g, '').slice(0, 16))}
                    keyboardType="phone-pad"
                    maxLength={16}
                  />
                </View>
                <View style={[styles.fieldSlot, wideForm && styles.fieldHalfWidth]}>
                  <Field
                    label="Email (optional)"
                    placeholder="patient@example.com"
                    value={newPatientEmail}
                    onChangeText={setNewPatientEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    maxLength={254}
                  />
                </View>
                <View style={[styles.fieldSlot, wideForm && styles.fieldHalfWidth]}>
                  <DateTimeField
                    label="Date of birth (optional)"
                    mode="date"
                    value={newPatientDateOfBirth}
                    onChangeText={setNewPatientDateOfBirth}
                  />
                </View>
                <Text style={[styles.helper, styles.fieldFullWidth]}>A patient record and appointment will be saved together.</Text>
              </View>
            ) : null}
            {['appointments', 'visits', 'revenue'].includes(moduleName)
              && (moduleName !== 'appointments' || editing !== null || patientEntryMode === 'existing')
              && canViewPatients ? (
              <>
                <Text style={styles.pickerTitle}>{moduleName === 'appointments' ? 'Find a registered patient' : 'Find and select a patient'}</Text>
                <Field
                  label="Patient search"
                  placeholder="Name, mobile or patient ID"
                  value={patientPickerSearch}
                  onChangeText={setPatientPickerSearch}
                />
                {draft.patient_id ? (
                  <Text style={styles.selectedPatient}>
                    Selected: {patients.find((patient) => String(patient.id) === draft.patient_id)?.full_name ?? formatPatientDisplayId(draft.patient_id)}
                  </Text>
                ) : null}
                <View style={styles.patientPickerList}>
                  {patientPickerRows.map((patient) => (
                    <Pressable
                      key={patient.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: draft.patient_id === String(patient.id) }}
                      onPress={() => setDraft((current) => ({ ...current, patient_id: String(patient.id) }))}
                      style={[styles.choice, draft.patient_id === String(patient.id) && styles.choiceSelected]}
                    >
                      <Text style={[styles.choiceText, draft.patient_id === String(patient.id) && styles.choiceTextSelected]}>
                        {patient.full_name} · {formatPatientDisplayId(patient.id)}{patient.phone ? ` · ${patient.phone}` : ''}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {patientPickerRows.length === 0 ? (
                  <Text style={styles.helper}>
                    {moduleName === 'appointments' && canCreatePatients
                      ? 'No patient matches. Choose Create new patient to register them here.'
                      : 'No patient matches your search.'}
                  </Text>
                ) : null}
              </>
            ) : null}
            <View style={[styles.fieldGrid, wideForm && styles.fieldGridWide]}>
            {fields.map((field) => {
              if (moduleName === 'appointments' && !editing && field.key === 'service_type') return null;
              if (isDateTimeKey(field.key)) {
                return (
                  <View key={field.key} style={[styles.dateTimeGroup, wideForm && styles.fieldFullWidth]}>
                    <Text style={styles.pickerTitle}>{field.label}</Text>
                    <View style={styles.dateTimeRow}>
                      <View style={styles.dateTimeInput}>
                        <DateTimeField
                          label="Date"
                          mode="date"
                          value={draft[`${field.key}_date`] ?? ''}
                          onChangeText={(value) => setDraft((current) => ({ ...current, [`${field.key}_date`]: value }))}
                        />
                      </View>
                      <View style={styles.dateTimeInput}>
                        <DateTimeField
                          label="Time"
                          mode="time"
                          value={draft[`${field.key}_time`] ?? ''}
                          onChangeText={(value) => setDraft((current) => ({ ...current, [`${field.key}_time`]: value }))}
                        />
                      </View>
                    </View>
                  </View>
                );
              }
              if (field.key === 'date_of_birth') {
                return (
                  <View key={field.key} style={[styles.fieldSlot, wideForm && styles.fieldHalfWidth]}>
                    <DateTimeField
                      label={field.label}
                      mode="date"
                      value={draft[field.key] ?? ''}
                      onChangeText={(value) => setDraft((current) => ({ ...current, [field.key]: value }))}
                    />
                  </View>
                );
              }
              if (field.key === 'payment_mode') {
                const paymentMode = draft.payment_mode ?? '';
                return (
                  <View key={field.key} style={[styles.fieldSlot, wideForm && styles.fieldHalfWidth]}>
                    <Text style={styles.pickerTitle}>{field.label}</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${field.label}: ${paymentMode || 'not selected'}`}
                      accessibilityState={{ expanded: paymentModeOpen }}
                      onPress={() => setPaymentModeOpen((open) => !open)}
                      style={styles.selectField}
                    >
                      <Text style={paymentMode ? styles.selectValue : styles.selectPlaceholder}>
                        {paymentMode ? (paymentMode === 'cash' ? 'Cash' : 'Online / UPI') : 'Select payment method'}
                      </Text>
                      <Text style={styles.selectChevron}>{paymentModeOpen ? '▲' : '▼'}</Text>
                    </Pressable>
                    {paymentModeOpen ? (
                      <View style={styles.selectOptions}>
                        {[
                          { value: 'cash', label: 'Cash' },
                          { value: 'online', label: 'Online / UPI' },
                        ].map((option) => (
                          <Pressable
                            key={option.value}
                            accessibilityRole="button"
                            accessibilityState={{ selected: paymentMode === option.value }}
                            onPress={() => {
                              setDraft((current) => ({ ...current, payment_mode: option.value }));
                              setPaymentModeOpen(false);
                            }}
                            style={styles.selectOption}
                          >
                            <Text style={styles.choiceText}>{option.label}</Text>
                          </Pressable>
                        ))}
                      </View>
                    ) : null}
                  </View>
                );
              }
              return (
                <View key={field.key} style={[
                  styles.fieldSlot,
                  wideForm && (field.multiline ? styles.fieldFullWidth : styles.fieldHalfWidth),
                ]}>
                  <Field
                    label={field.label}
                    placeholder={field.placeholder}
                    value={draft[field.key] ?? ''}
                    onChangeText={(value) => setDraft((current) => ({ ...current, [field.key]: value }))}
                    multiline={field.multiline}
                    keyboardType={['amount', 'gross_amount', 'discount_amount', 'amount_paid', 'slots', 'age_years'].includes(field.key) ? 'decimal-pad' : 'default'}
                    autoCapitalize={field.key === 'email' ? 'none' : 'sentences'}
                  />
                </View>
              );
            })}
            </View>
            <Text style={styles.helper}>Dates display as DD/MM/YYYY. Times are saved in clinic local time (Asia/Kolkata).</Text>
            <AppButton onPress={() => void save()} disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Create entry'}</AppButton>
            {editing && canDelete ? <Pressable onPress={() => remove(editing)} style={styles.deleteButton}><Text style={styles.deleteText}>Delete entry</Text></Pressable> : null}
          </Card>
        ) : null}

        {loading ? <Text style={styles.helper}>Loading clinic entries…</Text> : null}
        {!loading && rows.length === 0 ? (
          moduleName === 'appointments' ? (
            <Card style={styles.emptyState}>
              <Text style={styles.emptyStateText}>
                {Number(dashboard?.counts.appointments ?? 0) > 0
                  ? `${dashboard?.counts.appointments} appointments exist in ${dashboard?.tenant.name}, but none match these filters.`
                  : `No appointments are stored in ${dashboard?.tenant.name ?? 'this workspace'}. Public bookings are saved to the ${clinicBrand.tenantSlug} workspace; confirm the selected workspace and API database.`}
              </Text>
              {Number(dashboard?.counts.appointments ?? 0) > 0 ? (
                <AppButton compact variant="outline" onPress={() => {
                  setPeriod('all');
                  setSearch('');
                  setClinicFilter('all');
                  setAppointmentFilter('all');
                }}>
                  Show all appointments
                </AppButton>
              ) : null}
            </Card>
          ) : <Notice>No entries are available in this clinic yet.</Notice>
        ) : null}
        {!loading && rows.length > 0 && visibleRows.length === 0 ? (
          <Notice>No {moduleName === 'revenue' ? 'bills' : moduleName} match your search and filters.</Notice>
        ) : null}
        {moduleName === 'appointments' ? (
          <Card style={styles.patientTableCard}>
            <ScrollView horizontal showsHorizontalScrollIndicator>
              <View style={styles.appointmentTable}>
                <View style={[styles.patientTableRow, styles.patientTableHeader]}>
                  {appointmentColumns.map(({ label, style }) => (
                    <Text key={label} style={[styles.patientTableCell, style, styles.patientTableHeaderText]}>
                      {label}
                    </Text>
                  ))}
                </View>
                {orderedAppointments.map((row, index) => {
                  const parts = formatGoaDateTimeParts(String(row.appointment_at ?? ''));
                  return (
                    <View key={String(row.id)} style={styles.patientTableRow}>
                      <Text style={[styles.patientTableCell, styles.patientSerial]}>{index + 1}</Text>
                      <Text style={[styles.patientTableCell, styles.appointmentDateCell]}>{parts.date} · {parts.time}</Text>
                      <View style={[styles.patientTableCell, styles.patientName]}>
                        <Text numberOfLines={1} style={styles.appointmentPatientName}>{String(row.patient_name ?? '—')}</Text>
                        <Text style={styles.appointmentPatientId}>{String(row.patient_code ?? formatPatientDisplayId(row.patient_id))}</Text>
                      </View>
                      <Text style={[styles.patientTableCell, styles.appointmentSpecialty]}>{String(row.specialty ?? '—')}</Text>
                      <Text style={[styles.patientTableCell, styles.appointmentDoctor]} numberOfLines={1}>{String(row.doctor_name ?? '—')}</Text>
                      <Text style={[styles.patientTableCell, styles.appointmentService]}>{String(row.service_type ?? 'OPD')}</Text>
                      <Text style={[styles.patientTableCell, styles.patientClinic]} numberOfLines={1}>{String(row.clinic_name ?? '—')}</Text>
                      <Text style={[styles.patientTableCell, styles.appointmentStatusCell]}>{String(row.status ?? 'scheduled').replace(/_/g, ' ')}</Text>
                      <View style={[styles.patientTableCell, styles.patientActions, styles.patientRowActions]}>
                        {canUpdate ? <Pressable accessibilityRole="button" onPress={() => startEdit(row)}><Text style={styles.editHint}>Edit</Text></Pressable> : null}
                        {canDelete ? <Pressable accessibilityRole="button" onPress={() => remove(row)}><Text style={styles.deleteText}>Delete</Text></Pressable> : null}
                      </View>
                    </View>
                  );
                })}
              </View>
            </ScrollView>
          </Card>
        ) : null}
        {moduleName === 'patients' ? (
          <Card style={styles.patientTableCard}>
            <ScrollView horizontal showsHorizontalScrollIndicator>
              <View style={styles.patientTable}>
                <View style={[styles.patientTableRow, styles.patientTableHeader]}>
                  <Text style={[styles.patientTableCell, styles.patientSerial]}>#</Text>
                  <Pressable onPress={() => togglePatientSort('id')} style={[styles.patientTableCell, styles.patientId]}>
                    <Text style={styles.patientTableHeaderText}>Patient ID {patientSort === 'id' ? (patientSortDirection === 'asc' ? '↑' : '↓') : ''}</Text>
                  </Pressable>
                  <Pressable onPress={() => togglePatientSort('full_name')} style={[styles.patientTableCell, styles.patientName]}>
                    <Text style={styles.patientTableHeaderText}>Patient name {patientSort === 'full_name' ? (patientSortDirection === 'asc' ? '↑' : '↓') : ''}</Text>
                  </Pressable>
                  <Text style={[styles.patientTableCell, styles.patientPhone, styles.patientTableHeaderText]}>Mobile</Text>
                  <Text style={[styles.patientTableCell, styles.patientAge, styles.patientTableHeaderText]}>Age</Text>
                  <Text style={[styles.patientTableCell, styles.patientClinic, styles.patientTableHeaderText]}>Clinic</Text>
                  <Pressable onPress={() => togglePatientSort('created_at')} style={[styles.patientTableCell, styles.patientDate]}>
                    <Text style={styles.patientTableHeaderText}>Registered {patientSort === 'created_at' ? (patientSortDirection === 'asc' ? '↑' : '↓') : ''}</Text>
                  </Pressable>
                  <Text style={[styles.patientTableCell, styles.patientActions, styles.patientTableHeaderText]}>Actions</Text>
                </View>
                {sortedRows.map((row, index) => {
                  const age = getPatientAge(row.date_of_birth);
                  return (
                    <View key={String(row.id)} style={styles.patientTableRow}>
                      <Text style={[styles.patientTableCell, styles.patientSerial]}>{index + 1}</Text>
                      <Text style={[styles.patientTableCell, styles.patientId]}>{String(row.patient_code || formatPatientDisplayId(row.id))}</Text>
                      <Text style={[styles.patientTableCell, styles.patientName]} numberOfLines={1}>{String(row.full_name ?? '—')}</Text>
                      <Text style={[styles.patientTableCell, styles.patientPhone]}>{String(row.phone ?? '—')}</Text>
                      <Text style={[styles.patientTableCell, styles.patientAge]}>{age === null ? '—' : `${age} yrs`}</Text>
                      <Text style={[styles.patientTableCell, styles.patientClinic]} numberOfLines={1}>{String(row.clinic_name ?? '—')}</Text>
                      <Text style={[styles.patientTableCell, styles.patientDate]}>{formatClinicDateTime(row.created_at)}</Text>
                      <View style={[styles.patientTableCell, styles.patientActions, styles.patientRowActions]}>
                        {canUpdate ? <Pressable accessibilityRole="button" onPress={() => startEdit(row)}><Text style={styles.editHint}>Edit</Text></Pressable> : null}
                        {canDelete ? <Pressable accessibilityRole="button" onPress={() => remove(row)}><Text style={styles.deleteText}>Delete</Text></Pressable> : null}
                      </View>
                    </View>
                  );
                })}
              </View>
            </ScrollView>
          </Card>
        ) : moduleName === 'appointments' ? null : visibleRows.map((row) => (
            <Card key={String(row.id)} style={styles.row}>
              {moduleName === 'revenue' ? (
                <>
                  <View style={styles.revenueEntryHeading}>
                    <View style={styles.revenueEntryCopy}>
                      <Text style={styles.rowTitle}>{String(row.patient_name ?? 'Patient not linked')}</Text>
                      <Text style={styles.rowDetail}>
                        {String(row.invoice_number ?? 'Invoice')} · {String(row.description ?? 'Consultation')}
                      </Text>
                      <Text style={styles.rowDetail}>
                        {formatPatientDisplayId(row.patient_id)} · {String(row.patient_phone ?? 'No mobile number')} · {String(row.clinic_name ?? 'Clinic')}
                      </Text>
                      <Text style={styles.rowDetail}>
                        {formatClinicDateTime(row.paid_at ?? row.created_at)}
                        {row.payment_mode ? ` · ${String(row.payment_mode).toUpperCase()}` : ''}
                      </Text>
                    </View>
                    <Text style={[
                      styles.revenueStatus,
                      row.payment_status === 'paid' ? styles.revenueStatusPaid : styles.revenueStatusPending,
                    ]}>
                      {row.payment_status === 'paid' ? 'PAID' : 'BALANCE DUE'}
                    </Text>
                  </View>
                  <View style={styles.revenueAmounts}>
                    {[
                      { label: 'Bill total', value: row.gross_amount },
                      { label: 'Discount', value: row.discount_amount },
                      { label: 'Net payable', value: row.amount },
                      { label: 'Collected', value: row.amount_paid, emphasized: true },
                      { label: 'Balance due', value: row.balance_amount, due: Number(row.balance_amount) > 0 },
                    ].map(({ label, value, emphasized, due }) => (
                      <View key={label} style={styles.revenueAmountItem}>
                        <Text style={styles.revenueAmountLabel}>{label}</Text>
                        <Text style={[
                          styles.revenueAmountValue,
                          emphasized && styles.revenueAmountCollected,
                          due && styles.revenueAmountDue,
                        ]}>
                          {formatCurrency(value)}
                        </Text>
                      </View>
                    ))}
                  </View>
                  {row.payment_remarks ? <Text style={styles.rowDetail}>Payment note: {String(row.payment_remarks)}</Text> : null}
                </>
              ) : (
                <>
                  <Text style={styles.rowTitle}>{rowHeading[moduleName](row)}</Text>
                  <Text style={styles.rowDetail}>{rowDetails(moduleName, row)}</Text>
                </>
              )}
              {canUpdate || canDelete ? (
                <View style={styles.rowActions}>
                  {canUpdate ? <Pressable accessibilityRole="button" onPress={() => startEdit(row)} style={styles.rowAction}><Text style={styles.editHint}>Edit record</Text></Pressable> : null}
                  {canDelete ? <Pressable accessibilityRole="button" onPress={() => remove(row)} style={styles.deleteButton}><Text style={styles.deleteText}>Delete</Text></Pressable> : null}
                </View>
              ) : null}
            </Card>
        ))}
      </View>
    </StaffArea>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingBottom: 24 },
  periodCard: { gap: 8, padding: 14 },
  periodTitle: { color: theme.color.ink, fontSize: 13, fontWeight: '800' },
  financialSection: { gap: 10 },
  financialHeading: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 },
  financialTitle: { color: theme.color.ink, fontSize: 17, fontWeight: '800' },
  financialDescription: { color: theme.color.muted, fontSize: 12, marginTop: 3 },
  financialPeriod: { color: theme.color.muted, fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  financialGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  financialCard: { flexGrow: 1, flexBasis: 170, minWidth: 140, minHeight: 90, justifyContent: 'space-between', gap: 6, padding: 12 },
  financialCardLabel: { color: theme.color.muted, fontSize: 11, fontWeight: '700' },
  financialCardValue: { color: theme.color.ink, fontSize: 20, fontWeight: '800' },
  financialCardPositive: { color: theme.color.green },
  financialCardWarning: { color: theme.color.coral },
  financialCardDetail: { color: theme.color.muted, fontSize: 10, lineHeight: 14 },
  formTitle: { color: theme.color.ink, fontSize: 20, fontWeight: '700', marginBottom: 16 },
  pickerTitle: { color: theme.color.ink, fontSize: 14, fontWeight: '700', marginBottom: 8 },
  choiceList: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  choice: { borderWidth: 1, borderColor: theme.color.line, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: theme.color.white },
  choiceSelected: { borderColor: theme.color.green, backgroundColor: theme.color.mint },
  choiceText: { color: theme.color.ink, fontSize: 13 },
  choiceTextSelected: { fontWeight: '700' },
  selectField: { minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: theme.color.line, borderRadius: 12, paddingHorizontal: 13, backgroundColor: theme.color.white },
  selectValue: { color: theme.color.ink, fontSize: 13 },
  selectPlaceholder: { color: theme.color.muted, fontSize: 13 },
  selectChevron: { color: theme.color.muted, fontSize: 10, fontWeight: '800' },
  selectOptions: { marginTop: 4, padding: 5, borderWidth: 1, borderColor: theme.color.line, borderRadius: 12, backgroundColor: theme.color.white },
  selectOption: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 10 },
  specialtyGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 },
  specialtyCard: { flexGrow: 1, flexBasis: 220, gap: 4, borderWidth: 1, borderColor: theme.color.line, borderRadius: 14, padding: 12, backgroundColor: theme.color.white },
  specialtyDescription: { color: theme.color.muted, fontSize: 11 },
  patientPickerList: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  selectedPatient: { color: theme.color.green, fontSize: 12, fontWeight: '700', marginBottom: 8 },
  fieldGrid: {},
  fieldGridWide: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12 },
  fieldSlot: { minWidth: 0 },
  fieldHalfWidth: { width: '48%' },
  fieldFullWidth: { width: '100%' },
  registerFilters: { padding: 16 },
  registerTabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 10 },
  registerTab: { borderWidth: 1, borderColor: theme.color.line, borderRadius: 18, paddingHorizontal: 11, paddingVertical: 8, backgroundColor: theme.color.white },
  registerTabActive: { backgroundColor: theme.color.ink, borderColor: theme.color.ink },
  registerTabText: { color: theme.color.inkSoft, fontSize: 11, fontWeight: '700' },
  registerTabTextActive: { color: theme.color.white },
  registerSummary: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderTopWidth: 1, borderTopColor: theme.color.line, paddingTop: 10 },
  registerSummaryLabel: { color: theme.color.muted, fontSize: 12, fontWeight: '700' },
  registerTotals: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  emptyState: { gap: 10, padding: 14, backgroundColor: theme.color.mint },
  emptyStateText: { color: theme.color.inkSoft, fontSize: 13, lineHeight: 19 },
  registerCollected: { color: theme.color.green, fontSize: 12, fontWeight: '800' },
  registerOutstanding: { color: theme.color.coral, fontSize: 12, fontWeight: '800' },
  registerExpenseTotal: { color: theme.color.coral, fontSize: 14, fontWeight: '800' },
  registerNote: { color: theme.color.muted, fontSize: 10, lineHeight: 15 },
  patientTableCard: { padding: 0, overflow: 'hidden' },
  patientTable: { minWidth: 940 },
  appointmentTable: { minWidth: 1110 },
  patientTableRow: { flexDirection: 'row', alignItems: 'center', minHeight: 48, borderBottomWidth: 1, borderBottomColor: theme.color.line },
  patientTableHeader: { minHeight: 42, backgroundColor: theme.color.mint },
  patientTableCell: { paddingHorizontal: 10, paddingVertical: 9, color: theme.color.ink, fontSize: 12 },
  patientTableHeaderText: { color: theme.color.inkSoft, fontSize: 11, fontWeight: '800' },
  patientSerial: { width: 44, textAlign: 'center' },
  patientId: { width: 112 },
  patientName: { width: 160 },
  patientPhone: { width: 122 },
  patientAge: { width: 72 },
  patientClinic: { width: 140 },
  patientDate: { width: 176 },
  patientActions: { width: 112 },
  appointmentDateCell: { width: 140 },
  appointmentSpecialty: { width: 118 },
  appointmentDoctor: { width: 155 },
  appointmentService: { width: 90 },
  appointmentStatusCell: { width: 105 },
  appointmentPatientName: { color: theme.color.ink, fontSize: 12, fontWeight: '700' },
  appointmentPatientId: { color: theme.color.muted, fontSize: 10, marginTop: 2 },
  patientRowActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  dateTimeGroup: { marginBottom: 8 },
  dateTimeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  dateTimeInput: { flexGrow: 1, flexBasis: 185, minWidth: 0 },
  helper: { color: theme.color.muted, fontSize: 13, lineHeight: 19 },
  row: { gap: 7 },
  revenueEntryHeading: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 14 },
  revenueEntryCopy: { flex: 1, gap: 4, minWidth: 0 },
  revenueStatus: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  revenueStatusPaid: { color: theme.color.green },
  revenueStatusPending: { color: theme.color.coral },
  revenueAmounts: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.color.line },
  revenueAmountItem: { flexGrow: 1, flexBasis: 90, gap: 3 },
  revenueAmountLabel: { color: theme.color.muted, fontSize: 10, fontWeight: '700' },
  revenueAmountValue: { color: theme.color.ink, fontSize: 13, fontWeight: '700' },
  revenueAmountCollected: { color: theme.color.green, fontWeight: '800' },
  revenueAmountDue: { color: theme.color.coral, fontWeight: '800' },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: 18, marginTop: 2 },
  rowAction: { paddingVertical: 6 },
  rowTitle: { color: theme.color.ink, fontSize: 16, fontWeight: '700' },
  rowDetail: { color: theme.color.muted, fontSize: 13, lineHeight: 19 },
  editHint: { color: theme.color.green, fontSize: 12, fontWeight: '700' },
  deleteButton: { paddingVertical: 12, alignItems: 'center' },
  deleteText: { color: theme.color.danger, fontWeight: '700' },
});
