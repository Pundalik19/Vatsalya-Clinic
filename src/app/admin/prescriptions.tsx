import { FileDown } from 'lucide-react-native';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { StaffArea } from '@/components/StaffArea';
import { AppButton, Card, Field, Notice } from '@/components/ui';
import { theme } from '@/constants/theme';
import { clinicBrand } from '@/constants/clinic-brand';
import { formatDateDisplay, formatDateTimeDisplay } from '@/lib/dates';
import { apiDelete, apiGet, apiPost, apiPut } from '@/lib/api';
import { formatPatientDisplayId, type ClinicDashboard } from '@/lib/tenant-access';
import { printHtmlDocument } from '@/lib/print-document';

type Patient = {
  id: string;
  patient_code: string;
  full_name: string;
  phone: string | null;
  date_of_birth: string | null;
};
type Clinic = { id: string; name: string };
type Medicine = {
  id: string;
  name: string;
  strength: string;
  dosage_form: string;
  doses: { id: string; label: string }[];
};
type PrescriptionItem = {
  medicine_name: string;
  strength: string;
  dosage_form: string;
  dose_label: string;
  frequency: string;
  duration: string;
  instructions: string;
};
type Prescription = {
  id: string;
  patient_id: string;
  patient_name: string;
  patient_code: string;
  date_of_birth: string | null;
  clinic_id: string;
  clinic_name: string;
  visit_id: string | null;
  prescribed_at: string;
  prescriber_name: string | null;
  diagnosis: string;
  notes: string;
  items: PrescriptionItem[];
};
type DraftItem = {
  medicine_id: string;
  dose_id: string;
  frequency: string;
  duration: string;
  instructions: string;
};
type PrescriptionTemplate = {
  id: string;
  name: string;
  diagnosis: string;
  notes: string;
  items: (DraftItem & {
    medicine_name: string;
    strength: string;
    dosage_form: string;
    dose_label: string;
  })[];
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

function confirmAction(title: string, message: string, onConfirm: () => void) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    if (window.confirm(`${title}\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Continue', style: 'destructive', onPress: onConfirm },
  ]);
}

function prescriptionHtml(prescription: Prescription) {
  const items = prescription.items.map((item, index) => `
    <tr>
      <td>${index + 1}</td>
      <td><strong>${escapeHtml(item.medicine_name)}</strong>${item.strength ? `<div>${escapeHtml(item.strength)}</div>` : ''}${item.dosage_form ? `<div>${escapeHtml(item.dosage_form)}</div>` : ''}</td>
      <td>${escapeHtml(item.dose_label)}</td>
      <td>${escapeHtml(item.frequency)}</td>
      <td>${escapeHtml(item.duration)}</td>
      <td>${escapeHtml(item.instructions || '—')}</td>
    </tr>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Prescription RX-${escapeHtml(prescription.id)}</title><style>
    @page{size:A4;margin:14mm}*{box-sizing:border-box}body{margin:0 auto;max-width:185mm;color:${theme.color.ink};font:12px/1.5 Arial,Helvetica,sans-serif}
    .masthead{padding:18px 20px;background:${theme.color.navy};color:white;border-bottom:4px solid ${theme.color.gold};display:flex;justify-content:space-between;gap:15px}
    .brand{font-size:18px;font-weight:800}.sub{color:${theme.color.mintDark};font-size:9px;letter-spacing:.8px;margin-top:3px}.clinic{text-align:right;font-size:10px}
    main{padding:22px 4px}.title{font:26px Georgia,serif;margin:0 0 3px}.meta{color:${theme.color.muted};font-size:10px}
    .patient{margin:18px 0;padding:13px 15px;border:1px solid ${theme.color.line};border-left:4px solid ${theme.color.green};background:${theme.color.paper};border-radius:8px}
    .patient strong{font:18px Georgia,serif}.patient-meta{margin-top:5px;color:${theme.color.inkSoft};font-size:10px}
    h2{margin:17px 0 8px;font-size:11px;letter-spacing:.8px;text-transform:uppercase;color:${theme.color.green}}
    .diagnosis,.notes{margin:10px 0;padding:10px 12px;background:${theme.color.paper};border-radius:7px;white-space:pre-wrap}
    table{width:100%;border-collapse:collapse;font-size:10px}th,td{padding:8px 7px;border:1px solid ${theme.color.line};text-align:left;vertical-align:top}th{background:${theme.color.mint};color:${theme.color.inkSoft};font-size:9px}
    .footer{margin-top:42px;display:flex;justify-content:space-between;align-items:flex-end;gap:20px}.signature{min-width:180px;padding-top:8px;border-top:1px solid ${theme.color.ink};text-align:center;font-size:10px}
    @media print{body{max-width:none}.masthead{break-inside:avoid}tr{break-inside:avoid}}
  </style></head><body>
    <header class="masthead"><div><div class="brand">${escapeHtml(clinicBrand.tenantName)}</div><div class="sub">CONFIDENTIAL CLINICAL PRESCRIPTION</div></div><div class="clinic">${escapeHtml(prescription.clinic_name)}<br>${escapeHtml(clinicBrand.id === 'dr-tanvi' ? 'Goa' : 'Mapusa, Goa')}</div></header>
    <main><h1 class="title">Prescription</h1><div class="meta">RX-${escapeHtml(prescription.id)} · ${escapeHtml(formatDateTimeDisplay(prescription.prescribed_at))}</div>
    <section class="patient"><strong>${escapeHtml(prescription.patient_name)}</strong><div class="patient-meta">Patient ID ${escapeHtml(prescription.patient_code || formatPatientDisplayId(prescription.patient_id))}${prescription.date_of_birth ? ` · DOB ${escapeHtml(formatDateDisplay(prescription.date_of_birth))}` : ''}${prescription.visit_id ? ` · Visit ${escapeHtml(prescription.visit_id)}` : ''}</div></section>
    ${prescription.diagnosis ? `<h2>Assessment / diagnosis</h2><div class="diagnosis">${escapeHtml(prescription.diagnosis)}</div>` : ''}
    <h2>Prescribed medicines</h2><table><thead><tr><th>#</th><th>Medicine</th><th>Dose</th><th>Frequency</th><th>Duration</th><th>Instructions</th></tr></thead><tbody>${items}</tbody></table>
    ${prescription.notes ? `<h2>Additional instructions</h2><div class="notes">${escapeHtml(prescription.notes)}</div>` : ''}
    <div class="footer"><div class="meta">Prepared by ${escapeHtml(prescription.prescriber_name || 'Clinic doctor')}</div><div class="signature">${escapeHtml(prescription.prescriber_name || 'Authorised clinician')}</div></div>
    </main></body></html>`;
}

export default function ClinicPrescriptionsScreen() {
  const { width } = useWindowDimensions();
  const wide = width >= 760;
  const { patient_id: patientIdParam } = useLocalSearchParams<{ patient_id?: string | string[] }>();
  const requestedPatientId = Array.isArray(patientIdParam) ? patientIdParam[0] : patientIdParam;
  const [patients, setPatients] = useState<Patient[]>([]);
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [catalog, setCatalog] = useState<Medicine[]>([]);
  const [templates, setTemplates] = useState<PrescriptionTemplate[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [permissions, setPermissions] = useState<ClinicDashboard['permissions'] | null>(null);
  const [patientSearch, setPatientSearch] = useState('');
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [clinicId, setClinicId] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [notes, setNotes] = useState('');
  const [draftItems, setDraftItems] = useState<DraftItem[]>([]);
  const [selectedMedicineId, setSelectedMedicineId] = useState('');
  const [selectedDoseId, setSelectedDoseId] = useState('');
  const [frequency, setFrequency] = useState('');
  const [duration, setDuration] = useState('');
  const [instructions, setInstructions] = useState('');
  const [medicineDropdownOpen, setMedicineDropdownOpen] = useState(false);
  const [doseDropdownOpen, setDoseDropdownOpen] = useState(false);
  const [doseMedicineId, setDoseMedicineId] = useState('');
  const [newMedicineName, setNewMedicineName] = useState('');
  const [newMedicineStrength, setNewMedicineStrength] = useState('');
  const [newDosageForm, setNewDosageForm] = useState('');
  const [newDoseLabel, setNewDoseLabel] = useState('');
  const [masterOpen, setMasterOpen] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [printingId, setPrintingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const access = await apiGet<ClinicDashboard>('mt-dashboard');
      setPermissions(access.permissions ?? null);
      if (!access.permissions?.prescriptions.view) {
        setPatients([]);
        setClinics([]);
        setCatalog([]);
        setTemplates([]);
        setPrescriptions([]);
        setError('Your account does not have permission to view prescriptions. Ask a clinic administrator to grant access.');
        return;
      }
      if (!access.permissions.patients.view || !access.sharedPermissions?.['clinics.view']) {
        setError('Prescription access requires patient and clinic view permissions. Ask an administrator to grant the required access.');
        return;
      }
      const [patientResponse, clinicResponse, catalogResponse, templateResponse, prescriptionResponse, requestedPatient] = await Promise.all([
        apiGet<{ patients: Patient[] }>('mt-module', { module: 'patients' }),
        apiGet<{ clinics: Clinic[] }>('mt-clinics'),
        apiGet<{ medicines: Medicine[] }>('mt-prescription-catalog'),
        apiGet<{ templates: PrescriptionTemplate[] }>('mt-prescription-templates'),
        apiGet<{ prescriptions: Prescription[] }>('mt-prescriptions'),
        requestedPatientId
          ? apiGet<{ item: Patient }>('mt-module', { module: 'patients', id: requestedPatientId })
          : Promise.resolve(null),
      ]);
      setPatients(patientResponse.patients);
      setClinics(clinicResponse.clinics);
      setCatalog(catalogResponse.medicines);
      setTemplates(templateResponse.templates);
      setPrescriptions(prescriptionResponse.prescriptions);
      setClinicId((current) => clinicResponse.clinics.some((clinic) => clinic.id === current)
        ? current : clinicResponse.clinics[0]?.id ?? '');
      if (requestedPatient?.item) {
        const patient = { ...requestedPatient.item, id: String(requestedPatient.item.id) };
        setSelectedPatient(patient);
        setPatientSearch('');
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load clinic prescription data.');
    } finally {
      setLoading(false);
    }
  }, [requestedPatientId]);

  useEffect(() => {
    const timer = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  const canCreate = Boolean(permissions?.prescriptions.create);
  const selectedMedicine = catalog.find((medicine) => medicine.id === selectedMedicineId);
  const selectedDose = selectedMedicine?.doses.find((dose) => dose.id === selectedDoseId);
  const doseMedicine = catalog.find((medicine) => medicine.id === doseMedicineId);
  const patientMatches = useMemo(() => {
    if (selectedPatient) return [];
    const query = patientSearch.trim().toLocaleLowerCase();
    const digits = query.replace(/\D/g, '');
    return patients.filter((patient) => !query
      || patient.full_name.toLocaleLowerCase().includes(query)
      || patient.patient_code.toLocaleLowerCase().includes(query)
      || String(patient.phone ?? '').toLocaleLowerCase().includes(query)
      || (digits.length >= 4 && String(patient.id).includes(digits)))
      .slice(0, 6);
  }, [patientSearch, patients, selectedPatient]);
  const visiblePrescriptions = selectedPatient
    ? prescriptions.filter((prescription) => prescription.patient_id === selectedPatient.id)
    : prescriptions;

  const applyTemplate = (template: PrescriptionTemplate) => {
    const apply = () => {
      setDiagnosis(template.diagnosis);
      setNotes(template.notes);
      setDraftItems(template.items.map((item) => ({
        medicine_id: item.medicine_id,
        dose_id: item.dose_id,
        frequency: item.frequency,
        duration: item.duration,
        instructions: item.instructions,
      })));
      setSelectedMedicineId('');
      setSelectedDoseId('');
      setFrequency('');
      setDuration('');
      setInstructions('');
      setNotice(`Loaded "${template.name}". Review and confirm every detail for this patient before saving.`);
      setError(null);
    };
    if (draftItems.length > 0) {
      confirmAction(
        'Replace the current prescription draft?',
        `Loading "${template.name}" will replace the medicines and notes currently in the composer.`,
        apply,
      );
      return;
    }
    apply();
  };

  const editTemplate = (template: PrescriptionTemplate) => {
    setEditingTemplateId(template.id);
    setTemplateName(template.name);
    setDiagnosis(template.diagnosis);
    setNotes(template.notes);
    setDraftItems(template.items.map((item) => ({
      medicine_id: item.medicine_id,
      dose_id: item.dose_id,
      frequency: item.frequency,
      duration: item.duration,
      instructions: item.instructions,
    })));
    setMasterOpen(true);
    setNotice(`Editing "${template.name}". Review all medicine details before saving changes.`);
    setError(null);
  };

  const resetTemplateForm = () => {
    setEditingTemplateId(null);
    setTemplateName('');
    setDiagnosis('');
    setNotes('');
    setDraftItems([]);
  };

  const saveTemplate = async () => {
    if (!templateName.trim()) {
      setError('Enter a name for this prescription template.');
      return;
    }
    if (draftItems.length === 0) {
      setError('Add at least one approved medicine and dose in the composer before saving a template.');
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    const body = {
      name: templateName.trim(),
      diagnosis: diagnosis.trim(),
      notes: notes.trim(),
      items: draftItems,
    };
    try {
      if (editingTemplateId) {
        await apiPut('mt-prescription-templates', body, { id: editingTemplateId });
        setNotice('Prescription template updated. Review it before applying it to a patient.');
      } else {
        await apiPost('mt-prescription-templates', body);
        setNotice('Prescription template saved in this clinic’s master.');
      }
      resetTemplateForm();
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not save this prescription template.');
    } finally {
      setSaving(false);
    }
  };

  const archiveTemplate = async (template: PrescriptionTemplate) => {
    confirmAction(
      `Archive "${template.name}"?`,
      'It will no longer appear in the prescription template list, but existing prescriptions will remain unchanged.',
      () => {
        setSaving(true);
        setError(null);
        void apiDelete('mt-prescription-templates', { id: template.id })
          .then(() => load())
          .catch((requestError: unknown) => {
            setError(requestError instanceof Error ? requestError.message : 'Could not archive this prescription template.');
          })
          .finally(() => setSaving(false));
      },
    );
  };

  const addMedicine = async () => {
    if (!newMedicineName.trim()) {
      setError('Enter the medicine name to add it to the clinic master.');
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await apiPost<{ id: string }>('mt-prescription-medicines', {
        name: newMedicineName.trim(),
        strength: newMedicineStrength.trim(),
        dosage_form: newDosageForm.trim(),
      });
      setNewMedicineName('');
      setNewMedicineStrength('');
      setNewDosageForm('');
      setDoseMedicineId(response.id);
      setNotice('Medicine added to the clinic master. Add its dose options before prescribing it.');
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not add this medicine.');
    } finally {
      setSaving(false);
    }
  };

  const addDose = async () => {
    if (!doseMedicineId || !newDoseLabel.trim()) {
      setError('Choose a medicine and enter a dose label for the master.');
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiPost('mt-prescription-doses', {
        medicine_id: doseMedicineId,
        dose_label: newDoseLabel.trim(),
      });
      setNewDoseLabel('');
      setNotice('Dose option added. A clinician must still select it and enter patient-specific directions.');
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not add this dose option.');
    } finally {
      setSaving(false);
    }
  };

  const addDraftItem = () => {
    if (!selectedMedicine || !selectedDose) {
      setError('Choose a medicine and a dose option from the clinic master.');
      return;
    }
    if (!frequency.trim() || !duration.trim()) {
      setError('Enter the clinician-confirmed frequency and duration for this patient.');
      return;
    }
    if (draftItems.length >= 30) {
      setError('A prescription can contain at most 30 items.');
      return;
    }
    setDraftItems((current) => [...current, {
      medicine_id: selectedMedicine.id,
      dose_id: selectedDose.id,
      frequency: frequency.trim(),
      duration: duration.trim(),
      instructions: instructions.trim(),
    }]);
    setSelectedDoseId('');
    setFrequency('');
    setDuration('');
    setInstructions('');
    setError(null);
  };

  const createPrescription = async () => {
    if (editingTemplateId) {
      setError('Save or cancel the current template edit before creating a patient prescription.');
      return;
    }
    if (!canCreate) {
      setError('Your account does not have permission to create prescriptions.');
      return;
    }
    if (!selectedPatient) {
      setError('Search for and select a patient first.');
      return;
    }
    if (!clinicId) {
      setError('Choose the clinic for this prescription.');
      return;
    }
    if (draftItems.length === 0) {
      setError('Add at least one medicine with its dose, frequency and duration.');
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiPost('mt-prescriptions', {
        clinic_id: clinicId,
        patient_id: selectedPatient.id,
        diagnosis: diagnosis.trim(),
        notes: notes.trim(),
        items: draftItems,
      });
      setDraftItems([]);
      setDiagnosis('');
      setNotes('');
      setNotice('Prescription saved separately from billing. You can now print or save it as a PDF.');
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not save this prescription.');
    } finally {
      setSaving(false);
    }
  };

  const printPrescription = async (prescription: Prescription) => {
    setPrintingId(prescription.id);
    setError(null);
    try {
      await printHtmlDocument(prescriptionHtml(prescription), `Prescription RX-${prescription.id}`);
    } catch (printError) {
      setError(printError instanceof Error ? printError.message : 'Could not prepare the prescription PDF.');
    } finally {
      setPrintingId(null);
    }
  };

  return (
    <StaffArea active="Prescriptions" title="Prescriptions">
      <View style={styles.content}>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {notice ? <Notice tone="success">{notice}</Notice> : null}
        {loading ? <Text style={styles.helper}>Loading patient and prescription data…</Text> : null}

        {canCreate ? (
          <Card style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Patient and clinic</Text>
            <Text style={styles.helper}>Prescriptions are saved to the selected patient and remain separate from visit bills and payments.</Text>
            <View style={[styles.twoColumns, wide && styles.twoColumnsWide]}>
              <View style={styles.column}>
                <Field
                  label="Find patient"
                  placeholder="Name, mobile or patient ID"
                  value={selectedPatient ? `${selectedPatient.full_name} · ${selectedPatient.patient_code}` : patientSearch}
                  onChangeText={(value) => {
                    setSelectedPatient(null);
                    setPatientSearch(value);
                  }}
                  autoCapitalize="none"
                />
                {!selectedPatient && patientMatches.length > 0 ? (
                  <View style={styles.matchList}>
                    {patientMatches.map((patient) => (
                      <Pressable
                        key={patient.id}
                        accessibilityRole="button"
                        onPress={() => {
                          setSelectedPatient(patient);
                          setPatientSearch('');
                        }}
                        style={styles.matchOption}
                      >
                        <Text style={styles.matchName}>{patient.full_name}</Text>
                        <Text style={styles.matchDetail}>{patient.patient_code} · {patient.phone || 'No mobile'}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
                {selectedPatient ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setSelectedPatient(null);
                      setPatientSearch('');
                    }}
                    style={styles.changePatient}
                  >
                    <Text style={styles.actionLink}>Change patient</Text>
                  </Pressable>
                ) : null}
              </View>
              <View style={styles.column}>
                <Text style={styles.label}>Clinic</Text>
                <View style={styles.choiceList}>
                  {clinics.map((clinic) => (
                    <Pressable
                      key={clinic.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: clinicId === clinic.id }}
                      onPress={() => setClinicId(clinic.id)}
                      style={[styles.choice, clinicId === clinic.id && styles.choiceSelected]}
                    >
                      <Text style={[styles.choiceText, clinicId === clinic.id && styles.choiceTextSelected]}>{clinic.name}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            </View>
            <View style={[styles.twoColumns, wide && styles.twoColumnsWide]}>
              <Field label="Assessment / diagnosis (optional)" placeholder="Enter the clinician’s assessment" value={diagnosis} onChangeText={setDiagnosis} maxLength={255} />
              <Field label="Additional instructions (optional)" placeholder="Enter patient-specific instructions" value={notes} onChangeText={setNotes} maxLength={4000} multiline />
            </View>
          </Card>
        ) : null}

        {canCreate ? (
          <Card style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Compose prescription</Text>
            {catalog.length === 0 ? (
              <Notice>Add medicines and dose options to the clinic master before creating a prescription. No clinical defaults are preloaded.</Notice>
            ) : null}
            {templates.length > 0 ? (
              <View style={styles.templateShelf}>
                <Text style={styles.label}>Use a clinic prescription template</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.templateChoices}>
                  {templates.map((template) => (
                    <Pressable
                      key={template.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Load prescription template ${template.name}`}
                      onPress={() => applyTemplate(template)}
                      style={styles.templateChoice}
                    >
                      <Text style={styles.templateChoiceName}>{template.name}</Text>
                      <Text style={styles.helper}>{template.items.length} medicine(s) · review before use</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            ) : null}
            {editingTemplateId ? (
              <Notice>Template edit in progress. Save or cancel it in the master below before creating a patient prescription.</Notice>
            ) : null}
            <View style={[styles.twoColumns, wide && styles.twoColumnsWide]}>
              <View style={styles.column}>
                <Text style={styles.label}>Medicine</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Medicine: ${selectedMedicine ? `${selectedMedicine.name} ${selectedMedicine.strength}` : 'not selected'}`}
                  accessibilityState={{ expanded: medicineDropdownOpen }}
                  onPress={() => setMedicineDropdownOpen((open) => !open)}
                  style={styles.selectField}
                >
                  <Text style={selectedMedicine ? styles.choiceText : styles.placeholderText}>
                    {selectedMedicine ? `${selectedMedicine.name}${selectedMedicine.strength ? ` · ${selectedMedicine.strength}` : ''}${selectedMedicine.dosage_form ? ` · ${selectedMedicine.dosage_form}` : ''}` : 'Select from medicine master'}
                  </Text>
                  <Text style={styles.chevron}>{medicineDropdownOpen ? '▲' : '▼'}</Text>
                </Pressable>
                {medicineDropdownOpen ? (
                  <View style={styles.optionsList}>
                    {catalog.map((medicine) => (
                      <Pressable
                        key={medicine.id}
                        accessibilityRole="button"
                        onPress={() => {
                          setSelectedMedicineId(medicine.id);
                          setSelectedDoseId('');
                          setMedicineDropdownOpen(false);
                        }}
                        style={styles.optionRow}
                      >
                        <Text style={styles.choiceText}>{medicine.name}{medicine.strength ? ` · ${medicine.strength}` : ''}{medicine.dosage_form ? ` · ${medicine.dosage_form}` : ''}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </View>
              <View style={styles.column}>
                <Text style={styles.label}>Dose option</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Dose: ${selectedDose?.label ?? 'not selected'}`}
                  accessibilityState={{ expanded: doseDropdownOpen, disabled: !selectedMedicine || selectedMedicine.doses.length === 0 }}
                  disabled={!selectedMedicine || selectedMedicine.doses.length === 0}
                  onPress={() => setDoseDropdownOpen((open) => !open)}
                  style={[styles.selectField, (!selectedMedicine || selectedMedicine.doses.length === 0) && styles.disabledSelect]}
                >
                  <Text style={selectedDose ? styles.choiceText : styles.placeholderText}>
                    {selectedDose?.label ?? (selectedMedicine ? 'Select dose option' : 'Select a medicine first')}
                  </Text>
                  <Text style={styles.chevron}>{doseDropdownOpen ? '▲' : '▼'}</Text>
                </Pressable>
                {doseDropdownOpen && selectedMedicine ? (
                  <View style={styles.optionsList}>
                    {selectedMedicine.doses.map((dose) => (
                      <Pressable
                        key={dose.id}
                        accessibilityRole="button"
                        onPress={() => {
                          setSelectedDoseId(dose.id);
                          setDoseDropdownOpen(false);
                        }}
                        style={styles.optionRow}
                      >
                        <Text style={styles.choiceText}>{dose.label}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
                {selectedMedicine && selectedMedicine.doses.length === 0 ? (
                  <Text style={styles.helper}>No dose options have been added to this medicine in the master.</Text>
                ) : null}
              </View>
            </View>
            <View style={[styles.twoColumns, wide && styles.twoColumnsWide]}>
              <Field label="Frequency · clinician-confirmed" placeholder="Enter frequency for this patient" value={frequency} onChangeText={setFrequency} maxLength={100} />
              <Field label="Duration · clinician-confirmed" placeholder="Enter duration for this patient" value={duration} onChangeText={setDuration} maxLength={100} />
              <Field label="Instructions (optional)" placeholder="Patient-specific directions" value={instructions} onChangeText={setInstructions} maxLength={500} />
            </View>
            <AppButton variant="outline" onPress={addDraftItem} disabled={!selectedMedicine || !selectedDose || !frequency.trim() || !duration.trim()}>
              Add medicine to prescription
            </AppButton>
            {draftItems.length > 0 ? (
              <View style={styles.prescriptionItems}>
                <Text style={styles.label}>Prescription items · {draftItems.length}</Text>
                {draftItems.map((item, index) => {
                  const medicine = catalog.find((entry) => entry.id === item.medicine_id);
                  const dose = medicine?.doses.find((entry) => entry.id === item.dose_id);
                  return (
                    <View key={`${item.medicine_id}-${item.dose_id}-${index}`} style={styles.draftItem}>
                      <View style={styles.draftItemCopy}>
                        <Text style={styles.itemTitle}>{medicine?.name ?? 'Medicine'}{medicine?.strength ? ` · ${medicine.strength}` : ''}</Text>
                        <Text style={styles.itemDetail}>{dose?.label ?? 'Dose'} · {item.frequency} · {item.duration}</Text>
                        {item.instructions ? <Text style={styles.itemDetail}>{item.instructions}</Text> : null}
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Remove prescription item ${index + 1}`}
                        onPress={() => setDraftItems((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                        style={styles.removeItem}
                      >
                        <Text style={styles.removeItemText}>Remove</Text>
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            ) : null}
            <AppButton onPress={() => void createPrescription()} disabled={saving || Boolean(editingTemplateId) || !selectedPatient || !clinicId || draftItems.length === 0}>
              {saving ? 'Saving prescription…' : 'Save prescription for patient'}
            </AppButton>
          </Card>
        ) : null}

        {canCreate ? (
          <Card style={styles.sectionCard}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: masterOpen }}
              onPress={() => setMasterOpen((open) => !open)}
              style={styles.masterHeading}
            >
              <View>
                <Text style={styles.sectionTitle}>Clinic medicine & dose master</Text>
                <Text style={styles.helper}>Only clinician-entered options appear in prescription dropdowns.</Text>
              </View>
              <Text style={styles.chevron}>{masterOpen ? '▲' : '▼'}</Text>
            </Pressable>
            {masterOpen ? (
              <View style={styles.masterContent}>
                <Text style={styles.label}>Add medicine</Text>
                <View style={[styles.twoColumns, wide && styles.twoColumnsWide]}>
                  <Field label="Medicine name" placeholder="Enter the master medicine name" value={newMedicineName} onChangeText={setNewMedicineName} maxLength={120} />
                  <Field label="Strength (optional)" placeholder="Enter master strength" value={newMedicineStrength} onChangeText={setNewMedicineStrength} maxLength={80} />
                  <Field label="Dosage form (optional)" placeholder="Enter form, e.g. tablet" value={newDosageForm} onChangeText={setNewDosageForm} maxLength={80} />
                </View>
                <AppButton variant="outline" onPress={() => void addMedicine()} disabled={saving || !newMedicineName.trim()}>
                  Add to medicine master
                </AppButton>
                <View style={styles.divider} />
                <Text style={styles.label}>Add a dose option</Text>
                <View style={styles.choiceList}>
                  {catalog.map((medicine) => (
                    <Pressable
                      key={medicine.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: doseMedicineId === medicine.id }}
                      onPress={() => setDoseMedicineId(medicine.id)}
                      style={[styles.choice, doseMedicineId === medicine.id && styles.choiceSelected]}
                    >
                      <Text style={[styles.choiceText, doseMedicineId === medicine.id && styles.choiceTextSelected]}>
                        {medicine.name}{medicine.strength ? ` · ${medicine.strength}` : ''}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {doseMedicine ? (
                  <Text style={styles.helper}>
                    Existing dose options: {doseMedicine.doses.length ? doseMedicine.doses.map((dose) => dose.label).join(' · ') : 'None'}
                  </Text>
                ) : null}
                <Field label="Dose label" placeholder="Enter a clinic-approved dose option" value={newDoseLabel} onChangeText={setNewDoseLabel} maxLength={80} />
                <AppButton variant="outline" onPress={() => void addDose()} disabled={saving || !doseMedicineId || !newDoseLabel.trim()}>
                  Add dose option
                </AppButton>
                <View style={styles.divider} />
                <Text style={styles.sectionTitle}>Prescription template master</Text>
                <Text style={styles.helper}>
                  Create clinic-approved templates from the items in the composer. Templates are suggestions only; confirm every detail for each patient.
                </Text>
                <Field
                  label="Template name"
                  placeholder="Name this clinic-approved template"
                  value={templateName}
                  onChangeText={setTemplateName}
                  maxLength={120}
                />
                {editingTemplateId ? (
                  <View style={styles.templateFormActions}>
                    <AppButton variant="outline" onPress={resetTemplateForm} disabled={saving}>Cancel template edit</AppButton>
                  </View>
                ) : null}
                <AppButton
                  variant="outline"
                  onPress={() => void saveTemplate()}
                  disabled={saving || !templateName.trim() || draftItems.length === 0}
                >
                  {saving ? 'Saving…' : editingTemplateId ? 'Update prescription template' : 'Save as prescription template'}
                </AppButton>
                {templates.length > 0 ? (
                  <View style={styles.templateMasterList}>
                    <Text style={styles.label}>Saved clinic templates</Text>
                    {templates.map((template) => (
                      <View key={template.id} style={styles.templateMasterRow}>
                        <View style={styles.templateMasterCopy}>
                          <Text style={styles.itemTitle}>{template.name}</Text>
                          <Text style={styles.itemDetail}>
                            {template.items.map((item) => `${item.medicine_name}${item.strength ? ` ${item.strength}` : ''}`).join(' · ')}
                          </Text>
                        </View>
                        {permissions?.prescriptions.update ? (
                          <Pressable accessibilityRole="button" onPress={() => editTemplate(template)} style={styles.templateAction}>
                            <Text style={styles.actionLink}>Edit</Text>
                          </Pressable>
                        ) : null}
                        {permissions?.prescriptions.delete ? (
                          <Pressable accessibilityRole="button" onPress={() => archiveTemplate(template)} style={styles.templateAction}>
                            <Text style={styles.removeItemText}>Archive</Text>
                          </Pressable>
                        ) : null}
                      </View>
                    ))}
                  </View>
                ) : null}
                <Text style={styles.disclaimer}>
                  Do not add a medicine, dose or template unless it has been approved for this clinic. No medication templates are preloaded.
                </Text>
              </View>
            ) : null}
          </Card>
        ) : null}

        <View style={styles.historyHeading}>
          <View>
            <Text style={styles.sectionTitle}>Saved prescriptions</Text>
            <Text style={styles.helper}>{selectedPatient ? `For ${selectedPatient.full_name}` : 'Select a patient above to filter their prescriptions.'}</Text>
          </View>
          <Text style={styles.count}>{visiblePrescriptions.length} RECORDS</Text>
        </View>
        {!loading && visiblePrescriptions.length === 0 ? (
          <Notice>{selectedPatient ? 'No prescriptions are recorded for this patient.' : 'No prescriptions are available for this clinic yet.'}</Notice>
        ) : null}
        {visiblePrescriptions.map((prescription) => (
          <Card key={prescription.id} style={styles.savedCard}>
            <View style={styles.savedHeader}>
              <View style={styles.savedCopy}>
                <Text style={styles.itemTitle}>{prescription.patient_name} · {prescription.patient_code || formatPatientDisplayId(prescription.patient_id)}</Text>
                <Text style={styles.itemDetail}>RX-{prescription.id} · {formatDateTimeDisplay(prescription.prescribed_at)} · {prescription.clinic_name}</Text>
                <Text style={styles.itemDetail}>Prescribed by {prescription.prescriber_name || 'Clinic doctor'} · {prescription.items.length} medicine(s)</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Print prescription RX-${prescription.id} or save as PDF`}
                onPress={() => void printPrescription(prescription)}
                disabled={printingId === prescription.id}
                style={styles.printButton}
              >
                <FileDown size={15} color={theme.color.ink} />
                <Text style={styles.printText}>{printingId === prescription.id ? 'Preparing…' : 'Print / PDF'}</Text>
              </Pressable>
            </View>
            {prescription.diagnosis ? <Text style={styles.itemDetail}>Assessment: {prescription.diagnosis}</Text> : null}
            <ScrollView horizontal showsHorizontalScrollIndicator>
              <View style={styles.itemTable}>
                <View style={[styles.itemTableRow, styles.itemTableHeader]}>
                  {['Medicine', 'Dose', 'Frequency', 'Duration', 'Instructions'].map((label) => (
                    <Text key={label} style={[styles.itemTableCell, styles.itemTableHeaderText]}>{label}</Text>
                  ))}
                </View>
                {prescription.items.map((item, index) => (
                  <View key={`${prescription.id}-${index}`} style={styles.itemTableRow}>
                    <Text style={styles.itemTableCell}>{item.medicine_name}{item.strength ? ` · ${item.strength}` : ''}{item.dosage_form ? ` · ${item.dosage_form}` : ''}</Text>
                    <Text style={styles.itemTableCell}>{item.dose_label}</Text>
                    <Text style={styles.itemTableCell}>{item.frequency}</Text>
                    <Text style={styles.itemTableCell}>{item.duration}</Text>
                    <Text style={styles.itemTableCell}>{item.instructions || '—'}</Text>
                  </View>
                ))}
              </View>
            </ScrollView>
            {prescription.notes ? <Text style={styles.itemDetail}>Additional instructions: {prescription.notes}</Text> : null}
          </Card>
        ))}
      </View>
    </StaffArea>
  );
}

const styles = StyleSheet.create({
  content: { gap: 12, paddingBottom: 24 },
  sectionCard: { gap: 10 },
  sectionTitle: { color: theme.color.ink, fontSize: 17, fontWeight: '800' },
  helper: { color: theme.color.muted, fontSize: 11, lineHeight: 16 },
  templateShelf: { gap: 6 },
  templateChoices: { gap: 8, paddingRight: 8 },
  templateChoice: { minWidth: 190, maxWidth: 250, gap: 4, padding: 11, borderWidth: 1, borderColor: theme.color.line, borderRadius: 13, backgroundColor: theme.color.mint },
  templateChoiceName: { color: theme.color.ink, fontSize: 12, fontWeight: '800' },
  templateFormActions: { alignSelf: 'flex-start' },
  templateMasterList: { gap: 7, marginTop: 7 },
  templateMasterRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: theme.color.line },
  templateMasterCopy: { flex: 1, gap: 3, minWidth: 0 },
  templateAction: { paddingHorizontal: 5, paddingVertical: 7 },
  label: { color: theme.color.inkSoft, fontSize: 12, fontWeight: '800', marginBottom: 4 },
  twoColumns: { gap: 10 },
  twoColumnsWide: { flexDirection: 'row', flexWrap: 'wrap' },
  column: { flex: 1, minWidth: 0 },
  choiceList: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  choice: { borderWidth: 1, borderColor: theme.color.line, borderRadius: 16, paddingHorizontal: 11, paddingVertical: 8, backgroundColor: theme.color.white },
  choiceSelected: { borderColor: theme.color.green, backgroundColor: theme.color.mint },
  choiceText: { color: theme.color.ink, fontSize: 12 },
  choiceTextSelected: { fontWeight: '800' },
  matchList: { marginTop: 4, borderWidth: 1, borderColor: theme.color.line, borderRadius: 12, overflow: 'hidden' },
  matchOption: { padding: 10, borderBottomWidth: 1, borderBottomColor: theme.color.line },
  matchName: { color: theme.color.ink, fontSize: 12, fontWeight: '700' },
  matchDetail: { color: theme.color.muted, fontSize: 10, marginTop: 2 },
  changePatient: { alignSelf: 'flex-start', paddingVertical: 6 },
  actionLink: { color: theme.color.green, fontSize: 11, fontWeight: '800' },
  selectField: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderWidth: 1, borderColor: theme.color.line, borderRadius: 12, paddingHorizontal: 12, backgroundColor: theme.color.white },
  disabledSelect: { opacity: 0.55 },
  placeholderText: { color: theme.color.muted, fontSize: 12 },
  chevron: { color: theme.color.muted, fontSize: 10, fontWeight: '800' },
  optionsList: { marginTop: 4, borderWidth: 1, borderColor: theme.color.line, borderRadius: 12, backgroundColor: theme.color.white, overflow: 'hidden' },
  optionRow: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 10, borderBottomWidth: 1, borderBottomColor: theme.color.line },
  prescriptionItems: { gap: 7 },
  draftItem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingVertical: 9, borderTopWidth: 1, borderTopColor: theme.color.line },
  draftItemCopy: { flex: 1, gap: 3 },
  itemTitle: { color: theme.color.ink, fontSize: 13, fontWeight: '800' },
  itemDetail: { color: theme.color.muted, fontSize: 11, lineHeight: 16 },
  removeItem: { paddingHorizontal: 8, paddingVertical: 7 },
  removeItemText: { color: theme.color.danger, fontSize: 11, fontWeight: '700' },
  masterHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  masterContent: { gap: 10 },
  divider: { height: 1, backgroundColor: theme.color.line, marginVertical: 3 },
  disclaimer: { color: theme.color.muted, fontSize: 10, lineHeight: 15 },
  historyHeading: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 },
  count: { color: theme.color.muted, fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  savedCard: { gap: 10 },
  savedHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  savedCopy: { flex: 1, gap: 3, minWidth: 0 },
  printButton: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: theme.color.line, borderRadius: 11, paddingHorizontal: 10 },
  printText: { color: theme.color.ink, fontSize: 10, fontWeight: '800' },
  itemTable: { minWidth: 820 },
  itemTableRow: { flexDirection: 'row', minHeight: 40, borderBottomWidth: 1, borderBottomColor: theme.color.line },
  itemTableHeader: { backgroundColor: theme.color.mint },
  itemTableCell: { width: 164, paddingHorizontal: 9, paddingVertical: 8, color: theme.color.ink, fontSize: 10 },
  itemTableHeaderText: { color: theme.color.inkSoft, fontWeight: '800' },
});
