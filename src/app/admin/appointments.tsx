import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '@/auth/AuthProvider';
import { StaffArea } from '@/components/StaffArea';
import { AppButton, Card, Notice } from '@/components/ui';
import { DateTimeField } from '@/components/DateTimeField';
import { getAppointmentServiceLabel } from '@/constants/appointment-services';
import { theme } from '@/constants/theme';
import { formatDateDisplay, formatTimeDisplay, goaDateInput, goaDateIso, goaDateTimeStorage } from '@/lib/dates';
import { apiDelete, apiGet, apiPatch } from '@/lib/api';

type Appointment = {
  id: string;
  patient_id: string;
  appointment_at: string;
  service_type?: string | null;
  status: string;
  patient_name: string | null;
  patient_code: string | null;
  clinic_name: string | null;
};

function shiftDate(value: string, days: number) {
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export default function AdminAppointments() {
  const { profile } = useAuth();
  const [items, setItems] = useState<Appointment[]>([]);
  const [filter, setFilter] = useState<'today' | 'week' | 'all' | 'recent'>('today');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const loadAppointments = useCallback(async () => {
    if (profile?.role !== 'doctor' && profile?.role !== 'admin') return;
    setLoading(true);
    setError(null);
    try {
      const now = new Date();
      const today = goaDateIso(goaDateInput(now));
      if (!today) throw new Error('The clinic date could not be determined.');
      const params: Record<string, string> = {
        module: 'appointments',
        ascending: filter === 'recent' ? '0' : '1',
      };
      if (filter === 'today') {
        params.from = today;
        params.to = today;
      }
      if (filter === 'week') {
        params.from = today;
        params.to = shiftDate(today, 6);
      }
      if (filter === 'recent') {
        params.from = shiftDate(today, -30);
        params.to = today;
      }
      if (filter === 'all') {
        params.from = today;
        params.upcoming = '1';
      }
      const { appointments } = await apiGet<{ appointments: Appointment[] }>('mt-module', params);
      setItems(appointments);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load appointments.');
    } finally {
      setLoading(false);
    }
  }, [filter, profile?.role]);

  useEffect(() => {
    const timer = setTimeout(() => { void loadAppointments(); }, 0);
    return () => clearTimeout(timer);
  }, [loadAppointments]);

  const updateStatus = async (id: string, status: 'completed' | 'cancelled') => {
    setError(null);
    try {
      await apiPatch('mt-module', { status }, { module: 'appointments', id });
    } catch (updateError) {
      setError(`Could not update appointment: ${updateError instanceof Error ? updateError.message : 'server error'}`);
      return;
    }
    await loadAppointments();
  };

  const editAppointment = (item: Appointment) => {
    const dateParts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(item.appointment_at));
    const time = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(item.appointment_at)).toUpperCase();
    setEditingId(item.id);
    setEditDate(dateParts);
    setEditTime(time);
    setDeleteId(null);
  };

  const saveAppointment = async (id: string) => {
    const appointmentAt = goaDateTimeStorage(editDate, editTime);
    if (!appointmentAt) {
      setError('Choose a valid appointment date and time.');
      return;
    }
    setError(null);
    try {
      await apiPatch('mt-module', { appointment_at: appointmentAt }, { module: 'appointments', id });
      setEditingId(null);
      await loadAppointments();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not edit this appointment.');
    }
  };

  const deleteAppointment = async (id: string) => {
    if (deleteId !== id) {
      setDeleteId(id);
      setEditingId(null);
      return;
    }
    setError(null);
    try {
      await apiDelete('mt-module', { module: 'appointments', id });
      setDeleteId(null);
      await loadAppointments();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Could not delete this appointment.');
    }
  };

  return (
    <StaffArea active="Appointments" title="Appointments across every clinic">
      <View style={styles.content}>
        <View style={styles.filterRow}>
          {(['today', 'week', 'all', 'recent'] as const).map((value) => (
            <Pressable key={value} onPress={() => setFilter(value)} style={[styles.filterButton, filter === value && styles.filterActive]}>
              <Text style={[styles.filterText, filter === value && styles.filterTextActive]}>
                {value === 'today' ? 'Today' : value === 'week' ? 'Next 7 days' : value === 'recent' ? 'Recent visits' : 'All upcoming'}
              </Text>
            </Pressable>
          ))}
          <Text style={styles.resultCount}>{items.length} {items.length === 1 ? 'appointment' : 'appointments'}</Text>
          <AppButton compact variant="outline" onPress={() => void loadAppointments()} disabled={loading}>
            Refresh list
          </AppButton>
        </View>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {loading ? <Text style={styles.loading}>Loading appointment list…</Text> : null}
        {!loading && items.length === 0 ? <Notice>No appointments match this view.</Notice> : null}
        {items.map((item) => {
          const dateLabel = formatDateDisplay(item.appointment_at);
          const [day, month, year] = dateLabel.split('/');
          return (
            <Card key={item.id} style={styles.row}>
              <View style={styles.dateBadge}>
                <Text style={styles.dateDay}>{year ? `${day}/${month}` : dateLabel}</Text>
                {year ? <Text style={styles.dateYear}>{year}</Text> : null}
              </View>
              <View style={styles.info}>
                <Text style={styles.patient}>{item.patient_name ?? 'Patient'}</Text>
                <Text style={styles.detail}>{getAppointmentServiceLabel(item.service_type)}</Text>
                {item.patient_id ? (
                  <Pressable onPress={() => router.push({ pathname: '/admin/patient/[id]', params: { id: item.patient_id } })}>
                    <Text style={styles.patientCodeLink}>{item.patient_code ?? 'Patient record'}</Text>
                  </Pressable>
                ) : <Text style={styles.detail}>No patient ID</Text>}
                <Text style={styles.detail}>{item.clinic_name ?? 'Clinic'}</Text>
                <Text style={styles.detail}>{formatTimeDisplay(item.appointment_at)}</Text>
                {editingId === item.id ? (
                  <View style={styles.editForm}>
                    <DateTimeField label="Appointment date" mode="date" value={editDate} onChangeText={setEditDate} />
                    <DateTimeField label="Appointment time" mode="time" value={editTime} onChangeText={setEditTime} />
                    <View style={styles.editActions}>
                      <AppButton compact onPress={() => void saveAppointment(item.id)}>Save changes</AppButton>
                      <AppButton compact variant="outline" onPress={() => setEditingId(null)}>Close</AppButton>
                    </View>
                  </View>
                ) : null}
              </View>
              <View style={styles.actions}>
                <Text style={styles.status}>{item.status.replace('_', ' ')}</Text>
                {item.status === 'confirmed' ? (
                  <View style={styles.actionButtons}>
                    <Pressable onPress={() => editAppointment(item)} style={styles.editButton}>
                      <Text style={styles.editText}>Edit</Text>
                    </Pressable>
                    <Pressable onPress={() => void updateStatus(item.id, 'completed')} style={styles.completeButton}>
                      <Text style={styles.completeText}>Complete</Text>
                    </Pressable>
                    <Pressable onPress={() => void updateStatus(item.id, 'cancelled')} style={styles.cancelButton}>
                      <Text style={styles.cancelText}>Cancel</Text>
                    </Pressable>
                    <Pressable onPress={() => void deleteAppointment(item.id)} style={styles.cancelButton}>
                      <Text style={styles.cancelText}>{deleteId === item.id ? 'Confirm delete' : 'Delete'}</Text>
                    </Pressable>
                  </View>
                ) : null}
                {item.status === 'completed' && item.patient_id ? (
                  <Pressable
                    onPress={() => router.push({ pathname: '/admin/new-record', params: { patient_id: item.patient_id } })}
                    style={styles.completeButton}
                  >
                    <Text style={styles.completeText}>Add visit notes</Text>
                  </Pressable>
                ) : null}
              </View>
            </Card>
          );
        })}
      </View>
    </StaffArea>
  );
}

const styles = StyleSheet.create({
  content: { gap: 12, paddingBottom: 25 },
  blockCard: { gap: 14, padding: 18 },
  blockHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  blockIcon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.coralSoft },
  blockCopy: { flex: 1, gap: 4 },
  blockTitle: { color: theme.color.ink, fontSize: 18, fontWeight: '800' },
  blockText: { color: theme.color.muted, fontSize: 13, lineHeight: 19 },
  blockFields: { gap: 12 },
  fieldLabel: { color: theme.color.inkSoft, fontSize: 11, fontWeight: '700', marginBottom: 7 },
  clinicChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  clinicChoice: { borderWidth: 1, borderColor: theme.color.line, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: theme.color.white },
  clinicChoiceActive: { backgroundColor: theme.color.ink, borderColor: theme.color.ink },
  clinicChoiceText: { color: theme.color.ink, fontSize: 11, fontWeight: '700' },
  clinicChoiceTextActive: { color: theme.color.white },
  blockRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingTop: 10, borderTopWidth: 1, borderColor: theme.color.line },
  blockRowCopy: { flex: 1, gap: 3 },
  blockRowTitle: { color: theme.color.ink, fontSize: 12, fontWeight: '800' },
  removeButton: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.coralSoft },
  filterRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 5, flexWrap: 'wrap' },
  filterButton: { backgroundColor: theme.color.white, borderWidth: 1, borderColor: theme.color.line, borderRadius: 20, paddingHorizontal: 13, paddingVertical: 9 },
  filterActive: { backgroundColor: theme.color.ink, borderColor: theme.color.ink },
  filterText: { color: theme.color.ink, fontSize: 14, fontWeight: '700' },
  filterTextActive: { color: theme.color.white },
  resultCount: { color: theme.color.muted, fontSize: 14, marginLeft: 'auto' },
  loading: { color: theme.color.muted, fontSize: 15, padding: 10 },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 14, padding: 15 },
  dateBadge: { width: 58, height: 51, flexShrink: 0, borderRadius: 13, backgroundColor: theme.color.mint, alignItems: 'center', justifyContent: 'center' },
  dateDay: { color: theme.color.ink, fontSize: 10, fontWeight: '700', textAlign: 'center' },
  dateYear: { color: theme.color.muted, fontSize: 9, lineHeight: 12, fontWeight: '700', textAlign: 'center' },
  patientCodeLink: { color: theme.color.green, fontSize: 13, fontWeight: '700', textDecorationLine: 'underline' },
  info: { flex: 1, minWidth: 180, gap: 4 },
  patient: { color: theme.color.ink, fontSize: 16, fontWeight: '700' },
  detail: { color: theme.color.muted, fontSize: 14 },
  actions: { alignItems: 'flex-end', gap: 7 },
  status: { color: theme.color.green, fontSize: 13, textTransform: 'capitalize', fontWeight: '800' },
  actionButtons: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' },
  editForm: { marginTop: 10, padding: 12, borderRadius: 12, backgroundColor: theme.color.adminBackground },
  editActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  editButton: { backgroundColor: theme.color.mint, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 9 },
  editText: { color: theme.color.ink, fontSize: 13, fontWeight: '800' },
  completeButton: { backgroundColor: theme.color.mint, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 9 },
  completeText: { color: theme.color.green, fontSize: 13, fontWeight: '800' },
  cancelButton: { backgroundColor: theme.color.coralSoft, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 9 },
  cancelText: { color: theme.color.danger, fontSize: 13, fontWeight: '800' },
});
