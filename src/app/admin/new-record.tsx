import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import QRCode from 'react-native-qrcode-svg';
import { Camera, Check, ChevronDown, FileDown, FilePlus2, QrCode, Search } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type Svg from 'react-native-svg';
import { StaffArea } from '@/components/StaffArea';
import { AppButton, Card, Field, Notice } from '@/components/ui';
import { VisitPrescriptionComposer, type PrescriptionDraftItem, type PrescriptionMedicine } from '@/components/VisitPrescriptionComposer';
import { DateTimeField } from '@/components/DateTimeField';
import { clinicBrand } from '@/constants/clinic-brand';
import { caseCategories, type CaseCategory } from '@/constants/case-categories';
import { theme } from '@/constants/theme';
import { goaDateInput, goaDateIso, goaDateTimeStorage } from '@/lib/dates';
import { apiGet, apiPost, apiPut, apiUpload, isBackendConfigured } from '@/lib/api';
import type { ClinicDashboard } from '@/lib/tenant-access';
import { printHtmlDocument } from '@/lib/print-document';
import { prescriptionHtml, type PrescriptionDocument } from '@/lib/prescription-document';
import { qrCodeDataUri } from '@/lib/qr-code';

type PatientLookup = {
  id: string;
  patient_code: string;
  full_name: string;
  phone?: string | null;
  email?: string | null;
  date_of_birth?: string | null;
  height_cm?: number | string | null;
  weight_kg?: number | string | null;
};
type Clinic = { id: string; slug: string; name: string };
type CaseType = { id: string; category: CaseCategory; name: string };
type RecordResult = {
  patient_id: string;
  patient_code: string;
  record_id: string;
  bill_created: boolean;
  invoice_number?: string | null;
  amount?: number;
  amount_paid?: number;
  balance_amount?: number;
};
type PendingPrescription = {
  body: {
    clinic_id: string;
    patient_id: string;
    visit_id: string;
    diagnosis: string;
    notes: string;
    items: PrescriptionDraftItem[];
  };
  document: Omit<PrescriptionDocument, 'id' | 'prescribed_at'>;
};

function isRecordResult(value: unknown): value is RecordResult {
  if (!value || typeof value !== 'object') return false;
  const result = value as Record<string, unknown>;
  return typeof result.patient_id === 'string'
    && typeof result.patient_code === 'string'
    && typeof result.record_id === 'string'
    && typeof result.bill_created === 'boolean'
    && (result.amount === undefined || typeof result.amount === 'number')
    && (result.amount_paid === undefined || typeof result.amount_paid === 'number')
    && (result.balance_amount === undefined || typeof result.balance_amount === 'number');
}

export default function NewRecordScreen() {
  const { width } = useWindowDimensions();
  const compact = width < 650;
  const { patient_id: patientIdParam } = useLocalSearchParams<{ patient_id?: string }>();
  const [patientCode, setPatientCode] = useState('');
  const [patient, setPatient] = useState<PatientLookup | null>(null);
  const [patientMatches, setPatientMatches] = useState<PatientLookup[]>([]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [relationship, setRelationship] = useState('');
  const [isRelative, setIsRelative] = useState(false);
  const [height, setHeight] = useState('');
  const [weight, setWeight] = useState('');
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [clinicId, setClinicId] = useState('');
  const [visitDate, setVisitDate] = useState(goaDateInput());
  const [caseCategory, setCaseCategory] = useState<CaseCategory>('consultation');
  const [caseCategoryOpen, setCaseCategoryOpen] = useState(false);
  const [caseTypes, setCaseTypes] = useState<CaseType[]>([]);
  const [caseTypeId, setCaseTypeId] = useState('');
  const [complaint, setComplaint] = useState('');
  const [history, setHistory] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [plan, setPlan] = useState('');
  const [fee, setFee] = useState('');
  const [discount, setDiscount] = useState('0');
  const [attachment, setAttachment] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [savedPatientId, setSavedPatientId] = useState<string | null>(null);
  const [savedRecordId, setSavedRecordId] = useState<string | null>(null);
  const [savedVisit, setSavedVisit] = useState<RecordResult | null>(null);
  const [savedPrescription, setSavedPrescription] = useState<PrescriptionDocument | null>(null);
  const [savedPrescriptionItems, setSavedPrescriptionItems] = useState<PrescriptionDraftItem[]>([]);
  const [prescriptionEditing, setPrescriptionEditing] = useState(false);
  const [pendingPrescription, setPendingPrescription] = useState<PendingPrescription | null>(null);
  const [prescriptionCatalog, setPrescriptionCatalog] = useState<PrescriptionMedicine[]>([]);
  const [prescriptionNotes, setPrescriptionNotes] = useState('');
  const [prescriptionDraftItems, setPrescriptionDraftItems] = useState<PrescriptionDraftItem[]>([]);
  const [canComposePrescription, setCanComposePrescription] = useState(false);
  const [canUpdatePrescription, setCanUpdatePrescription] = useState(false);
  const [canManagePrescriptionMaster, setCanManagePrescriptionMaster] = useState(false);
  const [prescriptionAccessError, setPrescriptionAccessError] = useState<string | null>(null);
  const [printRequest, setPrintRequest] = useState<PrescriptionDocument | null>(null);
  const [printingPrescription, setPrintingPrescription] = useState(false);
  const qrRef = useRef<Svg | null>(null);
  const availableCaseTypes = caseTypes.filter((item) => item.category === caseCategory);
  const selectedCaseType = availableCaseTypes.find((item) => String(item.id) === caseTypeId);
  const age = calculateAge(dateOfBirth);
  const bmi = calculateBmi(height, weight);
  const toAmount = (value: string) => {
    const parsed = Number(value || 0);
    return Number.isFinite(parsed) ? parsed : 0;
  };
  const grossAmount = toAmount(fee);
  const discountAmount = toAmount(discount);
  const netAmount = Math.max(0, Math.round((grossAmount - discountAmount) * 100) / 100);

  const buildPrescriptionDocumentItems = (items: PrescriptionDraftItem[]) => items.map((item) => {
    const medicine = prescriptionCatalog.find((entry) => entry.id === item.medicine_id);
    const dose = medicine?.doses.find((entry) => entry.id === item.dose_id);
    if (!medicine || !dose) {
      throw new Error('A selected medicine or dose is no longer available. Refresh and review the prescription.');
    }
    return {
      medicine_name: medicine.name,
      strength: medicine.strength,
      dosage_form: medicine.dosage_form,
      dose_label: dose.label,
      frequency: item.frequency,
      duration: item.duration,
      instructions: item.instructions,
    };
  });

  const showSaveError = (message: string) => {
    setError(message);
    Alert.alert('Could not save visit', message);
  };

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      void apiGet<{ clinics: Clinic[] }>('mt-clinics')
        .then(({ clinics: rows }) => {
          if (!active) return;
          setClinics(rows);
          setClinicId((current) => current || rows[0]?.id || '');
        })
        .catch((loadError: unknown) => {
          if (active) setError(loadError instanceof Error ? loadError.message : 'Could not load clinic locations.');
        });
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (!patientIdParam) return;
    let active = true;
    const timer = setTimeout(() => {
      void apiGet<{ item: PatientLookup }>('mt-module', { module: 'patients', id: patientIdParam })
        .then(({ item: found }) => {
          if (!active) return;
          const linked = { ...found, id: String(found.id) };
          setPatient(linked);
          setName(found.full_name);
          setPhone(found.phone ?? '');
          setPatientCode(found.patient_code);
          setEmail(found.email ?? '');
          setDateOfBirth(found.date_of_birth ?? '');
          setHeight(found.height_cm === null || found.height_cm === undefined ? '' : String(found.height_cm));
          setWeight(found.weight_kg === null || found.weight_kg === undefined ? '' : String(found.weight_kg));
          setSuccess(`Patient linked: ${found.patient_code} · ${found.full_name}`);
        })
        .catch((loadError: unknown) => {
          if (active) setError(loadError instanceof Error ? loadError.message : 'Could not load this patient.');
        });
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [patientIdParam]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      void apiGet<{ case_types: CaseType[] }>('mt-case-types')
        .then(({ case_types: rows }) => {
          if (!active) return;
          setCaseTypes(rows);
          setCaseTypeId(String(rows.find((item) => item.category === 'consultation')?.id ?? ''));
        })
        .catch((loadError: unknown) => {
          if (active) setError(loadError instanceof Error ? loadError.message : 'Could not load visit categories.');
        });
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const access = await apiGet<ClinicDashboard>('mt-dashboard');
          const permissions = access.permissions;
          if (!active) return;
          setCanManagePrescriptionMaster(Boolean(permissions?.prescriptions.master_manage));
          setCanUpdatePrescription(Boolean(permissions?.prescriptions.update));
          if (
            !permissions?.prescriptions.create
            || !permissions.prescriptions.view
            || !permissions.patients.view
            || !permissions.visits.view
          ) {
            setCanComposePrescription(false);
            setPrescriptionAccessError('Prescription entry in a visit requires prescription create/view, patient view and visit view permissions.');
            return;
          }
          const { medicines } = await apiGet<{ medicines: PrescriptionMedicine[] }>('mt-prescription-catalog');
          if (!active) return;
          setPrescriptionCatalog(medicines);
          setCanComposePrescription(true);
          setPrescriptionAccessError(null);
        } catch (loadError) {
          if (active) {
            setCanComposePrescription(false);
            setPrescriptionAccessError(loadError instanceof Error ? loadError.message : 'Prescription options could not be loaded.');
          }
        }
      })();
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (!printRequest) return;
    let active = true;
    void qrCodeDataUri(qrRef.current)
      .then((qrDataUri) => printHtmlDocument(
        prescriptionHtml(printRequest, qrDataUri, new Date()),
        `Prescription RX-${printRequest.id}`,
      ))
      .catch((printError: unknown) => {
        if (active) setError(printError instanceof Error ? printError.message : 'Could not prepare the prescription PDF.');
      })
      .finally(() => {
        if (active) {
          setPrintingPrescription(false);
          setPrintRequest(null);
        }
      });
    return () => { active = false; };
  }, [printRequest]);

  const choosePatient = (found: PatientLookup) => {
    setPatient(found);
    setPatientMatches([]);
    setName(found.full_name);
    setPhone(found.phone ?? '');
    setPatientCode(found.patient_code);
    setEmail(found.email ?? '');
    setDateOfBirth(found.date_of_birth ?? '');
    setHeight(found.height_cm === null || found.height_cm === undefined ? '' : String(found.height_cm));
    setWeight(found.weight_kg === null || found.weight_kg === undefined ? '' : String(found.weight_kg));
    setSuccess(`Patient linked: ${found.patient_code} · ${found.full_name}`);
    setError(null);
  };

  const findPatient = async () => {
    const query = patientCode.trim();
    if (!query) {
      setError('Enter a patient ID, name or mobile number to search.');
      return;
    }
    setPatient(null);
    setPatientMatches([]);
    setError(null);
    try {
      const { patients: rows } = await apiGet<{ patients: PatientLookup[] }>(
        'mt-module',
        { module: 'patients', q: query },
      );
      if (rows.length === 0) {
        setPatientMatches([]);
        setError('No patient matched that ID, name or mobile number.');
      } else if (rows.length === 1) {
        choosePatient(rows[0]);
      } else {
        setPatient(null);
        setPatientMatches(rows);
      }
    } catch (queryError) {
      setPatient(null);
      setPatientMatches([]);
      setError(queryError instanceof Error ? queryError.message : 'Could not find this patient.');
    }
  };

  const chooseAttachment = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError('Photo library access was not granted. Enable it in device settings to attach a report.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.9,
      exif: false,
    });
    if (result.canceled) return;
    const selected = result.assets[0];
    if (selected.fileSize && selected.fileSize > 10 * 1024 * 1024) {
      setError('Choose an image smaller than 10 MB.');
      return;
    }
    setAttachment(selected);
    setError(null);
  };

  const resetVisitDraft = () => {
    setPatientCode('');
    setPatient(null);
    setPatientMatches([]);
    setName('');
    setPhone('');
    setEmail('');
    setDateOfBirth('');
    setRelationship('');
    setIsRelative(false);
    setHeight('');
    setWeight('');
    setComplaint('');
    setHistory('');
    setDiagnosis('');
    setPlan('');
    setFee('');
    setDiscount('0');
    setAttachment(null);
    setPrescriptionDraftItems([]);
    setPrescriptionNotes('');
  };

  const savePrescriptionForVisit = async (pending: PendingPrescription) => {
    const { prescriptions } = await apiGet<{ prescriptions: PrescriptionDocument[] }>(
      'mt-prescriptions',
      { patient_id: pending.body.patient_id },
    );
    const existing = prescriptions.find((item) => item.visit_id === pending.body.visit_id);
    if (existing) return existing;
    const created = await apiPost<{ id: string; prescribed_at: string }>(
      'mt-prescriptions',
      pending.body,
    );
    if (!created.id || !created.prescribed_at) {
      throw new Error('The prescription was saved, but its identifier could not be read.');
    }
    return { ...pending.document, id: created.id, prescribed_at: created.prescribed_at };
  };

  const retryPrescriptionSave = async () => {
    if (!pendingPrescription) return;
    setBusy(true);
    setError(null);
    try {
      const prescription = await savePrescriptionForVisit(pendingPrescription);
      setSavedPrescription(prescription);
      setSavedPrescriptionItems(pendingPrescription.body.items);
      setPendingPrescription(null);
      setSuccess(`Visit, bill and prescription RX-${prescription.id} are saved.`);
    } catch (saveError) {
      setError(`The visit and bill are saved, but the prescription could not be saved: ${saveError instanceof Error ? saveError.message : 'server error'}`);
    } finally {
      setBusy(false);
    }
  };

  const startPrescriptionEdit = () => {
    if (!savedPrescription || !canUpdatePrescription) return;
    setPrescriptionDraftItems(savedPrescriptionItems);
    setPrescriptionNotes(savedPrescription.notes);
    setDiagnosis(savedPrescription.diagnosis);
    setPrescriptionEditing(true);
    setError(null);
  };

  const savePrescriptionEdit = async () => {
    if (!savedPrescription || !canUpdatePrescription) return;
    if (prescriptionDraftItems.length === 0) {
      showSaveError('Add at least one medicine or cancel prescription editing.');
      return;
    }
    if (prescriptionDraftItems.some((item) => (
      !prescriptionCatalog.some((medicine) => medicine.id === item.medicine_id
        && medicine.doses.some((dose) => dose.id === item.dose_id))
      || !item.frequency.trim()
      || !item.duration.trim()
    ))) {
      showSaveError('Review each prescription medicine, approved dose, frequency and duration before saving.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiPut<{ updated: boolean }>('mt-prescriptions', {
        clinic_id: savedPrescription.clinic_id,
        patient_id: savedPrescription.patient_id,
        visit_id: savedPrescription.visit_id,
        diagnosis: diagnosis.trim(),
        notes: prescriptionNotes.trim(),
        items: prescriptionDraftItems,
      }, { id: savedPrescription.id });
      setSavedPrescription({
        ...savedPrescription,
        diagnosis: diagnosis.trim(),
        notes: prescriptionNotes.trim(),
        items: buildPrescriptionDocumentItems(prescriptionDraftItems),
      });
      setSavedPrescriptionItems(prescriptionDraftItems);
      setPrescriptionEditing(false);
      setSuccess(`Prescription RX-${savedPrescription.id} updated.`);
    } catch (saveError) {
      setError(`Could not update prescription: ${saveError instanceof Error ? saveError.message : 'server error'}`);
    } finally {
      setBusy(false);
    }
  };

  const saveRecord = async () => {
    if (!isBackendConfigured) {
      showSaveError('Connect the clinic workspace before creating a clinical record.');
      return;
    }
    if (savedVisit) return;
    if (!clinicId) {
      showSaveError('Choose an active clinic location.');
      return;
    }
    if (!patient && (!name.trim() || name.trim().length < 2 || (phone.trim() && phone.trim().replace(/\D/g, '').length < 8))) {
      showSaveError('Enter a patient name and a valid mobile number if available, or find an existing patient by ID.');
      return;
    }
    const birthDate = dateOfBirth.trim() ? goaDateIso(dateOfBirth) : null;
    if (dateOfBirth.trim() && !birthDate) {
      showSaveError('Enter a valid date of birth in DD/MM/YYYY format.');
      return;
    }
    const visitedAt = goaDateTimeStorage(visitDate, '12:00 PM');
    if (!visitedAt) {
      showSaveError('Enter a valid visit date in DD/MM/YYYY format.');
      return;
    }
    if (!caseTypeId || !selectedCaseType) {
      showSaveError('Choose a visit category and case type.');
      return;
    }
    if (!fee.trim()) {
      showSaveError('Enter the bill amount for this visit.');
      return;
    }
    const validMoney = (value: string) => value.trim() === '' || /^\d{1,10}(?:\.\d{1,2})?$/.test(value.trim());
    if (!validMoney(fee) || !validMoney(discount)) {
      showSaveError('Enter amounts with no more than two decimal places.');
      return;
    }
    const total = Number(fee || 0);
    const rebate = Number(discount || 0);
    if (total <= 0) {
      showSaveError('The bill amount must be greater than zero.');
      return;
    }
    if (rebate < 0 || rebate > total) {
      showSaveError('The discount must not exceed the bill total.');
      return;
    }
    if (prescriptionDraftItems.length > 0 && !canComposePrescription) {
      showSaveError('You do not have permission to add a prescription to this visit.');
      return;
    }
    if (prescriptionDraftItems.length > 0 && prescriptionDraftItems.some((item) => (
      !prescriptionCatalog.some((medicine) => medicine.id === item.medicine_id
        && medicine.doses.some((dose) => dose.id === item.dose_id))
      || !item.frequency.trim()
      || !item.duration.trim()
    ))) {
      showSaveError('Review each prescription medicine, approved dose, frequency and duration before saving.');
      return;
    }
    if ((height.trim() && (!Number.isFinite(Number(height)) || Number(height) <= 0 || Number(height) > 300))
      || (weight.trim() && (!Number.isFinite(Number(weight)) || Number(weight) <= 0 || Number(weight) > 700))) {
      showSaveError('Enter a valid height in centimetres and weight in kilograms.');
      return;
    }
    setBusy(true);
    setError(null);
    setSuccess(null);
    let visitSaved = false;
    let savedRecord: RecordResult | null = null;
    try {
      const data = await apiPost<RecordResult>('mt-module', {
        patient_name: name.trim(),
        patient_phone: phone.trim(),
        patient_email: email.trim() || null,
        patient_id: patient?.id ?? null,
        date_of_birth: birthDate,
        relationship: isRelative ? relationship.trim() : 'self',
        height_cm: height.trim() || null,
        weight_kg: weight.trim() || null,
        clinic_id: clinicId,
        visited_at: visitedAt,
        case_type_id: Number(caseTypeId),
        chief_complaint: complaint.trim(),
        history: history.trim(),
        diagnosis: diagnosis.trim(),
        treatment_plan: plan.trim(),
        clinical_notes: '',
        fee_amount: total,
        discount_amount: rebate,
        amount_paid: 0,
        fee_description: selectedCaseType.name,
      }, { module: 'visits' });
      if (!isRecordResult(data)) throw new Error('The patient record was saved, but its generated identifiers could not be read.');

      visitSaved = true;
      savedRecord = data;
      setSavedVisit(data);
      setSavedPatientId(data.patient_id);
      setSavedRecordId(data.bill_created ? data.record_id : null);
      setPatient({ id: data.patient_id, patient_code: data.patient_code, full_name: name.trim() });
      let attachmentWarning: string | null = null;
      if (attachment) {
        try {
          await apiUpload('mt-record-attachment', { id: data.record_id }, attachment);
        } catch (attachmentError) {
          const detail = attachmentError instanceof Error ? attachmentError.message : 'an unexpected error occurred';
          attachmentWarning = `Record saved (${data.patient_code}), but image attachment could not be completed: ${detail}`;
        }
      }

      let billMessage = '';
      if (data.bill_created) {
        billMessage = ` Bill ${data.invoice_number ?? ''} · total ₹${Number(data.amount ?? 0).toLocaleString('en-IN')}. Record payment from the bill when ready.`;
      }

      const savedMessage = `Record saved · Patient ID ${data.patient_code}.${billMessage}`;
      if (prescriptionDraftItems.length > 0) {
        const clinicName = clinics.find((item) => item.id === clinicId)?.name ?? clinicBrand.clinicName;
        const documentItems = buildPrescriptionDocumentItems(prescriptionDraftItems);
        const pending: PendingPrescription = {
          body: {
            clinic_id: clinicId,
            patient_id: data.patient_id,
            visit_id: data.record_id,
            diagnosis: diagnosis.trim(),
            notes: prescriptionNotes.trim(),
            items: prescriptionDraftItems,
          },
          document: {
            patient_id: data.patient_id,
            patient_name: name.trim(),
            patient_code: data.patient_code,
            date_of_birth: birthDate,
            clinic_id: clinicId,
            clinic_name: clinicName,
            visit_id: data.record_id,
            prescriber_name: null,
            diagnosis: diagnosis.trim(),
            notes: prescriptionNotes.trim(),
            items: documentItems,
          },
        };
        setPendingPrescription(pending);
        try {
          const prescription = await savePrescriptionForVisit(pending);
          setSavedPrescription(prescription);
          setSavedPrescriptionItems(prescriptionDraftItems);
          setPendingPrescription(null);
          setSuccess(`${savedMessage} Prescription RX-${prescription.id} saved.`);
        } catch (prescriptionError) {
          setSuccess(savedMessage);
          setError(`The visit and bill are saved, but the prescription could not be saved: ${prescriptionError instanceof Error ? prescriptionError.message : 'server error'}`);
          return;
        }
      } else {
        setSuccess(`${savedMessage} No prescription was added.`);
      }
      if (attachmentWarning) setError(attachmentWarning);
    } catch (saveError) {
      const message = saveError instanceof Error ? saveError.message : 'Could not save this patient record.';
      if (visitSaved) {
        setSuccess(`Visit saved · Patient ID ${savedRecord?.patient_code ?? ''}.`);
        setError(`The visit was saved, but another step failed: ${message}`);
      } else {
        showSaveError(message);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <StaffArea active="New record" title="Add a patient record">
      <View style={styles.content}>
        <View pointerEvents="none" style={styles.qrGenerator}>
          <QRCode
            getRef={(ref) => { qrRef.current = ref; }}
            value={printRequest ? `${clinicBrand.id}:prescription:${printRequest.id}` : `${clinicBrand.id}:prescription:ready`}
            size={128}
            color={theme.color.ink}
            backgroundColor={theme.color.white}
          />
        </View>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {success ? <Notice tone="success">{success}</Notice> : null}
        {savedPatientId ? (
          <Card style={styles.savedCard}>
            <View style={styles.savedIcon}><Check size={18} color={theme.color.green} /></View>
            <View style={styles.savedCopy}>
              <Text style={styles.savedTitle}>Visit saved · {savedVisit?.patient_code ?? ''}</Text>
              <Text style={styles.savedText}>
                {savedPrescription ? `Prescription RX-${savedPrescription.id} is linked to this visit.` : 'The patient history and visit bill are ready.'}
              </Text>
            </View>
            <View style={styles.savedActions}>
              {savedRecordId ? (
                <AppButton compact variant="outline" onPress={() => router.push({ pathname: '/admin/bill/[recordId]', params: { recordId: savedRecordId } })}>
                  Bill PDF & details
                </AppButton>
              ) : null}
              {savedPrescription ? (
                <>
                  {canUpdatePrescription && !prescriptionEditing ? (
                    <AppButton compact variant="outline" onPress={startPrescriptionEdit}>
                      Edit prescription
                    </AppButton>
                  ) : null}
                  <AppButton
                    compact
                    variant="outline"
                    disabled={printingPrescription}
                    icon={<FileDown size={15} color={theme.color.ink} />}
                    onPress={() => {
                      setPrintingPrescription(true);
                      setPrintRequest(savedPrescription);
                    }}
                  >
                    {printingPrescription ? 'Preparing PDF…' : 'Prescription PDF'}
                  </AppButton>
                </>
              ) : null}
              <AppButton compact variant="outline" onPress={() => router.push({ pathname: '/admin/patient/[id]', params: { id: savedPatientId } })}>
                Open history
              </AppButton>
              {!pendingPrescription ? (
                <AppButton
                  compact
                  variant="outline"
                  onPress={() => {
                    resetVisitDraft();
                    setSavedVisit(null);
                    setSavedPatientId(null);
                    setSavedRecordId(null);
                    setSavedPrescription(null);
                    setSavedPrescriptionItems([]);
                    setPrescriptionEditing(false);
                    setPrescriptionDraftItems([]);
                    setSuccess(null);
                    setError(null);
                  }}
                >
                  Start another visit
                </AppButton>
              ) : null}
            </View>
          </Card>
        ) : null}

        <Card style={styles.card}>
          <View style={styles.cardHeading}>
            <View style={styles.sectionIcon}><Search size={16} color={theme.color.green} /></View>
            <View><Text style={styles.sectionTitle}>Find an existing patient</Text><Text style={styles.sectionHint}>Search with the patient ID, full name or mobile number.</Text></View>
          </View>
          <View style={styles.lookupRow}>
            <View style={styles.lookupField}><Field label="Patient ID, name or mobile" value={patientCode} onChangeText={setPatientCode} placeholder="Search patient records" autoCapitalize="none" /></View>
            <AppButton compact onPress={() => void findPatient()}>Find patient</AppButton>
          </View>
          {patientMatches.map((match) => (
            <Pressable key={match.id} onPress={() => choosePatient(match)} style={styles.patientMatch}>
              <Text style={styles.linkedPatient}>{match.full_name} · {match.patient_code}</Text>
              <Text style={styles.patientMatchPhone}>{match.phone ?? 'No mobile number'}</Text>
            </Pressable>
          ))}
          {patient ? <Text style={styles.linkedPatient}>Linked · {patient.patient_code} · {patient.full_name}</Text> : null}
        </Card>

        <Card style={styles.card}>
          <View style={styles.cardHeading}>
            <View style={[styles.sectionIcon, styles.sectionIconCoral]}><FilePlus2 size={16} color={theme.color.coral} /></View>
            <View><Text style={styles.sectionTitle}>{patient ? 'Patient details' : 'New patient details'}</Text><Text style={styles.sectionHint}>A unique patient ID is generated automatically for new patients.</Text></View>
          </View>
          <Field label="Full name" value={name} onChangeText={setName} placeholder="Patient’s full name" editable={!patient} />
          {!patient ? (
            <>
              <Field label="Mobile number (optional)" value={phone} onChangeText={setPhone} placeholder="+91 98765 43210" keyboardType="phone-pad" />
              <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: isRelative }} onPress={() => { setIsRelative((value) => !value); setRelationship(''); }} style={styles.relative}>
                <View style={[styles.checkbox, isRelative && styles.checkboxActive]}>{isRelative ? <Text style={styles.checkmark}>✓</Text> : null}</View>
                <View style={styles.relativeCopy}>
                  <Text style={styles.relativeTitle}>This patient is a relative</Text>
                  <Text style={styles.relativeHint}>A separate patient ID and history will be created for this family member. Mobile number is optional.</Text>
                </View>
              </Pressable>
              {isRelative ? <Field label="Relationship" value={relationship} onChangeText={setRelationship} placeholder="e.g. Daughter, parent" /> : null}
            </>
          ) : null}
          <View style={[styles.twoFields, compact && styles.twoFieldsCompact]}>
            <View style={styles.fieldColumn}>
              <DateTimeField label="Date of birth (optional)" mode="date" value={dateOfBirth} onChangeText={setDateOfBirth} placeholder="25/04/1990" />
              <Text style={styles.calculatedValue}>{age === null ? 'Age will appear from date of birth' : `Calculated age · ${age} years`}</Text>
            </View>
            <View style={styles.fieldColumn}><Field label="Email (optional)" value={email} onChangeText={setEmail} placeholder="patient@example.com" keyboardType="email-address" autoCapitalize="none" /></View>
          </View>
          <View style={[styles.twoFields, compact && styles.twoFieldsCompact]}>
            <View style={styles.fieldColumn}><Field label="Height (cm)" value={height} onChangeText={setHeight} placeholder="e.g. 168" keyboardType="decimal-pad" /></View>
            <View style={styles.fieldColumn}><Field label="Weight (kg)" value={weight} onChangeText={setWeight} placeholder="e.g. 64.5" keyboardType="decimal-pad" /></View>
          </View>
          <Text style={styles.calculatedValue}>{bmi === null ? 'BMI appears when valid height and weight are entered' : `BMI · ${bmi} kg/m²`}</Text>
        </Card>

        <Card style={styles.card}>
          <View style={styles.cardHeading}>
            <View style={styles.sectionIcon}><QrCode size={16} color={theme.color.green} /></View>
            <View><Text style={styles.sectionTitle}>Visit & clinical history</Text><Text style={styles.sectionHint}>Record the essentials for a clear, time-stamped history.</Text></View>
          </View>
          <Text style={styles.fieldLabel}>Select hospital / clinic</Text>
          <View style={styles.clinicPicker}>
            {clinics.map((clinic) => (
              <Pressable key={clinic.id} onPress={() => setClinicId(String(clinic.id))} style={[styles.clinicChip, clinicId === String(clinic.id) && styles.clinicChipActive]}>
                <Text style={[styles.clinicChipText, clinicId === String(clinic.id) && styles.clinicChipTextActive]}>{clinic.name}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.fieldLabel}>Case category</Text>
          <View style={styles.dropdown}>
            <Pressable accessibilityRole="button" onPress={() => setCaseCategoryOpen((open) => !open)} style={styles.dropdownButton}>
              <Text style={styles.dropdownValue}>
                {caseCategories.find((category) => category.value === caseCategory)?.label ?? 'Choose category'}
              </Text>
              <ChevronDown size={17} color={theme.color.inkSoft} />
            </Pressable>
            {caseCategoryOpen ? (
              <View style={styles.dropdownMenu}>
                {caseCategories.map((category) => (
                  <Pressable
                    key={category.value}
                    accessibilityRole="button"
                    accessibilityState={{ selected: caseCategory === category.value }}
                    onPress={() => {
                      setCaseCategory(category.value);
                      setCaseTypeId(String(caseTypes.find((item) => item.category === category.value)?.id ?? ''));
                      setCaseCategoryOpen(false);
                    }}
                    style={styles.dropdownOption}
                  >
                    <Text style={styles.dropdownValue}>{category.label}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
          <Text style={styles.fieldLabel}>
            {caseCategory === 'consultation' ? 'Visit type' : caseCategory === 'procedures' ? 'Procedure' : 'Surgery'}
          </Text>
          <View style={styles.clinicPicker}>
            {availableCaseTypes.map((item) => (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityState={{ selected: caseTypeId === String(item.id) }}
                onPress={() => setCaseTypeId(String(item.id))}
                style={[styles.clinicChip, caseTypeId === String(item.id) && styles.clinicChipActive]}
              >
                <Text style={[styles.clinicChipText, caseTypeId === String(item.id) && styles.clinicChipTextActive]}>
                  {item.name}
                </Text>
              </Pressable>
            ))}
          </View>
          <View style={[styles.twoFields, compact && styles.twoFieldsCompact]}>
            <View style={styles.fieldColumn}><DateTimeField label="Visit date" mode="date" value={visitDate} onChangeText={setVisitDate} placeholder="05/11/2026" /></View>
            <View style={styles.fieldColumn}><Field label="Chief complaint (optional)" value={complaint} onChangeText={setComplaint} placeholder="Reason for visit" /></View>
          </View>
          <Field label="Relevant patient history (optional)" value={history} onChangeText={setHistory} placeholder="Symptoms, duration, relevant medical or surgical history…" multiline style={styles.compactNoteField} />
          <View style={[styles.twoFields, compact && styles.twoFieldsCompact]}>
            <View style={styles.fieldColumn}><Field label="Assessment / diagnosis (optional)" value={diagnosis} onChangeText={setDiagnosis} placeholder="Clinical assessment" multiline style={styles.compactNoteField} /></View>
            <View style={styles.fieldColumn}><Field label="Plan / treatment (optional)" value={plan} onChangeText={setPlan} placeholder="Plan and follow-up" multiline style={styles.compactNoteField} /></View>
          </View>
          <Text style={styles.fieldLabel}>Attach a report or screenshot</Text>
          <Pressable onPress={() => void chooseAttachment()} style={styles.uploadBox}>
            {attachment?.uri ? (
              <Image source={{ uri: attachment.uri }} style={styles.preview} resizeMode="cover" />
            ) : (
              <View style={styles.uploadContent}>
                <View style={styles.uploadIcon}><Camera size={19} color={theme.color.green} /></View>
                <Text style={styles.uploadTitle}>Choose an image from this device</Text>
                <Text style={styles.uploadHint}>JPEG or PNG · up to 10 MB · stored privately with this visit</Text>
              </View>
            )}
          </Pressable>
          {attachment?.fileName ? <Text style={styles.attachmentName}>{attachment.fileName}</Text> : null}
        </Card>

        {canComposePrescription || prescriptionEditing ? (
          <VisitPrescriptionComposer
            catalog={prescriptionCatalog}
            items={prescriptionDraftItems}
            onItemsChange={setPrescriptionDraftItems}
            notes={prescriptionNotes}
            onNotesChange={setPrescriptionNotes}
            disabled={(Boolean(savedVisit) && !prescriptionEditing) || busy}
          />
        ) : prescriptionAccessError ? (
          <Card style={styles.card}>
            <View style={styles.cardHeading}>
              <View style={styles.sectionIcon}><FilePlus2 size={16} color={theme.color.green} /></View>
              <View>
                <Text style={styles.sectionTitle}>Prescription access</Text>
                <Text style={styles.sectionHint}>A prescription can be added to this visit when the required permissions are granted.</Text>
              </View>
            </View>
            <Notice tone="info">{prescriptionAccessError}</Notice>
          </Card>
        ) : null}
        {canManagePrescriptionMaster ? (
          <AppButton
            variant="outline"
            onPress={() => router.push('/admin/prescriptions' as never)}
            icon={<FilePlus2 size={16} color={theme.color.ink} />}
          >
            Manage medicines & doses separately
          </AppButton>
        ) : null}

        <Card style={styles.card}>
          <View style={styles.cardHeading}>
            <View style={[styles.sectionIcon, styles.sectionIconGold]}><Text style={styles.rupee}>₹</Text></View>
            <View><Text style={styles.sectionTitle}>Visit bill</Text><Text style={styles.sectionHint}>The bill is created with the visit. Record payment afterward from the bill details.</Text></View>
          </View>
          <View style={[styles.twoFields, compact && styles.twoFieldsCompact]}>
            <View style={styles.fieldColumn}>
              <Field label="Bill amount (INR) · required" value={fee} onChangeText={setFee} placeholder="Enter bill amount" keyboardType="decimal-pad" editable={!savedVisit} />
            </View>
            <View style={styles.fieldColumn}>
              <Field label="Discount (INR)" value={discount} onChangeText={setDiscount} placeholder="0.00" keyboardType="decimal-pad" editable={!savedVisit} />
            </View>
          </View>
          <View style={styles.paymentPreview}>
            <View style={styles.paymentPreviewItem}>
              <Text style={styles.paymentPreviewLabel}>Bill total</Text>
              <Text style={styles.paymentPreviewAmount}>₹{netAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</Text>
            </View>
          </View>
        </Card>
        {prescriptionEditing ? (
          <View style={styles.savedActions}>
            <AppButton onPress={() => void savePrescriptionEdit()} disabled={busy}>
              {busy ? 'Saving prescription…' : 'Save prescription changes'}
            </AppButton>
            <AppButton
              variant="outline"
              onPress={() => {
                setPrescriptionDraftItems(savedPrescriptionItems);
                setPrescriptionNotes(savedPrescription?.notes ?? '');
                setDiagnosis(savedPrescription?.diagnosis ?? '');
                setPrescriptionEditing(false);
                setError(null);
              }}
              disabled={busy}
            >
              Cancel editing
            </AppButton>
          </View>
        ) : pendingPrescription ? (
          <AppButton onPress={() => void retryPrescriptionSave()} disabled={busy}>
            {busy ? 'Saving prescription…' : 'Retry prescription save'}
          </AppButton>
        ) : !savedVisit ? (
          <AppButton onPress={() => void saveRecord()} disabled={busy}>
            {busy ? 'Saving visit, bill & prescription…' : prescriptionDraftItems.length > 0 ? 'Create visit, bill & prescription' : 'Create visit & bill'}
          </AppButton>
        ) : null}
        <Text style={styles.footerNote}>Records are private to authorised clinical staff. Uploaded attachments are stored in a private bucket.</Text>
      </View>
    </StaffArea>
  );
}

const styles = StyleSheet.create({
  content: { gap: 16, paddingBottom: 40 },
  qrGenerator: { position: 'absolute', top: 0, left: -10000, width: 128, height: 128 },
  card: { padding: 16 },
  cardHeading: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 17 },
  sectionIcon: { width: 36, height: 36, borderRadius: 13, backgroundColor: theme.color.mint, alignItems: 'center', justifyContent: 'center' },
  sectionIconCoral: { backgroundColor: theme.color.coralSoft },
  sectionIconGold: { backgroundColor: theme.color.coralSoft },
  rupee: { color: theme.color.gold, fontSize: 17, fontWeight: '700' },
  paymentOptions: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  paymentOption: { borderWidth: 1, borderColor: theme.color.line, borderRadius: 17, paddingHorizontal: 13, paddingVertical: 9 },
  paymentOptionActive: { backgroundColor: theme.color.ink, borderColor: theme.color.ink },
  paymentOptionText: { color: theme.color.ink, fontSize: 13, fontWeight: '700' },
  paymentOptionTextActive: { color: theme.color.white },
  paymentPreview: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, padding: 12, marginBottom: 10, borderRadius: 12, backgroundColor: theme.color.paper },
  paymentPreviewItem: { flexGrow: 1, flexBasis: 90, gap: 4 },
  paymentPreviewLabel: { color: theme.color.muted, fontSize: 11, fontWeight: '700' },
  paymentPreviewAmount: { color: theme.color.ink, fontSize: 15, fontWeight: '800' },
  paymentPreviewReceived: { color: theme.color.green, fontSize: 15, fontWeight: '800' },
  paymentPreviewPending: { color: theme.color.coral, fontSize: 15, fontWeight: '800' },
  calculatedValue: { color: theme.color.green, fontSize: 12, fontWeight: '700', marginTop: -10, marginBottom: 10 },
  compactNoteField: { minHeight: 72, paddingVertical: 8 },
  sectionTitle: { color: theme.color.ink, fontSize: 16, fontWeight: '700' },
  sectionHint: { color: theme.color.muted, fontSize: 13, lineHeight: 19, marginTop: 4 },
  lookupRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  lookupField: { flex: 1 },
  patientMatch: { paddingVertical: 9, paddingHorizontal: 11, borderTopWidth: 1, borderColor: theme.color.line },
  patientMatchPhone: { color: theme.color.muted, fontSize: 13, marginTop: 3 },
  linkedPatient: { color: theme.color.green, fontSize: 14, fontWeight: '700', marginTop: 4 },
  twoFields: { flexDirection: 'row', gap: 12 },
  relative: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 10 },
  checkbox: { width: 21, height: 21, borderRadius: 6, borderWidth: 1, borderColor: theme.color.line, alignItems: 'center', justifyContent: 'center' },
  checkboxActive: { backgroundColor: theme.color.ink, borderColor: theme.color.ink },
  checkmark: { color: theme.color.white, fontSize: 14, fontWeight: '800' },
  relativeCopy: { flex: 1, gap: 3 },
  relativeTitle: { color: theme.color.ink, fontSize: 15, fontWeight: '700' },
  relativeHint: { color: theme.color.muted, fontSize: 13, lineHeight: 19 },
  fieldColumn: { flex: 1 },
  fieldLabel: { color: theme.color.ink, fontSize: 15, fontWeight: '700', marginBottom: 10 },
  twoFieldsCompact: { flexDirection: 'column', gap: 0 },
  dropdown: { marginBottom: 17, zIndex: 2 },
  dropdownButton: { minHeight: 48, borderWidth: 1, borderColor: theme.color.line, borderRadius: 13, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: theme.color.white },
  dropdownValue: { color: theme.color.ink, fontSize: 14, fontWeight: '600' },
  dropdownMenu: { marginTop: 5, borderWidth: 1, borderColor: theme.color.line, borderRadius: 13, backgroundColor: theme.color.white, overflow: 'hidden' },
  dropdownOption: { paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderColor: theme.color.line },
  clinicPicker: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 17 },
  clinicChip: { borderWidth: 1, borderColor: theme.color.line, borderRadius: 20, paddingHorizontal: 13, paddingVertical: 10 },
  clinicChipActive: { backgroundColor: theme.color.ink, borderColor: theme.color.ink },
  clinicChipText: { color: theme.color.ink, fontSize: 13, fontWeight: '600' },
  clinicChipTextActive: { color: theme.color.white },
  uploadBox: { minHeight: 150, borderWidth: 1, borderStyle: 'dashed', borderColor: theme.color.mintDark, borderRadius: 15, backgroundColor: theme.color.paper, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  uploadContent: { alignItems: 'center', padding: 20, gap: 7 },
  uploadIcon: { width: 41, height: 41, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.mint },
  uploadTitle: { color: theme.color.ink, fontSize: 14, fontWeight: '700' },
  uploadHint: { color: theme.color.muted, fontSize: 13, textAlign: 'center' },
  preview: { width: '100%', height: 180 },
  attachmentName: { color: theme.color.green, fontSize: 13, marginTop: 8 },
  savedCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: theme.color.mint, flexWrap: 'wrap' },
  savedIcon: { width: 34, height: 34, borderRadius: 12, backgroundColor: theme.color.mintDark, alignItems: 'center', justifyContent: 'center' },
  savedCopy: { flex: 1 },
  savedActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  savedTitle: { color: theme.color.ink, fontSize: 15, fontWeight: '700' },
  savedText: { color: theme.color.muted, fontSize: 13, lineHeight: 19, marginTop: 4 },
  footerNote: { color: theme.color.muted, fontSize: 13, textAlign: 'center' },
});

function calculateAge(dateOfBirth: string) {
  const birthIso = goaDateIso(dateOfBirth);
  const todayIso = goaDateIso(goaDateInput());
  if (!birthIso || !todayIso) return null;
  const [birthYear, birthMonth, birthDay] = birthIso.split('-').map(Number);
  const [currentYear, currentMonth, currentDay] = todayIso.split('-').map(Number);
  let age = currentYear - birthYear;
  if (currentMonth < birthMonth || (currentMonth === birthMonth && currentDay < birthDay)) age -= 1;
  return age >= 0 && age <= 130 ? age : null;
}

function calculateBmi(height: string, weight: string) {
  const heightCm = Number(height);
  const weightKg = Number(weight);
  if (
    !height.trim() || !weight.trim()
    || !Number.isFinite(heightCm) || !Number.isFinite(weightKg)
    || heightCm <= 0 || heightCm > 300 || weightKg <= 0 || weightKg > 700
  ) return null;
  return Math.round((weightKg / ((heightCm / 100) ** 2)) * 10) / 10;
}
