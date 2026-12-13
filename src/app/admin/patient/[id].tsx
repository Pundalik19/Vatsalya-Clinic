import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import QRCode from 'react-native-qrcode-svg';
import { ArrowLeft, CalendarDays, FileDown, FileText, MapPin, Paperclip } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { StaffArea } from '@/components/StaffArea';
import { AppButton, Card, Notice } from '@/components/ui';
import { clinicBrand } from '@/constants/clinic-brand';
import { theme } from '@/constants/theme';
import { formatDateDisplay, formatDateTimeDisplay } from '@/lib/dates';
import { apiGet } from '@/lib/api';
import { printHtmlDocument } from '@/lib/print-document';

type Patient = {
  id: string;
  patient_code: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  date_of_birth: string | null;
  age_years: number | null;
  relationship: string;
  height_cm: number | null;
  weight_kg: number | null;
  clinic_name: string | null;
  created_at: string;
};

type Attachment = {
  id: string;
  object_path: string;
  file_name: string;
  mime_type: string;
  url?: string;
};

type PatientRecord = {
  id: string;
  visited_at: string;
  case_category: 'consultation' | 'procedures' | 'surgeries' | null;
  case_type: string | null;
  chief_complaint: string;
  history: string;
  diagnosis: string;
  treatment_plan: string;
  clinical_notes: string;
  height_cm: number | null;
  weight_kg: number | null;
  gross_amount: number | null;
  discount_amount: number | null;
  amount_paid: number | null;
  balance_amount: number | null;
  payment_status: 'pending' | 'paid' | null;
  payment_mode: 'cash' | 'online' | null;
  paid_at: string | null;
  doctor_percentage: number | null;
  doctor_share: number | null;
  clinics: { name: string; slug: string } | null;
  attachments: Attachment[];
};

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] ?? character);
}

function recordedAge(patient: Pick<Patient, 'date_of_birth' | 'age_years'>) {
  if (patient.date_of_birth) return calculateAge(patient.date_of_birth);
  return patient.age_years === null ? null : Number(patient.age_years);
}

function patientHistoryHtml(patient: Patient, records: PatientRecord[]) {
  const age = recordedAge(patient);
  const credentials = [
    clinicBrand.doctorRole,
    ...clinicBrand.credentials,
    clinicBrand.registration,
  ].filter(Boolean).join(' · ');
  const recordSections = records.map((record) => {
    const attachments = record.attachments.length
      ? `<section><h3>Attached reports</h3><p>${record.attachments.map((file) => escapeHtml(file.file_name)).join(' · ')}</p></section>`
      : '';
    const billing = record.gross_amount !== null
      ? `<section class="billing"><h3>Visit billing · ${record.payment_status === 'paid' ? 'PAID' : record.payment_status === 'pending' ? 'PENDING' : 'NOT RECORDED'}</h3><p>Total ${Number(record.gross_amount).toLocaleString('en-IN')} · Discount ${Number(record.discount_amount ?? 0).toLocaleString('en-IN')} · Net payable ${(Number(record.gross_amount) - Number(record.discount_amount ?? 0)).toLocaleString('en-IN')} · Paid ${Number(record.amount_paid ?? 0).toLocaleString('en-IN')} · Balance ${Number(record.balance_amount ?? 0).toLocaleString('en-IN')}</p>${record.paid_at ? `<p>Payment recorded · ${escapeHtml(formatDateTimeDisplay(record.paid_at))}${record.payment_mode ? ` · ${escapeHtml(record.payment_mode)}` : ''}</p>` : ''}</section>`
      : '';
    return `<article class="visit"><header class="visit-header"><div><h2 class="visit-date">${escapeHtml(formatDateTimeDisplay(record.visited_at))}</h2></div><span class="clinic">${escapeHtml(record.clinics?.name ?? 'Clinic')}</span></header>
      <section><h3>Chief complaint</h3><p>${escapeHtml(record.chief_complaint)}</p></section>
      ${record.case_type ? `<section><h3>Case category</h3><p>${escapeHtml((record.case_category ?? '').replace(/^\w/, (letter) => letter.toUpperCase()))} · ${escapeHtml(record.case_type)}</p></section>` : ''}
      ${record.height_cm || record.weight_kg ? `<section><h3>Vitals</h3><p>${record.height_cm ? `${Number(record.height_cm)} cm` : 'Height not recorded'} · ${record.weight_kg ? `${Number(record.weight_kg)} kg` : 'Weight not recorded'}</p></section>` : ''}
      ${record.history ? `<section><h3>Patient history</h3><p>${escapeHtml(record.history)}</p></section>` : ''}
      ${record.diagnosis ? `<section><h3>Assessment / diagnosis</h3><p>${escapeHtml(record.diagnosis)}</p></section>` : ''}
      ${record.treatment_plan ? `<section><h3>Plan / treatment</h3><p>${escapeHtml(record.treatment_plan)}</p></section>` : ''}
      ${attachments}${billing}</article>`;
  }).join('');

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Patient history · ${escapeHtml(patient.patient_code)}</title><style>
    @page{size:A4;margin:12mm}*{box-sizing:border-box}body{margin:0 auto;padding:0;max-width:186mm;background:${theme.color.mint};font:13px/1.6 Arial,Helvetica,sans-serif;color:${theme.color.ink};-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .sheet{width:100%;background:#fff;overflow:hidden}.masthead{display:flex;justify-content:space-between;align-items:center;gap:20px;padding:24px 27px;background:${theme.color.navy};color:#fff;border-bottom:5px solid ${theme.color.gold}}
    .brand{font-size:22px;font-weight:800;letter-spacing:1.6px}.confidential{color:${theme.color.mintDark};font-size:10px;letter-spacing:.7px}.doctor{text-align:right;font-family:Georgia,serif;font-size:17px}.doctor small{display:block;margin-top:3px;color:${theme.color.mintDark};font:9px/1.5 Arial,sans-serif;letter-spacing:.7px;text-transform:uppercase}
    .content{padding:25px 27px}.title-row{display:flex;justify-content:space-between;align-items:flex-end;gap:15px;margin-bottom:16px}.eyebrow{color:${theme.color.green};font-size:9px;font-weight:800;letter-spacing:1.4px;text-transform:uppercase}
    h1{font:29px/1.2 Georgia,serif;margin:3px 0 0;color:${theme.color.ink}}h2{font:19px Georgia,serif;margin:0}h3{font-size:9px;letter-spacing:1px;text-transform:uppercase;color:${theme.color.green};margin:0 0 4px}
    .generated{color:${theme.color.muted};font-size:10px;text-align:right}p{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
    .patient{margin:0 0 23px;padding:17px 18px;border:1px solid ${theme.color.line};border-left:4px solid ${theme.color.green};border-radius:11px;background:${theme.color.paper}}
    .patient-name{font:20px Georgia,serif;color:${theme.color.ink}}.patient-id{display:inline-block;margin:5px 0 10px;padding:3px 8px;border-radius:20px;background:${theme.color.mint};color:${theme.color.green};font-size:9px;font-weight:800;letter-spacing:.6px}
    .patient-grid{display:grid;grid-template-columns:1fr 1fr;gap:7px 18px;color:${theme.color.inkSoft};font-size:10px}.patient-grid strong{color:${theme.color.ink}}
    .section-heading{display:flex;justify-content:space-between;align-items:center;margin:0 0 10px;padding-bottom:8px;border-bottom:1px solid ${theme.color.line}}
    .count{padding:4px 9px;border-radius:20px;background:${theme.color.mint};color:${theme.color.green};font-size:9px;font-weight:800}
    .visit{margin:0 0 12px;padding:15px 16px;border:1px solid ${theme.color.line};border-radius:11px;background:#fff;break-inside:avoid;box-shadow:0 2px 8px rgba(18,49,47,.04)}
    .visit-header{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;padding-bottom:9px;border-bottom:1px solid ${theme.color.line}}
    .visit-date{font:15px Georgia,serif;color:${theme.color.ink}}.clinic{padding:4px 8px;border-radius:20px;background:${theme.color.mint};color:${theme.color.green};font-size:9px;font-weight:700}
    .visit section{margin-top:10px}.visit p{font-size:11px;color:${theme.color.inkSoft}}
    .billing{padding:10px 12px;border-radius:9px;background:${theme.color.paper};border-left:3px solid ${theme.color.gold}}
    .empty{padding:18px;border-radius:10px;background:${theme.color.paper};color:${theme.color.muted};text-align:center}
    footer{margin:20px 27px 0;padding:13px 0 18px;border-top:1px solid ${theme.color.line};color:${theme.color.muted};font-size:9px}
    @media print{body{max-width:none;background:#fff}.sheet{break-inside:auto}.content{padding:21px 24px}.visit{box-shadow:none}}
    @media(max-width:540px){.patient-grid{grid-template-columns:1fr}.masthead,.content{padding-left:17px;padding-right:17px}}
  </style></head><body><main class="sheet"><header class="masthead"><div><div class="brand">${escapeHtml(clinicBrand.tenantName)}</div><div class="confidential">PATIENT RECORD · CONFIDENTIAL</div></div><div class="doctor">${escapeHtml(clinicBrand.doctorName)}<small>${escapeHtml(credentials)}<br>${escapeHtml(clinicBrand.phone)}</small></div></header>
    <div class="content"><div class="title-row"><div><div class="eyebrow">Care across every visit</div><h1>Patient history</h1></div><div class="generated">Prepared on<br><strong>${escapeHtml(formatDateTimeDisplay(new Date()))}</strong></div></div>
    <section class="patient"><div class="patient-name">${escapeHtml(patient.full_name)}</div><div class="patient-id">PATIENT ID · ${escapeHtml(patient.patient_code)}</div>
    <div class="patient-grid"><div><strong>Mobile</strong> · ${escapeHtml(patient.phone ?? 'No mobile number')}${patient.email ? ` · ${escapeHtml(patient.email)}` : ''}</div>
    <div><strong>Age</strong> · ${age === null ? 'Not recorded' : `${age} years`}${patient.date_of_birth ? ` · DOB ${escapeHtml(formatDateDisplay(patient.date_of_birth))}` : ''}${patient.relationship && patient.relationship !== 'self' ? ` · ${escapeHtml(patient.relationship)}` : ''}</div>
    <div><strong>Vitals</strong> · ${patient.height_cm ? `${Number(patient.height_cm)} cm` : 'Height not recorded'} · ${patient.weight_kg ? `${Number(patient.weight_kg)} kg` : 'Weight not recorded'}</div>
    <div><strong>Registered</strong> · ${escapeHtml(patient.clinic_name ?? 'Clinic not recorded')} · ${escapeHtml(formatDateTimeDisplay(patient.created_at))}</div></div></section>
    <div class="section-heading"><h2>Visit history</h2><span class="count">${records.length} ${records.length === 1 ? 'VISIT' : 'VISITS'}</span></div>
    ${recordSections || '<p class="empty">No visits have been recorded.</p>'}</div>
    <footer>This confidential document includes patient history and treatment plans. Private staff notes and internal revenue shares are excluded. Please store securely.</footer></main></body></html>`;
}

export default function PatientHistoryScreen() {
  const { width } = useWindowDimensions();
  const compact = width < 760;
  const { id } = useLocalSearchParams<{ id: string }>();
  const [patient, setPatient] = useState<Patient | null>(null);
  const [records, setRecords] = useState<PatientRecord[]>([]);
  const [clinicFilter, setClinicFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pdfMessage, setPdfMessage] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const requestSequence = useRef(0);

  const loadHistory = useCallback(async () => {
    if (!id) {
      setLoading(false);
      return;
    }
    const requestId = ++requestSequence.current;
    setLoading(true);
    setError(null);
    try {
      const history = await apiGet<{ patient: Patient; records: PatientRecord[] }>('mt-patient-history', { id, clinic: clinicFilter || undefined });
      if (requestId !== requestSequence.current) return;
      setPatient(history.patient);
      setRecords(history.records);
    } catch (loadError) {
      if (requestId !== requestSequence.current) return;
      setError(loadError instanceof Error ? loadError.message : 'Could not load patient history.');
    } finally {
      if (requestId === requestSequence.current) setLoading(false);
    }
  }, [clinicFilter, id]);

  useFocusEffect(useCallback(() => {
    void loadHistory();
    return () => {
      requestSequence.current += 1;
    };
  }, [loadHistory]));

  const downloadPatientPdf = async () => {
    if (!patient) return;
    setPdfBusy(true);
    setError(null);
    setPdfMessage(null);
    try {
      await printHtmlDocument(patientHistoryHtml(patient, records), `Patient history ${patient.patient_code}`);
      setPdfMessage('Patient PDF is ready. Choose “Save as PDF” in the print window, or select a share destination.');
    } catch (pdfError) {
      setError(pdfError instanceof Error ? pdfError.message : 'Could not create the patient PDF.');
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <StaffArea active="Patients" title="Patient history">
      <View style={styles.content}>
        <Pressable onPress={() => router.back()} style={styles.back}>
          <ArrowLeft size={15} color={theme.color.ink} /><Text style={styles.backText}>Back to patient list</Text>
        </Pressable>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {loading ? <Text style={styles.loading}>Loading private patient history…</Text> : null}
        {patient ? (
          <>
            <Card style={[styles.patientCard, compact && styles.patientCardCompact]}>
              <View style={styles.patientDetails}>
                <Text style={[styles.patientEyebrow, compact && styles.patientEyebrowCompact]}>PATIENT ID · {patient.patient_code}</Text>
                <Text style={styles.patientName}>{patient.full_name}</Text>
                <Text style={styles.patientMeta}>{patient.phone ?? 'No mobile number'}{patient.email ? ` · ${patient.email}` : ''}</Text>
                <Text style={styles.patientMeta}>
                  {recordedAge(patient) !== null
                    ? `${recordedAge(patient)} years${patient.date_of_birth ? ` · DOB ${formatDateDisplay(patient.date_of_birth)}` : ''}`
                    : 'Age / date of birth not recorded'}
                  {patient.relationship && patient.relationship !== 'self' ? ` · ${patient.relationship}` : ''}
                </Text>
                <Text style={styles.patientMeta}>
                  Registered {formatDateTimeDisplay(patient.created_at)}
                </Text>
                <Text style={styles.patientMeta}>
                  {patient.height_cm ? `${Number(patient.height_cm)} cm` : 'Height not recorded'}
                  {' · '}
                  {patient.weight_kg ? `${Number(patient.weight_kg)} kg` : 'Weight not recorded'}
                  {patient.clinic_name ? ` · Registered at ${patient.clinic_name}` : ''}
                </Text>
              </View>
              <View style={styles.qrCard}>
                <QRCode value={`${clinicBrand.id}:patient:${patient.patient_code}`} size={86} color={theme.color.ink} backgroundColor={theme.color.white} />
                <Text style={styles.qrCaption}>SCAN PATIENT ID</Text>
              </View>
              <AppButton compact onPress={() => router.push({ pathname: '/admin/new-record', params: { patient_id: patient.id } })}>Add visit</AppButton>
              <AppButton
                compact
                variant="outline"
                icon={<FileText size={14} color={theme.color.ink} />}
                onPress={() => router.push({ pathname: '/admin/prescriptions', params: { patient_id: patient.id } } as never)}
              >
                Prescriptions
              </AppButton>
              <AppButton compact variant="outline" disabled={pdfBusy || loading} onPress={() => void downloadPatientPdf()} icon={<FileDown size={15} color={theme.color.ink} />}>
                {pdfBusy ? 'Preparing PDF…' : 'Download patient PDF'}
              </AppButton>
            </Card>
            {pdfMessage ? <Notice tone="success">{pdfMessage}</Notice> : null}
            <View style={styles.historyHeading}>
              <View><Text style={styles.historyTitle}>Visit history</Text><Text style={styles.historySubtitle}>A single view across every clinic · sorted newest first</Text></View>
              <Text style={styles.visitCount}>{records.length} {records.length === 1 ? 'visit' : 'visits'}</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.clinicFilters}>
              <Pressable onPress={() => setClinicFilter('')} style={[styles.filterChip, !clinicFilter && styles.filterChipActive]}>
                <Text style={[styles.filterText, !clinicFilter && styles.filterTextActive]}>All clinics</Text>
              </Pressable>
              {clinicBrand.locations.map((clinic) => (
                <Pressable key={clinic.id} onPress={() => setClinicFilter(clinic.id)} style={[styles.filterChip, clinicFilter === clinic.id && styles.filterChipActive]}>
                  <Text style={[styles.filterText, clinicFilter === clinic.id && styles.filterTextActive]}>{clinic.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
            {records.length === 0 && !loading ? (
              <Notice>This patient does not have any visit notes yet.</Notice>
            ) : null}
            {records.map((record) => (
              <Card key={record.id} style={styles.recordCard}>
                <View style={styles.recordTop}>
                  <View style={styles.recordDate}>
                    <CalendarDays size={14} color={theme.color.green} />
                    <Text style={styles.recordDateText}>{formatDateTimeDisplay(record.visited_at)}</Text>
                  </View>
                  <View style={styles.clinicTag}><MapPin size={11} color={theme.color.green} /><Text style={styles.clinicText}>{record.clinics?.name ?? 'Clinic'}</Text></View>
                </View>
                {record.case_type ? <Text style={styles.caseType}>{record.case_category} · {record.case_type}</Text> : null}
                <View style={styles.recordSection}>
                  <Text style={styles.recordLabel}>CHIEF COMPLAINT</Text>
                  <Text style={styles.recordText}>{record.chief_complaint}</Text>
                </View>
                {record.height_cm || record.weight_kg ? (
                  <Text style={styles.recordText}>
                    Vitals · {record.height_cm ? `${Number(record.height_cm)} cm` : 'Height —'}
                    {' · '}
                    {record.weight_kg ? `${Number(record.weight_kg)} kg` : 'Weight —'}
                  </Text>
                ) : null}
                {record.history ? <RecordSection label="HISTORY" text={record.history} /> : null}
                {record.diagnosis ? <RecordSection label="ASSESSMENT / DIAGNOSIS" text={record.diagnosis} /> : null}
                {record.treatment_plan ? <RecordSection label="PLAN / TREATMENT" text={record.treatment_plan} /> : null}
                {record.clinical_notes ? <RecordSection label="CLINICAL NOTES" text={record.clinical_notes} /> : null}
                {record.gross_amount !== null ? (
                  <View style={styles.financialSummary}>
                    <Text style={styles.recordLabel}>VISIT BILL</Text>
                    <Text style={styles.recordText}>
                      Total ₹{Number(record.gross_amount).toLocaleString('en-IN')}
                      {' · '}Discount ₹{Number(record.discount_amount ?? 0).toLocaleString('en-IN')}
                      {' · '}Paid ₹{Number(record.amount_paid ?? 0).toLocaleString('en-IN')}
                      {' · '}Balance ₹{Number(record.balance_amount ?? 0).toLocaleString('en-IN')}
                    </Text>
                    <Text style={[styles.paymentStatus, record.payment_status === 'paid' ? styles.paidStatus : styles.pendingStatus]}>
                      Payment status · {record.payment_status === 'paid' ? 'PAID' : record.payment_status === 'pending' ? 'PENDING' : 'NOT RECORDED'}
                    </Text>
                    {record.paid_at ? (
                      <Text style={styles.recordText}>
                        Payment recorded · {formatDateTimeDisplay(record.paid_at)}
                        {record.payment_mode ? ` · ${record.payment_mode}` : ''}
                      </Text>
                    ) : null}
                    {record.doctor_percentage !== null ? (
                      <Text style={styles.recordText}>
                        Doctor share {Number(record.doctor_percentage)}% · ₹{Number(record.doctor_share ?? 0).toLocaleString('en-IN')}
                      </Text>
                    ) : null}
                    <AppButton
                      compact
                      variant="outline"
                      style={styles.billButton}
                      icon={<FileText size={14} color={theme.color.ink} />}
                      onPress={() => router.push({ pathname: '/admin/bill/[recordId]', params: { recordId: record.id } })}
                    >
                      Open bill
                    </AppButton>
                  </View>
                ) : null}
                {record.attachments.length > 0 ? (
                  <View style={styles.attachments}>
                    <Text style={styles.recordLabel}>ATTACHED REPORTS</Text>
                    {record.attachments.map((file) => (
                      <Pressable key={file.id} onPress={() => file.url && void Linking.openURL(file.url)} style={styles.attachment}>
                        {file.mime_type.startsWith('image/') && file.url ? (
                          <Image source={{ uri: file.url }} style={styles.attachmentImage} resizeMode="cover" />
                        ) : (
                          <View style={styles.fileIcon}>{file.mime_type === 'application/pdf' ? <FileText size={17} color={theme.color.green} /> : <Paperclip size={17} color={theme.color.green} />}</View>
                        )}
                        <Text style={styles.attachmentName}>{file.file_name}</Text>
                      </Pressable>
                    ))}
                    <Text style={styles.privateAttachment}>Private link expires after five minutes.</Text>
                  </View>
                ) : null}
              </Card>
            ))}
          </>
        ) : null}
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

function RecordSection({ label, text }: { label: string; text: string }) {
  return (
    <View style={styles.recordSection}>
      <Text style={styles.recordLabel}>{label}</Text>
      <Text style={styles.recordText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingBottom: 30 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 6 },
  backText: { color: theme.color.ink, fontSize: 14, fontWeight: '700' },
  loading: { color: theme.color.muted, fontSize: 15, paddingVertical: 12 },
  patientCard: { flexDirection: 'row', alignItems: 'center', gap: 17, padding: 20 },
  patientCardCompact: { flexDirection: 'column', alignItems: 'stretch', width: '100%', gap: 14 },
  patientDetails: { flex: 1, gap: 6 },
  patientDetailsCompact: { width: '100%' },
  patientEyebrow: { color: theme.color.green, fontSize: 13, fontWeight: '800', letterSpacing: 0.8 },
  patientEyebrowCompact: { letterSpacing: 0.4, flexShrink: 1 },
  patientName: { color: theme.color.ink, fontSize: 22, fontWeight: '700' },
  patientMeta: { color: theme.color.muted, fontSize: 14 },
  clinicFilters: { gap: 8, paddingVertical: 2 },
  filterChip: { borderWidth: 1, borderColor: theme.color.line, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: theme.color.white },
  filterChipActive: { backgroundColor: theme.color.ink, borderColor: theme.color.ink },
  filterText: { color: theme.color.ink, fontSize: 13, fontWeight: '700' },
  filterTextActive: { color: theme.color.white },
  qrCard: { alignItems: 'center', gap: 6, padding: 10, borderWidth: 1, borderColor: theme.color.line, borderRadius: 13 },
  qrCaption: { color: theme.color.muted, fontSize: 7, letterSpacing: 0.7, fontWeight: '800' },
  historyHeading: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  historyTitle: { color: theme.color.ink, fontSize: 18, fontWeight: '700' },
  historySubtitle: { color: theme.color.muted, fontSize: 13, marginTop: 4 },
  visitCount: { color: theme.color.green, fontSize: 13, fontWeight: '800' },
  recordCard: { gap: 15, padding: 20 },
  recordTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', paddingBottom: 12, borderBottomWidth: 1, borderColor: theme.color.line },
  recordDate: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  recordDateText: { color: theme.color.ink, fontSize: 14, fontWeight: '700' },
  caseType: { color: theme.color.green, fontSize: 13, fontWeight: '800' },
  clinicTag: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 12, backgroundColor: theme.color.mint },
  clinicText: { color: theme.color.green, fontSize: 13, fontWeight: '700' },
  recordSection: { gap: 5 },
  financialSummary: { gap: 8, padding: 12, borderRadius: 12, backgroundColor: theme.color.mint },
  paymentStatus: { fontSize: 12, fontWeight: '800', letterSpacing: 0.4 },
  paidStatus: { color: theme.color.green },
  pendingStatus: { color: theme.color.coral },
  billButton: { alignSelf: 'flex-start', marginTop: 3 },
  recordLabel: { color: theme.color.green, fontSize: 13, fontWeight: '800', letterSpacing: 0.9 },
  recordText: { color: theme.color.inkSoft, fontSize: 14, lineHeight: 21 },
  attachments: { borderTopWidth: 1, borderColor: theme.color.line, paddingTop: 13, gap: 9 },
  attachment: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  attachmentImage: { width: 68, height: 53, borderRadius: 9, backgroundColor: theme.color.mint },
  fileIcon: { width: 37, height: 37, borderRadius: 11, backgroundColor: theme.color.mint, alignItems: 'center', justifyContent: 'center' },
  attachmentName: { color: theme.color.ink, fontSize: 14, fontWeight: '600' },
  privateAttachment: { color: theme.color.muted, fontSize: 13 },
});
