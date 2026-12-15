import { Save, Settings2 } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { StaffArea } from '@/components/StaffArea';
import { AppButton, Card, Field, Notice } from '@/components/ui';
import { DateTimeField } from '@/components/DateTimeField';
import { theme } from '@/constants/theme';
import { apiGet, apiPut } from '@/lib/api';

type ScheduleEntry = {
  day_of_week: number;
  session_number: number;
  opens_at: string;
  closes_at: string;
  is_active: boolean;
};

type ClinicSchedule = {
  slug: string;
  name: string;
  slot_duration_minutes: number;
  appointments_per_slot: number;
  schedules: ScheduleEntry[];
};
const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function displayTime(value: string) {
  const match = /^(\d{2}):(\d{2})/.exec(value);
  if (!match) return value;
  const hours = Number(match[1]);
  return `${hours % 12 || 12}:${match[2]} ${hours >= 12 ? 'PM' : 'AM'}`;
}

function apiTime(value: string) {
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(value.trim());
  if (!match) return value;
  let hours = Number(match[1]) % 12;
  if (match[3].toUpperCase() === 'PM') hours += 12;
  return `${String(hours).padStart(2, '0')}:${match[2]}`;
}

export default function ClinicSettingsScreen() {
  const [clinics, setClinics] = useState<ClinicSchedule[]>([]);
  const [savingSchedule, setSavingSchedule] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { clinics: rows } = await apiGet<{ clinics: ClinicSchedule[] }>('tenant-clinic-schedules');
      setClinics(rows.map((clinic) => ({
        ...clinic,
        slot_duration_minutes: Number(clinic.slot_duration_minutes ?? 30),
        appointments_per_slot: Number(clinic.appointments_per_slot ?? 2),
        schedules: weekdays.flatMap((_, index) => [1, 2].map((sessionNumber) => (
          clinic.schedules.find((item) => item.day_of_week === index + 1 && item.session_number === sessionNumber) ?? {
            day_of_week: index + 1,
            session_number: sessionNumber,
            opens_at: '',
            closes_at: '',
            is_active: false,
          }
        ))),
      })).map((clinic) => ({
        ...clinic,
        schedules: clinic.schedules.map((entry) => ({
          ...entry,
          opens_at: displayTime(entry.opens_at),
          closes_at: displayTime(entry.closes_at),
        })),
      })));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load clinic schedules.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => { void loadSettings(); }, 0);
    return () => clearTimeout(timer);
  }, [loadSettings]);

  const updateSchedule = (slug: string, day: number, session: number, patch: Partial<ScheduleEntry>) => {
    setClinics((current) => current.map((clinic) => clinic.slug !== slug
      ? clinic
      : {
        ...clinic,
        schedules: clinic.schedules.map((entry) => (
          entry.day_of_week === day && entry.session_number === session ? { ...entry, ...patch } : entry
        )),
      }));
  };

  const updateClinicSettings = (slug: string, patch: Partial<Pick<ClinicSchedule, 'slot_duration_minutes' | 'appointments_per_slot'>>) => {
    setClinics((current) => current.map((clinic) => clinic.slug === slug ? { ...clinic, ...patch } : clinic));
  };

  const saveSchedule = async (clinic: ClinicSchedule) => {
    const active = clinic.schedules.filter((entry) => entry.is_active);
    if (![15, 30].includes(clinic.slot_duration_minutes)) {
      setError(`${clinic.name}: choose a 15- or 30-minute slot length.`);
      setSuccess(null);
      return;
    }
    if (!Number.isInteger(clinic.appointments_per_slot) || clinic.appointments_per_slot < 1 || clinic.appointments_per_slot > 100) {
      setError(`${clinic.name}: appointments per slot must be between 1 and 100.`);
      setSuccess(null);
      return;
    }
    if (active.some((entry) => !entry.opens_at || !entry.closes_at)) {
      setError(`${clinic.name}: choose both opening and closing times for every active day.`);
      setSuccess(null);
      return;
    }
    setSavingSchedule(clinic.slug);
    setError(null);
    setSuccess(null);
    try {
      await apiPut('tenant-clinic-schedules', {
        clinic_slug: clinic.slug,
        slot_duration_minutes: clinic.slot_duration_minutes,
        appointments_per_slot: clinic.appointments_per_slot,
        schedules: clinic.schedules.map((entry) => ({
          ...entry,
          opens_at: apiTime(entry.opens_at),
          closes_at: apiTime(entry.closes_at),
        })),
      });
      setSuccess(`${clinic.name} schedule saved. ${active.length} session${active.length === 1 ? '' : 's'} are now available for booking.`);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save clinic timings.');
    } finally {
      setSavingSchedule(null);
    }
  };

  return (
    <StaffArea active="Settings" title="Clinic schedules">
      <View style={styles.content}>
        <Card style={styles.intro}>
          <View style={styles.introIcon}><Settings2 size={18} color={theme.color.green} /></View>
          <View style={styles.introCopy}>
            <Text style={styles.introTitle}>Manage clinic availability</Text>
            <Text style={styles.introText}>Set clinic hours, choose 15- or 30-minute slots, and control how many appointments fit each slot. Public booking and clinic appointment tools use these settings.</Text>
          </View>
        </Card>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {success ? <Notice tone="success">{success}</Notice> : null}
        {loading ? <Text style={styles.loading}>Loading clinic schedules…</Text> : null}
        {!loading && clinics.length === 0 ? <Text style={styles.loading}>No active clinics are configured for this workspace.</Text> : null}
        {clinics.map((clinic) => (
          <Card key={clinic.slug} style={styles.card}>
            <Text style={styles.clinicName}>{clinic.name}</Text>
            <Text style={styles.cardHint}>Session hours must contain complete slots and cannot overlap. Only clinic owners and administrators can change these settings.</Text>
            <View style={styles.settingsRow}>
              <View style={styles.settingGroup}>
                <Text style={styles.settingLabel}>Appointment slot length</Text>
                <View style={styles.slotOptions}>
                  {[15, 30].map((minutes) => (
                    <Pressable
                      accessibilityRole="radio"
                      accessibilityState={{ selected: clinic.slot_duration_minutes === minutes }}
                      key={minutes}
                      onPress={() => updateClinicSettings(clinic.slug, { slot_duration_minutes: minutes })}
                      style={[styles.slotOption, clinic.slot_duration_minutes === minutes && styles.slotOptionActive]}
                    >
                      <Text style={[styles.slotOptionText, clinic.slot_duration_minutes === minutes && styles.slotOptionTextActive]}>{minutes} minutes</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
              <View style={styles.capacityField}>
                <Field
                  label="Appointments per slot"
                  value={String(clinic.appointments_per_slot)}
                  onChangeText={(value) => updateClinicSettings(clinic.slug, { appointments_per_slot: value.trim() ? Number(value) : 0 })}
                  keyboardType="number-pad"
                  maxLength={3}
                />
              </View>
            </View>
            {clinic.schedules.map((entry) => (
              <View key={`${entry.day_of_week}-${entry.session_number}`} style={styles.scheduleRow}>
                <View style={styles.dayLabel}>
                  <Text style={styles.dayName}>{weekdays[entry.day_of_week - 1]}</Text>
                  <Text style={styles.sessionName}>Session {entry.session_number}</Text>
                </View>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: entry.is_active }}
                  onPress={() => updateSchedule(clinic.slug, entry.day_of_week, entry.session_number, { is_active: !entry.is_active })}
                  style={[styles.sessionToggle, entry.is_active && styles.dayToggleActive]}
                >
                  <Text style={[styles.dayToggleText, entry.is_active && styles.dayToggleTextActive]}>{entry.is_active ? 'Active' : 'Closed'}</Text>
                </Pressable>
                <View style={styles.timeColumn}>
                  <DateTimeField label="Opens" mode="time" value={entry.opens_at} onChangeText={(opens_at) => updateSchedule(clinic.slug, entry.day_of_week, entry.session_number, { opens_at })} placeholder="10:00 AM" />
                </View>
                <View style={styles.timeColumn}>
                  <DateTimeField label="Closes" mode="time" value={entry.closes_at} onChangeText={(closes_at) => updateSchedule(clinic.slug, entry.day_of_week, entry.session_number, { closes_at })} placeholder="1:00 PM" />
                </View>
              </View>
            ))}
            <AppButton compact onPress={() => void saveSchedule(clinic)} disabled={savingSchedule === clinic.slug} icon={<Save size={14} color={theme.color.white} />}>
              {savingSchedule === clinic.slug ? 'Saving schedule…' : 'Save clinic schedule'}
            </AppButton>
          </Card>
        ))}
      </View>
    </StaffArea>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: 1050, alignSelf: 'center', gap: 12, paddingBottom: 32 },
  intro: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  introIcon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.mint },
  introCopy: { flex: 1, gap: 4 },
  introTitle: { color: theme.color.ink, fontSize: 18, fontWeight: '700' },
  introText: { color: theme.color.muted, fontSize: 15, lineHeight: 22 },
  loading: { color: theme.color.muted, fontSize: 15 },
  card: { padding: 18 },
  clinicName: { color: theme.color.ink, fontSize: 18, fontWeight: '800', marginBottom: 12 },
  cardHint: { color: theme.color.muted, fontSize: 14, lineHeight: 20, marginBottom: 14 },
  settingsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, alignItems: 'flex-end', marginBottom: 16 },
  settingGroup: { gap: 8 },
  settingLabel: { color: theme.color.ink, fontSize: 13, fontWeight: '700' },
  slotOptions: { flexDirection: 'row', gap: 8 },
  slotOption: { minHeight: 42, justifyContent: 'center', paddingHorizontal: 13, borderRadius: 11, borderWidth: 1, borderColor: theme.color.line },
  slotOptionActive: { backgroundColor: theme.color.ink, borderColor: theme.color.ink },
  slotOptionText: { color: theme.color.ink, fontSize: 13, fontWeight: '700' },
  slotOptionTextActive: { color: theme.color.white },
  capacityField: { flex: 1, minWidth: 180, maxWidth: 280 },
  scheduleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, marginBottom: 8, flexWrap: 'wrap' },
  dayLabel: { width: 110, gap: 3, paddingBottom: 8 },
  dayName: { color: theme.color.ink, fontWeight: '700' },
  sessionName: { color: theme.color.muted, fontSize: 12 },
  sessionToggle: { minWidth: 78, minHeight: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, borderColor: theme.color.line, backgroundColor: theme.color.paper },
  dayToggleActive: { backgroundColor: theme.color.green, borderColor: theme.color.green },
  dayToggleText: { color: theme.color.ink, fontWeight: '700' },
  dayToggleTextActive: { color: theme.color.white },
  timeColumn: { flex: 1, minWidth: 145 },
});
