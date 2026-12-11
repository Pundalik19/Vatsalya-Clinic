import { router } from 'expo-router';
import { ArrowRight, UserRound, X } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useAuth } from '@/auth/AuthProvider';
import { StaffArea } from '@/components/StaffArea';
import { AppButton, Card, Field, Notice } from '@/components/ui';
import { clinics } from '@/constants/clinics';
import { theme } from '@/constants/theme';
import { formatDateTimeDisplay } from '@/lib/dates';
import { apiGet } from '@/lib/api';

type Patient = {
  id: string;
  patient_code: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  date_of_birth: string | null;
  age_years: number | null;
  clinic_name: string | null;
  created_at: string;
};

export default function PatientsScreen() {
  const { profile } = useAuth();
  const { width } = useWindowDimensions();
  const compact = width < 600;
  const [patients, setPatients] = useState<Patient[]>([]);
  const [search, setSearch] = useState('');
  const [clinicFilter, setClinicFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestSequence = useRef(0);

  const loadPatients = useCallback(async (query: string) => {
    if (profile?.role !== 'doctor' && profile?.role !== 'admin') return;
    const requestId = ++requestSequence.current;
    setLoading(true);
    setError(null);
    try {
      const { patients: rows } = await apiGet<{ patients: Patient[] }>('patients', {
        q: query || undefined,
        clinic: clinicFilter || undefined,
      });
      if (requestId !== requestSequence.current) return;
      setPatients(rows);
    } catch (loadError) {
      if (requestId !== requestSequence.current) return;
      setError(loadError instanceof Error ? loadError.message : 'Could not load patient records.');
    } finally {
      if (requestId === requestSequence.current) setLoading(false);
    }
  }, [clinicFilter, profile?.role]);

  useEffect(() => {
    const timer = setTimeout(() => { void loadPatients(search.trim()); }, 250);
    return () => {
      clearTimeout(timer);
      requestSequence.current += 1;
    };
  }, [loadPatients, search]);

  return (
    <StaffArea active="Patients" title="Patient records">
      <View style={styles.content}>
        <View style={styles.toolbar}>
          <View style={styles.search}>
            <Field label="Search by patient name, mobile number or ID" value={search} onChangeText={setSearch} placeholder="Enter a name, mobile number or ID" autoCapitalize="none" containerStyle={styles.searchField} style={styles.searchInput} />
            {search.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear patient search"
                onPress={() => setSearch('')}
                style={styles.clearSearch}
              >
                <X size={17} color={theme.color.inkSoft} />
              </Pressable>
            ) : null}
          </View>
          <AppButton compact variant="outline" onPress={() => router.push('/admin/new-patient')}>Add patient</AppButton>
        </View>
        <Text style={styles.searchHint}>Select a patient to open their record and full visit history.</Text>
        <View style={styles.clinicFilters}>
          <Pressable onPress={() => setClinicFilter('')} style={[styles.filterChip, !clinicFilter && styles.filterChipActive]}>
            <Text style={[styles.filterText, !clinicFilter && styles.filterTextActive]}>All clinics</Text>
          </Pressable>
          {clinics.map((clinic) => (
            <Pressable key={clinic.id} onPress={() => setClinicFilter(clinic.id)} style={[styles.filterChip, clinicFilter === clinic.id && styles.filterChipActive]}>
              <Text style={[styles.filterText, clinicFilter === clinic.id && styles.filterTextActive]}>{clinic.name}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.listCount}>{loading ? 'Loading records…' : `${patients.length} patient records`}</Text>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {loading ? <Text style={styles.status}>Searching secure records…</Text> : null}
        {!loading && patients.length === 0 ? (
          <Card style={styles.empty}>
            <UserRound size={25} color={theme.color.green} />
            <Text style={styles.emptyTitle}>No patient records found</Text>
            <Text style={styles.emptyText}>Try a different patient ID, name or mobile number.</Text>
          </Card>
        ) : null}
        {patients.map((patient, index) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open history for ${patient.full_name}`}
            key={patient.id}
            onPress={() => router.push({ pathname: '/admin/patient/[id]', params: { id: patient.id } })}
          >
            <Card style={[styles.patientRow, compact && styles.patientRowCompact]}>
              <View style={[styles.patientMain, compact && styles.patientMainCompact]}>
                <Text style={styles.serialNumber}>{index + 1}</Text>
                <View style={styles.patientAvatar}><Text style={styles.avatarInitial}>{patient.full_name.slice(0, 1).toUpperCase()}</Text></View>
                <View style={styles.patientDetails}>
                  <Text style={styles.name}>{patient.full_name}</Text>
                  <Text style={styles.code}>{patient.patient_code}</Text>
                  <Text style={styles.date}>
                    {patient.date_of_birth
                      ? `${calculateAge(patient.date_of_birth)} years`
                      : patient.age_years !== null ? `${Number(patient.age_years)} years` : 'Age not recorded'}
                    {' · '}{patient.clinic_name ?? 'Clinic not set'}
                  </Text>
                </View>
                <ArrowRight size={17} color={theme.color.muted} />
              </View>
              <View style={[styles.patientContact, compact && styles.patientContactCompact]}>
                <Text style={styles.phone}>{patient.phone ?? 'No mobile number'}</Text>
                <Text style={[styles.date, compact && styles.contactDateCompact]}>Added {formatDateTimeDisplay(patient.created_at)}</Text>
              </View>
            </Card>
          </Pressable>
        ))}
      </View>
    </StaffArea>
  );
}

function calculateAge(dateOfBirth: string) {
  const birth = new Date(`${dateOfBirth}T00:00:00`);
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  if (today.getMonth() < birth.getMonth()
    || (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate())) {
    age -= 1;
  }
  return age;
}

const styles = StyleSheet.create({
  content: { gap: 11, paddingBottom: 25 },
  toolbar: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginBottom: 7, flexWrap: 'wrap' },
  search: { flex: 1, minWidth: 220, position: 'relative' },
  searchField: { marginBottom: 0 },
  searchInput: { paddingRight: 42 },
  searchHint: { color: theme.color.muted, fontSize: 12, marginTop: -7, marginBottom: 2 },
  clearSearch: { position: 'absolute', right: 12, bottom: 10, width: 30, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: 15, backgroundColor: theme.color.paper },
  clinicFilters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 8 },
  listCount: { color: theme.color.muted, fontSize: 13, fontWeight: '700', marginBottom: 3 },
  filterChip: { borderWidth: 1, borderColor: theme.color.line, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: theme.color.white },
  filterChipActive: { backgroundColor: theme.color.ink, borderColor: theme.color.ink },
  filterText: { color: theme.color.ink, fontSize: 13, fontWeight: '700' },
  filterTextActive: { color: theme.color.white },
  patientRow: { minHeight: 75, flexDirection: 'row', alignItems: 'center', gap: 13, padding: 14 },
  patientRowCompact: { flexDirection: 'column', alignItems: 'stretch', gap: 8 },
  patientMain: { flexDirection: 'row', alignItems: 'center', gap: 13, flex: 1, minWidth: 0 },
  patientMainCompact: { width: '100%' },
  serialNumber: { width: 23, color: theme.color.muted, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  patientAvatar: { width: 41, height: 41, borderRadius: 15, backgroundColor: theme.color.mint, alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { color: theme.color.ink, fontSize: 16, fontWeight: '700' },
  patientDetails: { flex: 1, minWidth: 0, gap: 5 },
  name: { color: theme.color.ink, fontSize: 16, fontWeight: '700', flexShrink: 1 },
  code: { color: theme.color.green, fontSize: 13, fontWeight: '800', letterSpacing: 0.6, textDecorationLine: 'underline' },
  patientContact: { alignItems: 'flex-end', gap: 5, marginRight: 7 },
  patientContactCompact: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 54, marginRight: 0 },
  contactDateCompact: { marginTop: 0, fontSize: 12 },
  phone: { color: theme.color.inkSoft, fontSize: 14, fontWeight: '600' },
  date: { color: theme.color.muted, fontSize: 13, marginTop: 4 },
  status: { color: theme.color.muted, fontSize: 13 },
  empty: { alignItems: 'center', gap: 10, paddingVertical: 42 },
  emptyTitle: { color: theme.color.ink, fontSize: 15, fontWeight: '700' },
  emptyText: { color: theme.color.muted, fontSize: 14 },
});
