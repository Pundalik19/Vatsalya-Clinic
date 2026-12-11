import { router } from 'expo-router';
import { ArrowLeft, UserRoundPlus } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { StaffArea } from '@/components/StaffArea';
import { AppButton, Card, Field, Notice } from '@/components/ui';
import { clinics } from '@/constants/clinics';
import { theme } from '@/constants/theme';
import { apiPost } from '@/lib/api';

type CreatedPatient = { id: string; patient_code: string; existing: boolean };

function getBmiAssessment(height: string, weight: string, age: string) {
  const heightCm = Number(height);
  const weightKg = Number(weight);
  if (!height.trim() || !weight.trim()
    || !Number.isFinite(heightCm) || heightCm <= 0 || heightCm > 300
    || !Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 700) return null;

  const bmi = weightKg / ((heightCm / 100) ** 2);
  if (!Number.isFinite(bmi)) return null;
  const patientAge = age.trim() ? Number(age) : null;
  if (patientAge === null || !Number.isInteger(patientAge) || patientAge < 0 || patientAge > 120) {
    return { bmi, label: 'Age not recorded · category not assessed', color: theme.color.muted };
  }
  if (patientAge < 20) {
    return { bmi, label: 'Under 20 · use age- and sex-specific BMI percentiles', color: theme.color.muted };
  }
  if (bmi < 18.5) return { bmi, label: 'Underweight', color: theme.color.gold };
  if (bmi < 25) return { bmi, label: 'Healthy weight', color: theme.color.green };
  if (bmi < 30) return { bmi, label: 'Overweight', color: theme.color.gold };
  return { bmi, label: 'Obese', color: theme.color.coral };
}

export default function NewPatientScreen() {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [age, setAge] = useState('');
  const [height, setHeight] = useState('');
  const [weight, setWeight] = useState('');
  const [clinicSlug, setClinicSlug] = useState(clinics[0].id);
  const [isRelative, setIsRelative] = useState(false);
  const [relationship, setRelationship] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bmiAssessment = getBmiAssessment(height, weight, age);

  const savePatient = async () => {
    if (name.trim().length < 2 || (phone.trim() && phone.trim().replace(/\D/g, '').length < 8)) {
      setError('Enter the patient’s full name and a valid mobile number if available.');
      return;
    }
    const ageValue = age.trim() ? Number(age) : null;
    if (ageValue !== null && (!Number.isInteger(ageValue) || ageValue < 0 || ageValue > 120)) {
      setError('Enter a whole-number age between 0 and 120, or leave it blank.');
      return;
    }
    if (isRelative && !relationship.trim()) {
      setError('Enter how this patient is related to the primary mobile number.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const patient = await apiPost<CreatedPatient>('patients', {
        full_name: name.trim(),
        phone: phone.trim(),
        email: email.trim() || null,
        age_years: ageValue,
        height_cm: height.trim() || null,
        weight_kg: weight.trim() || null,
        clinic_slug: clinicSlug,
        is_relative: isRelative,
        relationship: isRelative ? relationship.trim() : 'self',
      });
      router.replace({ pathname: '/admin/patient/[id]', params: { id: patient.id } });
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save this patient.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <StaffArea active="Patients" title="Register a patient">
      <View style={styles.content}>
        <Pressable onPress={() => router.back()} style={styles.back}>
          <ArrowLeft size={15} color={theme.color.ink} />
          <Text style={styles.backText}>Back to patients</Text>
        </Pressable>
        <Card style={styles.card}>
          <View style={styles.heading}>
            <View style={styles.icon}><UserRoundPlus size={19} color={theme.color.green} /></View>
            <View style={styles.headingCopy}>
              <Text style={styles.title}>Patient details</Text>
              <Text style={styles.subtitle}>Register now; add a visit or clinical note whenever needed.</Text>
            </View>
          </View>
          {error ? <Notice tone="error">{error}</Notice> : null}
          <Field label="Full name" placeholder="Patient’s full name" value={name} onChangeText={setName} autoCapitalize="words" autoComplete="name" />
          <Field label="Mobile number (optional)" placeholder="+91 98765 43210" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" />
          <Field label="Age in years (optional)" placeholder="e.g. 42" value={age} onChangeText={setAge} keyboardType="number-pad" maxLength={3} />
          <View style={styles.row}>
            <View style={styles.fieldColumn}><Field label="Height (cm)" placeholder="e.g. 168" value={height} onChangeText={setHeight} keyboardType="decimal-pad" /></View>
            <View style={styles.fieldColumn}><Field label="Weight (kg)" placeholder="e.g. 64.5" value={weight} onChangeText={setWeight} keyboardType="decimal-pad" /></View>
          </View>
          {bmiAssessment ? (
            <View style={styles.bmiSummary}>
              <Text style={styles.bmiValue}>BMI · {bmiAssessment.bmi.toFixed(1)}</Text>
              <Text style={[styles.bmiStatus, { color: bmiAssessment.color }]}>{bmiAssessment.label}</Text>
              <Text style={styles.bmiNote}>BMI is a screening measure, not a diagnosis.</Text>
            </View>
          ) : null}
          <Field label="Email (optional)" placeholder="patient@example.com" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
          <Text style={styles.fieldLabel}>Registering clinic</Text>
          <View style={styles.clinics}>
            {clinics.map((clinic) => (
              <Pressable key={clinic.id} onPress={() => setClinicSlug(clinic.id)} style={[styles.chip, clinicSlug === clinic.id && styles.chipActive]}>
                <Text style={[styles.chipText, clinicSlug === clinic.id && styles.chipTextActive]}>{clinic.name}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: isRelative }} onPress={() => { setIsRelative((value) => !value); setRelationship(''); }} style={styles.relative}>
            <View style={[styles.checkbox, isRelative && styles.checkboxActive]}>{isRelative ? <Text style={styles.checkmark}>✓</Text> : null}</View>
            <View style={styles.relativeCopy}>
              <Text style={styles.relativeTitle}>This patient is a relative</Text>
              <Text style={styles.relativeHint}>A separate patient ID and history will be created. Mobile number is optional.</Text>
            </View>
          </Pressable>
          {isRelative ? <Field label="Relationship" placeholder="e.g. spouse, daughter, father" value={relationship} onChangeText={setRelationship} /> : null}
          <AppButton onPress={() => void savePatient()} disabled={busy}>
            {busy ? 'Saving patient…' : 'Save patient and create ID'}
          </AppButton>
        </Card>
      </View>
    </StaffArea>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: 760, alignSelf: 'center', gap: 12, paddingBottom: 32 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  backText: { color: theme.color.ink, fontSize: 14, fontWeight: '700' },
  card: { padding: 20 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  icon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.mint },
  headingCopy: { flex: 1, gap: 4 },
  title: { color: theme.color.ink, fontSize: 20, fontWeight: '700' },
  subtitle: { color: theme.color.muted, fontSize: 15, lineHeight: 22 },
  row: { flexDirection: 'row', gap: 12 },
  fieldColumn: { flex: 1, minWidth: 130 },
  bmiSummary: { gap: 4, padding: 13, marginTop: -7, marginBottom: 15, borderRadius: 12, backgroundColor: theme.color.paper, borderWidth: 1, borderColor: theme.color.line },
  bmiValue: { color: theme.color.ink, fontSize: 15, fontWeight: '800' },
  bmiStatus: { fontSize: 13, fontWeight: '700' },
  bmiNote: { color: theme.color.muted, fontSize: 11, lineHeight: 16 },
  fieldLabel: { color: theme.color.ink, fontSize: 15, fontWeight: '700', marginBottom: 9 },
  clinics: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  chip: { borderWidth: 1, borderColor: theme.color.line, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 9 },
  chipActive: { backgroundColor: theme.color.ink, borderColor: theme.color.ink },
  chipText: { color: theme.color.ink, fontSize: 13, fontWeight: '600' },
  chipTextActive: { color: theme.color.white },
  relative: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 12, marginBottom: 10 },
  checkbox: { width: 21, height: 21, borderRadius: 6, borderWidth: 1, borderColor: theme.color.line, alignItems: 'center', justifyContent: 'center' },
  checkboxActive: { backgroundColor: theme.color.ink, borderColor: theme.color.ink },
  checkmark: { color: theme.color.white, fontSize: 14, fontWeight: '800' },
  relativeCopy: { flex: 1, gap: 3 },
  relativeTitle: { color: theme.color.ink, fontSize: 15, fontWeight: '700' },
  relativeHint: { color: theme.color.muted, fontSize: 13, lineHeight: 19 },
});
