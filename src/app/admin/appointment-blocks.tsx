import { CalendarOff, Trash2 } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { StaffArea } from '@/components/StaffArea';
import { AppButton, Card, Field, Notice } from '@/components/ui';
import { DateTimeField } from '@/components/DateTimeField';
import { theme } from '@/constants/theme';
import { formatDateDisplay, formatTimeDisplay, goaAppointmentIso } from '@/lib/dates';
import { apiDelete, apiGet, apiPost } from '@/lib/api';
import { scheduleWeekLines, type PublicClinicSchedule } from '@/lib/clinic-schedules';
import type { ClinicDashboard } from '@/lib/tenant-access';

type Block = { id: string; clinic_name: string | null; starts_at: string; ends_at: string; reason: string | null };
type DatabaseClinicSchedule = PublicClinicSchedule & { name: string };

export default function AppointmentBlocksScreen() {
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [clinicSchedules, setClinicSchedules] = useState<DatabaseClinicSchedule[]>([]);
  const [scheduleLoading, setScheduleLoading] = useState(true);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [accessLoading, setAccessLoading] = useState(true);
  const [canManage, setCanManage] = useState(false);
  const [clinic, setClinic] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const selectedClinic = clinicSchedules.find((item) => item.slug === clinic);
  const scheduleSummary = selectedClinic
    ? scheduleWeekLines(selectedClinic.schedules).join('\n')
    : clinicSchedules.map((item) => `${item.name}\n${scheduleWeekLines(item.schedules).join('\n')}`).join('\n\n');
  const slotSettingsSummary = selectedClinic
    ? `${selectedClinic.slot_duration_minutes ?? 30}-minute slots · ${selectedClinic.appointments_per_slot ?? 2} appointments per slot`
    : clinicSchedules.map((item) => `${item.name}: ${item.slot_duration_minutes ?? 30} min · ${item.appointments_per_slot ?? 2}/slot`).join(' · ');
  const availableDates = (() => {
    const dates: Date[] = [];
    const today = new Date();
    for (let offset = 0; offset < 60 && dates.length < 20; offset += 1) {
      const candidate = new Date(today);
      candidate.setDate(today.getDate() + offset);
      const dayOfWeek = candidate.getDay() || 7;
      const availableClinics = clinic
        ? clinicSchedules.filter((item) => item.slug === clinic)
        : clinicSchedules;
      const available = availableClinics.some((item) => item.schedules.some(
        (schedule) => schedule.is_active && schedule.day_of_week === dayOfWeek,
      ));
      if (available) dates.push(candidate);
    }
    return dates;
  })();
  const firstAvailableDate = availableDates[0]
    ? `${String(availableDates[0].getDate()).padStart(2, '0')}/${String(availableDates[0].getMonth() + 1).padStart(2, '0')}/${availableDates[0].getFullYear()}`
    : '';
  const dateValue = (candidate: Date) => `${String(candidate.getDate()).padStart(2, '0')}/${String(candidate.getMonth() + 1).padStart(2, '0')}/${candidate.getFullYear()}`;
  const activeStartDate = availableDates.some((candidate) => dateValue(candidate) === startDate) ? startDate : firstAvailableDate;
  const activeEndDate = availableDates.some((candidate) => dateValue(candidate) === endDate) ? endDate : activeStartDate;
  const activeStart = availableDates.find((candidate) => dateValue(candidate) === activeStartDate);
  const activeEnd = availableDates.find((candidate) => dateValue(candidate) === activeEndDate);
  const isDateSelected = (candidate: Date, selected: string) => {
    const value = `${String(candidate.getDate()).padStart(2, '0')}/${String(candidate.getMonth() + 1).padStart(2, '0')}/${candidate.getFullYear()}`;
    return value === selected;
  };

  const load = useCallback(async () => {
    setAccessLoading(true);
    setError(null);
    try {
      const [response, access] = await Promise.all([
        apiGet<{ blocks: Block[] }>('mt-appointment-blocks'),
        apiGet<ClinicDashboard>('mt-dashboard'),
      ]);
      setBlocks(response.blocks);
      setCanManage(Boolean(access.permissions?.appointments.update));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load blocked times.');
    } finally {
      setAccessLoading(false);
    }
  }, []);
  useEffect(() => { const timer = setTimeout(() => { void load(); }, 0); return () => clearTimeout(timer); }, [load]);

  const loadClinicSchedules = useCallback(async () => {
    setScheduleLoading(true);
    setScheduleError(null);
    try {
      const { clinics: rows } = await apiGet<{ clinics: DatabaseClinicSchedule[] }>('tenant-clinic-schedules');
      setClinicSchedules(rows);
    } catch (loadError) {
      setScheduleError(loadError instanceof Error ? loadError.message : 'Could not load clinic schedules.');
    } finally {
      setScheduleLoading(false);
    }
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => { void loadClinicSchedules(); }, 0);
    return () => clearTimeout(timer);
  }, [loadClinicSchedules]);

  const create = async () => {
    setError(null);
    if (!canManage) {
      setError('You need appointment update access to block availability.');
      return;
    }
    if (scheduleLoading || scheduleError || availableDates.length === 0) {
      setError('Clinic schedules are unavailable. Try again after they load.');
      return;
    }
    const startsAt = goaAppointmentIso(activeStartDate, start);
    const endsAt = goaAppointmentIso(activeEndDate, end);
    if (!startsAt || !endsAt) { setError('Choose a valid date, start time, and end time.'); return; }
    try {
      await apiPost('appointment-blocks', { clinic_slug: clinic || null, starts_at: startsAt, ends_at: endsAt, reason: reason.trim() || null });
      setStartDate(''); setEndDate(''); setStart(''); setEnd(''); setReason(''); setSuccess('Appointment availability blocked.');
      await load();
    } catch (saveError) { setError(saveError instanceof Error ? saveError.message : 'Could not block appointments.'); }
  };
  const remove = async (id: string) => {
    if (!canManage) return;
    try { await apiDelete('mt-appointment-blocks', { id }); setSuccess('Appointment block removed.'); await load(); }
    catch (removeError) { setError(removeError instanceof Error ? removeError.message : 'Could not remove this block.'); }
  };

  return (
    <StaffArea active="Block appointments" title="Block appointment availability">
      <View style={styles.content}>
        {accessLoading ? <Text style={styles.rangeHint}>Checking your scheduling permissions…</Text> : null}
        {!accessLoading && !canManage ? <Notice>You can view appointment blocks. Ask an administrator for appointment update rights to manage them.</Notice> : null}
        {canManage ? <Card style={styles.card}>
          <View style={styles.heading}><View style={styles.icon}><CalendarOff size={18} color={theme.color.coral} /></View><View style={styles.copy}><Text style={styles.title}>Doctor unavailable</Text><Text style={styles.text}>Block a short period for vacation, emergencies, or clinic-specific unavailability. Existing appointments stay unchanged.</Text></View></View>
          <Text style={styles.label}>Apply to</Text>
          <View style={styles.choices}>{[{ id: '', name: 'All clinics' }, ...clinicSchedules.map((item) => ({ id: item.slug, name: item.name }))].map((item) => <Pressable key={item.id} onPress={() => setClinic(item.id)} style={[styles.choice, clinic === item.id && styles.choiceActive]}><Text style={[styles.choiceText, clinic === item.id && styles.choiceTextActive]}>{item.name}</Text></Pressable>)}</View>
          <Text style={styles.label}>Weekly clinic hours</Text>
          <Text style={styles.scheduleSummary}>{scheduleSummary || 'No active clinic hours'}</Text>
          <Text style={styles.rangeHint}>{slotSettingsSummary}</Text>
          {scheduleLoading ? <Text style={styles.rangeHint}>Loading clinic schedules from the database…</Text> : null}
          {scheduleError ? <Notice tone="error">{scheduleError}</Notice> : null}
          {!scheduleLoading && !scheduleError && !clinicSchedules.some((item) => item.schedules.some((schedule) => schedule.is_active)) ? <Notice tone="error">No active clinic schedules are configured. Restore the clinic hours in Settings before blocking appointment times.</Notice> : null}
          <Text style={styles.rangeLabel}>Block from</Text>
          <View style={styles.dateChoices}>{availableDates.map((candidate) => {
            const value = dateValue(candidate);
            return <Pressable key={`start-${value}`} onPress={() => { setStartDate(value); if (activeEnd && candidate > activeEnd) setEndDate(value); }} style={[styles.dateChoice, isDateSelected(candidate, activeStartDate) && styles.dateChoiceActive]}><Text style={[styles.dateChoiceDay, isDateSelected(candidate, activeStartDate) && styles.choiceTextActive]}>{candidate.toLocaleDateString('en-IN', { weekday: 'short' })}</Text><Text style={[styles.dateChoiceText, isDateSelected(candidate, activeStartDate) && styles.choiceTextActive]}>{value}</Text></Pressable>;
          })}</View>
          <Text style={styles.rangeLabel}>Block until</Text>
          <View style={styles.dateChoices}>{availableDates.map((candidate) => {
            const value = dateValue(candidate);
            const disabled = Boolean(activeStart && candidate < activeStart);
            return <Pressable key={`end-${value}`} disabled={disabled} onPress={() => setEndDate(value)} style={[styles.dateChoice, isDateSelected(candidate, activeEndDate) && styles.dateChoiceActive, disabled && styles.dateChoiceDisabled]}><Text style={[styles.dateChoiceDay, isDateSelected(candidate, activeEndDate) && styles.choiceTextActive]}>{candidate.toLocaleDateString('en-IN', { weekday: 'short' })}</Text><Text style={[styles.dateChoiceText, isDateSelected(candidate, activeEndDate) && styles.choiceTextActive]}>{value}</Text></Pressable>;
          })}</View>
          <Text style={styles.rangeHint}>The selected time window will be blocked on every scheduled clinic day between these dates.</Text>
          <DateTimeField label="Starts at" mode="time" value={start} onChangeText={setStart} />
          <DateTimeField label="Ends at" mode="time" value={end} onChangeText={setEnd} />
          <Field label="Reason (optional)" value={reason} onChangeText={setReason} placeholder="Vacation, unavailable…" />
          <AppButton disabled={accessLoading || scheduleLoading || Boolean(scheduleError) || availableDates.length === 0} onPress={() => void create()}>Block bookings</AppButton>
        </Card> : null}
        {success ? <Notice tone="success">{success}</Notice> : null}
        {error ? <Notice tone="error">{error}</Notice> : null}
        {blocks.map((block) => <Card key={block.id} style={styles.row}><View style={styles.rowCopy}><Text style={styles.rowTitle}>{block.clinic_name ?? 'All clinics'}</Text><Text style={styles.text}>Blocked from {formatDateDisplay(block.starts_at)} {formatTimeDisplay(block.starts_at)} to {formatDateDisplay(block.ends_at)} {formatTimeDisplay(block.ends_at)}</Text><Text style={styles.blockStatus}>{block.reason ? `Reason: ${block.reason}` : 'Doctor not available'}</Text></View>{canManage ? <Pressable accessibilityRole="button" accessibilityLabel="Remove appointment block" onPress={() => void remove(block.id)} style={styles.remove}><Trash2 size={16} color={theme.color.coral} /></Pressable> : null}</Card>)}
      </View>
    </StaffArea>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingBottom: 30, maxWidth: 850, width: '100%', alignSelf: 'center' },
  card: { gap: 12, padding: 20 },
  heading: { flexDirection: 'row', gap: 12, alignItems: 'center', marginBottom: 6 },
  icon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.coralSoft },
  copy: { flex: 1, gap: 3 }, title: { color: theme.color.ink, fontSize: 19, fontWeight: '800' },
  text: { color: theme.color.muted, fontSize: 13, lineHeight: 19 }, label: { color: theme.color.ink, fontSize: 12, fontWeight: '800' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 }, choice: { borderWidth: 1, borderColor: theme.color.line, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 },
  choiceActive: { backgroundColor: theme.color.ink, borderColor: theme.color.ink }, choiceText: { color: theme.color.ink, fontSize: 11, fontWeight: '700' }, choiceTextActive: { color: theme.color.white },
  rangeLabel: { color: theme.color.ink, fontSize: 12, fontWeight: '800', marginTop: 4 },
  rangeHint: { color: theme.color.muted, fontSize: 12, lineHeight: 18 },
  scheduleSummary: { color: theme.color.inkSoft, fontSize: 12, lineHeight: 19, fontWeight: '600' },
  dateChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  dateChoice: { minWidth: 84, borderWidth: 1, borderColor: theme.color.line, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 8, alignItems: 'center' },
  dateChoiceActive: { backgroundColor: theme.color.ink, borderColor: theme.color.ink },
  dateChoiceDay: { color: theme.color.green, fontSize: 10, fontWeight: '800' },
  dateChoiceText: { color: theme.color.ink, fontSize: 11, fontWeight: '700', marginTop: 3 },
  dateChoiceDisabled: { opacity: 0.35 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: 16 }, rowCopy: { flex: 1, gap: 3 }, rowTitle: { color: theme.color.ink, fontSize: 13, fontWeight: '800' },
  remove: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.coralSoft },
  blockStatus: { color: theme.color.coral, fontSize: 12, fontWeight: '800' },
});
