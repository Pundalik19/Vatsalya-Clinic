import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { StaffArea } from '@/components/StaffArea';
import { AppButton, Card, Field, Notice } from '@/components/ui';
import { apiDelete, apiGet, apiPatch, apiPost } from '@/lib/api';
import { theme } from '@/constants/theme';

type ModuleName = 'patients' | 'appointments' | 'visits' | 'revenue' | 'expenses' | 'seminars';
type Row = Record<string, string | number | null | undefined>;
type Clinic = { id: string; name: string };
type Patient = { id: string; full_name: string; patient_code: string };
type ModuleConfig = {
  title: string;
  listKey: ModuleName;
  create: { key: string; label: string; placeholder?: string; multiline?: boolean }[];
  update: { key: string; label: string; placeholder?: string; multiline?: boolean }[];
};

function formatClinicDateTime(value: unknown): string {
  const text = String(value ?? '');
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(text);
  if (!match) return text;
  const utcMillis = Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
    Number(match[6] ?? 0),
  );
  const local = new Date(utcMillis + 330 * 60 * 1000).toISOString();
  return `${local.slice(0, 10)} ${local.slice(11, 16)}`;
}

const configs: Record<ModuleName, ModuleConfig> = {
  patients: {
    title: 'Patients',
    listKey: 'patients',
    create: [
      { key: 'full_name', label: 'Patient name' },
      { key: 'phone', label: 'Mobile number' },
      { key: 'email', label: 'Email (optional)' },
      { key: 'date_of_birth', label: 'Date of birth (optional)', placeholder: 'YYYY-MM-DD' },
      { key: 'age_years', label: 'Age (optional)' },
    ],
    update: [
      { key: 'full_name', label: 'Patient name' },
      { key: 'phone', label: 'Mobile number' },
      { key: 'email', label: 'Email' },
      { key: 'date_of_birth', label: 'Date of birth', placeholder: 'YYYY-MM-DD' },
      { key: 'age_years', label: 'Age' },
    ],
  },
  appointments: {
    title: 'Appointments',
    listKey: 'appointments',
    create: [
      { key: 'appointment_at', label: 'Appointment date and time', placeholder: 'YYYY-MM-DD HH:mm' },
      { key: 'service_type', label: 'Service', placeholder: 'OPD, ENDOSCOPY, MINOR_S1, MAJOR_S2' },
    ],
    update: [
      { key: 'appointment_at', label: 'Appointment date and time', placeholder: 'YYYY-MM-DD HH:mm' },
      { key: 'service_type', label: 'Service' },
      { key: 'status', label: 'Status', placeholder: 'confirmed, completed, cancelled, no_show' },
    ],
  },
  visits: {
    title: 'Visits',
    listKey: 'visits',
    create: [
      { key: 'visited_at', label: 'Visit date and time', placeholder: 'YYYY-MM-DD HH:mm' },
      { key: 'chief_complaint', label: 'Chief complaint', multiline: true },
      { key: 'history', label: 'History', multiline: true },
      { key: 'diagnosis', label: 'Diagnosis', multiline: true },
      { key: 'treatment_plan', label: 'Treatment plan', multiline: true },
      { key: 'clinical_notes', label: 'Clinical notes', multiline: true },
    ],
    update: [
      { key: 'visited_at', label: 'Visit date and time', placeholder: 'YYYY-MM-DD HH:mm' },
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
      { key: 'spent_at', label: 'Date and time', placeholder: 'YYYY-MM-DD HH:mm' },
    ],
    update: [
      { key: 'category', label: 'Category' },
      { key: 'description', label: 'Description' },
      { key: 'amount', label: 'Amount' },
      { key: 'spent_at', label: 'Date and time', placeholder: 'YYYY-MM-DD HH:mm' },
    ],
  },
  seminars: {
    title: 'Seminars',
    listKey: 'seminars',
    create: [
      { key: 'title', label: 'Seminar title' },
      { key: 'seminar_at', label: 'Date and time', placeholder: 'YYYY-MM-DD HH:mm' },
      { key: 'slots', label: 'Available seats' },
    ],
    update: [
      { key: 'title', label: 'Seminar title' },
      { key: 'seminar_at', label: 'Date and time', placeholder: 'YYYY-MM-DD HH:mm' },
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
    case 'patients': return `${row.patient_code ?? ''}  ${row.phone ?? ''}`;
    case 'appointments': return `${row.clinic_name ?? ''}  ·  ${formatClinicDateTime(row.appointment_at)}  ·  ${row.status ?? ''}`;
    case 'visits': return `${row.clinic_name ?? ''}  ·  ${formatClinicDateTime(row.visited_at)}`;
    case 'revenue': return `${row.clinic_name ?? ''}  ·  ₹${row.amount_paid ?? 0} received of ₹${row.amount ?? 0}  ·  ${row.payment_status ?? ''}`;
    case 'expenses': return `${row.clinic_name ?? ''}  ·  ₹${row.amount ?? 0}  ·  ${formatClinicDateTime(row.spent_at)}`;
    case 'seminars': return `${formatClinicDateTime(row.seminar_at)}  ·  ${row.registration_count ?? 0}/${row.slots ?? 0} registrations`;
  }
}

export default function ClinicModuleScreen() {
  const { module: moduleParam } = useLocalSearchParams<{ module: string }>();
  const moduleName = (Array.isArray(moduleParam) ? moduleParam[0] : moduleParam) as ModuleName;
  const config = configs[moduleName];
  const [rows, setRows] = useState<Row[]>([]);
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<Row | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!config) return;
    setLoading(true);
    setError(null);
    try {
      const response = await apiGet<Record<string, Row[]>>('mt-module', { module: moduleName });
      setRows(response[config.listKey] ?? []);
      if (['appointments', 'visits', 'revenue', 'expenses'].includes(moduleName)) {
        const clinicResponse = await apiGet<{ clinics: Clinic[] }>('mt-clinics');
        setClinics(clinicResponse.clinics);
      }
      if (['appointments', 'visits', 'revenue'].includes(moduleName)) {
        const patientResponse = await apiGet<{ patients: Patient[] }>('mt-module', { module: 'patients' });
        setPatients(patientResponse.patients);
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load this clinic module.');
    } finally {
      setLoading(false);
    }
  }, [config, moduleName]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void load();
    });
    return () => { active = false; };
  }, [load]);

  const fields = useMemo(() => editing ? config?.update ?? [] : config?.create ?? [], [config, editing]);
  if (!config) {
    return <StaffArea active="" title="Unknown clinic module"><Notice tone="error">This clinic module is not available.</Notice></StaffArea>;
  }

  const startCreate = () => {
    setEditing(null);
    setDraft({});
    setError(null);
    setShowForm(true);
  };

  const startEdit = (row: Row) => {
    const values: Record<string, string> = {};
    for (const field of config.update) {
      const value = row[field.key];
      values[field.key] = ['appointment_at', 'visited_at', 'spent_at', 'seminar_at'].includes(field.key)
        ? formatClinicDateTime(value)
        : String(value ?? '');
    }
    if (['appointments', 'visits', 'revenue'].includes(moduleName)) {
      values.patient_id = String(row.patient_id ?? '');
    }
    if (['appointments', 'visits', 'revenue', 'expenses'].includes(moduleName)) {
      values.clinic_id = String(row.clinic_id ?? '');
    }
    setEditing(row);
    setDraft(values);
    setError(null);
    setShowForm(true);
  };

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    const body: Record<string, string | number | null> = {};
    for (const field of fields) {
      const value = draft[field.key]?.trim() ?? '';
      if (value !== '') body[field.key] = ['age_years', 'slots'].includes(field.key) ? Number(value) : value;
      else if (editing && field.key === 'age_years') body[field.key] = null;
      else if (editing && field.key === 'date_of_birth') body[field.key] = '';
    }
    if (['appointments', 'visits', 'revenue'].includes(moduleName)) {
      body.patient_id = draft.patient_id ?? '';
    }
    if (['appointments', 'visits', 'revenue', 'expenses'].includes(moduleName) && draft.clinic_id) {
      body.clinic_id = draft.clinic_id;
    }
    try {
      if (editing) await apiPatch('mt-module', body, { module: moduleName, id: String(editing.id) });
      else await apiPost('mt-module', body, { module: moduleName });
      setShowForm(false);
      setEditing(null);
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
          void apiDelete('mt-module', { module: moduleName, id: String(row.id) })
            .then(load)
            .catch((deleteError: unknown) => setError(deleteError instanceof Error ? deleteError.message : 'Could not delete this entry.'));
        },
      },
    ],
  );

  return (
    <StaffArea active={config.title} title={config.title}>
      <View style={styles.content}>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <AppButton onPress={showForm ? () => setShowForm(false) : startCreate}>
          {showForm ? 'Close form' : `Add ${moduleName === 'patients' ? 'patient' : moduleName === 'visits' ? 'visit' : moduleName === 'seminars' ? 'seminar' : moduleName === 'expenses' ? 'expense' : moduleName === 'revenue' ? 'bill' : 'appointment'}`}
        </AppButton>

        {showForm ? (
          <Card>
            <Text style={styles.formTitle}>{editing ? 'Edit entry' : `New ${config.title.toLowerCase().replace(/s$/, '')}`}</Text>
            {['appointments', 'visits', 'revenue', 'expenses'].includes(moduleName) ? (
              <>
                <Text style={styles.pickerTitle}>Clinic location</Text>
                <View style={styles.choiceList}>
                  {clinics.map((clinic) => (
                    <Pressable key={clinic.id} onPress={() => setDraft((current) => ({ ...current, clinic_id: clinic.id }))} style={[styles.choice, draft.clinic_id === clinic.id && styles.choiceSelected]}>
                      <Text style={[styles.choiceText, draft.clinic_id === clinic.id && styles.choiceTextSelected]}>{clinic.name}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : null}
            {['appointments', 'visits', 'revenue'].includes(moduleName) ? (
              <>
                <Text style={styles.pickerTitle}>Patient</Text>
                <View style={styles.choiceList}>
                  {patients.map((patient) => (
                    <Pressable key={patient.id} onPress={() => setDraft((current) => ({ ...current, patient_id: patient.id }))} style={[styles.choice, draft.patient_id === patient.id && styles.choiceSelected]}>
                      <Text style={[styles.choiceText, draft.patient_id === patient.id && styles.choiceTextSelected]}>{patient.full_name} · {patient.patient_code}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : null}
            {fields.map((field) => (
              <Field
                key={field.key}
                label={field.label}
                placeholder={field.placeholder}
                value={draft[field.key] ?? ''}
                onChangeText={(value) => setDraft((current) => ({ ...current, [field.key]: value }))}
                multiline={field.multiline}
                keyboardType={['amount', 'gross_amount', 'discount_amount', 'amount_paid', 'slots', 'age_years'].includes(field.key) ? 'decimal-pad' : 'default'}
                autoCapitalize={field.key === 'email' ? 'none' : 'sentences'}
              />
            ))}
            <Text style={styles.helper}>Date and time values use your clinic&apos;s local time (Asia/Kolkata).</Text>
            <AppButton onPress={() => void save()} disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Create entry'}</AppButton>
            {editing ? <Pressable onPress={() => remove(editing)} style={styles.deleteButton}><Text style={styles.deleteText}>Delete entry</Text></Pressable> : null}
          </Card>
        ) : null}

        {loading ? <Text style={styles.helper}>Loading clinic entries…</Text> : null}
        {!loading && rows.length === 0 ? <Notice>No entries are available in this clinic yet.</Notice> : null}
        {rows.map((row) => (
          <Pressable key={String(row.id)} onPress={() => startEdit(row)}>
            <Card style={styles.row}>
              <Text style={styles.rowTitle}>{rowHeading[moduleName](row)}</Text>
              <Text style={styles.rowDetail}>{rowDetails(moduleName, row)}</Text>
              <Text style={styles.editHint}>Tap to view or edit</Text>
            </Card>
          </Pressable>
        ))}
      </View>
    </StaffArea>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingBottom: 24 },
  formTitle: { color: theme.color.ink, fontSize: 20, fontWeight: '700', marginBottom: 16 },
  pickerTitle: { color: theme.color.ink, fontSize: 14, fontWeight: '700', marginBottom: 8 },
  choiceList: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  choice: { borderWidth: 1, borderColor: theme.color.line, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: theme.color.white },
  choiceSelected: { borderColor: theme.color.green, backgroundColor: theme.color.mint },
  choiceText: { color: theme.color.ink, fontSize: 13 },
  choiceTextSelected: { fontWeight: '700' },
  helper: { color: theme.color.muted, fontSize: 13, lineHeight: 19 },
  row: { gap: 7 },
  rowTitle: { color: theme.color.ink, fontSize: 16, fontWeight: '700' },
  rowDetail: { color: theme.color.muted, fontSize: 13, lineHeight: 19 },
  editHint: { color: theme.color.green, fontSize: 12, fontWeight: '700' },
  deleteButton: { paddingVertical: 12, alignItems: 'center' },
  deleteText: { color: theme.color.danger, fontWeight: '700' },
});
