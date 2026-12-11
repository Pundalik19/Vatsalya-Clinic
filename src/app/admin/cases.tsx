import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { StaffArea } from '@/components/StaffArea';
import { AppButton, Card, Field, Notice } from '@/components/ui';
import { DateTimeField } from '@/components/DateTimeField';
import { ReportDateFilter, initialReportDateRange, isValidReportDateRange, reportRangeLabel, type ReportDateRange } from '@/components/ReportDateFilter';
import { caseCategories, type CaseCategory } from '@/constants/case-categories';
import { theme } from '@/constants/theme';
import { formatDateTimeDisplay, goaDateInput, goaNoonIso } from '@/lib/dates';
import { apiGet, apiPost } from '@/lib/api';

type CaseRow = {
  id: string;
  invoice_number: string | null;
  visited_at: string;
  chief_complaint: string;
  case_category: CaseCategory;
  case_type: string;
  patient_id: string;
  patient_code: string;
  full_name: string;
  phone: string | null;
  clinic_name: string;
  payment_status: 'pending' | 'paid' | null;
  revenue_id: string | null;
  balance_amount: number | null;
  amount_paid: number | null;
  payment_mode: 'cash' | 'online' | null;
  paid_at: string | null;
  payment_remarks: string | null;
};

type CasePaymentFilter = 'all' | 'pending' | 'paid' | 'cash' | 'online';

const caseCategoryFilters: { value: CaseCategory | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  ...caseCategories,
];

export default function CasesScreen() {
  const [category, setCategory] = useState<CaseCategory | 'all'>('all');
  const [dateRange, setDateRange] = useState<ReportDateRange>(initialReportDateRange);
  const [search, setSearch] = useState('');
  const [clinicFilter, setClinicFilter] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<CasePaymentFilter>('all');
  const [cases, setCases] = useState<CaseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedPayments, setSelectedPayments] = useState<Set<string>>(new Set());
  const [paymentMode, setPaymentMode] = useState<'cash' | 'online'>('cash');
  const [paymentDate, setPaymentDate] = useState(goaDateInput());
  const [paymentRemarks, setPaymentRemarks] = useState('');
  const [confirmingBulk, setConfirmingBulk] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [revertingCaseId, setRevertingCaseId] = useState<string | null>(null);
  const [revertRemarks, setRevertRemarks] = useState('');
  const [reverting, setReverting] = useState(false);

  const loadCases = useCallback(async () => {
    if (!isValidReportDateRange(dateRange)) {
      setLoading(false);
      setCases([]);
      setSelectedPayments(new Set());
      return;
    }
    setLoading(true);
    setError(null);
    setSelectedPayments(new Set());
    setConfirmingBulk(false);
    setRevertingCaseId(null);
    try {
      const { cases: rows } = await apiGet<{ cases: CaseRow[] }>('cases', {
        category,
        start_date: dateRange.startDate,
        end_date: dateRange.endDate,
      });
      setCases(rows);
      setSelectedPayments(new Set());
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load patient cases.');
    } finally {
      setLoading(false);
    }
  }, [category, dateRange]);

  useEffect(() => {
    const timer = setTimeout(() => { void loadCases(); }, 0);
    return () => clearTimeout(timer);
  }, [loadCases]);

  const updateSelectedPayments = async () => {
    const paymentAt = goaNoonIso(paymentDate);
    const ids = [...selectedPayments];
    if (ids.length === 0 || !paymentAt || paymentRemarks.trim().length < 3) {
      setError(ids.length === 0
        ? 'Select at least one pending case.'
        : !paymentAt ? 'Choose a valid payment date.' : 'Enter a short remark before confirming this payment.');
      return;
    }
    setUpdating(true);
    setError(null);
    try {
      await apiPost<{ updated: number }>('payment-bulk-settle', {
        revenue_ids: ids,
        payment_mode: paymentMode,
        payment_date: paymentAt,
        remarks: paymentRemarks.trim(),
      });
      setSelectedPayments(new Set());
      setPaymentRemarks('');
      setConfirmingBulk(false);
      await loadCases();
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Could not update the selected cases.');
    } finally {
      setUpdating(false);
    }
  };

  const revertPayment = async (item: CaseRow) => {
    if (!item.revenue_id || revertRemarks.trim().length < 3) {
      setError('Enter a short reason before reverting this payment.');
      return;
    }
    setReverting(true);
    setError(null);
    try {
      await apiPost('payment-revert', { remarks: revertRemarks.trim() }, { id: item.revenue_id });
      setRevertingCaseId(null);
      setRevertRemarks('');
      await loadCases();
    } catch (revertError) {
      setError(revertError instanceof Error ? revertError.message : 'Could not revert this payment.');
    } finally {
      setReverting(false);
    }
  };

  const pendingCases = cases.filter((item) => item.payment_status === 'pending' && item.revenue_id);
  const clinicNames = useMemo(
    () => [...new Set(cases.map((item) => item.clinic_name).filter(Boolean))].sort(),
    [cases],
  );
  const filteredCases = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    const queryDigits = query.replace(/\D/g, '');
    return cases.filter((item) => {
      if (clinicFilter && item.clinic_name !== clinicFilter) return false;
      if (paymentFilter === 'pending' && item.payment_status !== 'pending') return false;
      if (paymentFilter === 'paid' && item.payment_status !== 'paid') return false;
      if (paymentFilter === 'cash' && !(item.payment_status === 'paid' && item.payment_mode === 'cash')) return false;
      if (paymentFilter === 'online' && !(item.payment_status === 'paid' && item.payment_mode === 'online')) return false;
      if (!query) return true;
      const values = [
        item.invoice_number,
        item.patient_id,
        item.patient_code,
        item.full_name,
        item.phone,
        item.case_type,
        item.case_category,
        item.chief_complaint,
        item.clinic_name,
        item.payment_status,
        item.payment_mode,
        item.payment_remarks,
      ];
      return values.some((value) => {
        if (!value) return false;
        const normalized = value.toLocaleLowerCase();
        return normalized.includes(query)
          || (queryDigits.length >= 5 && value.replace(/\D/g, '').includes(queryDigits));
      });
    });
  }, [cases, clinicFilter, paymentFilter, search]);
  const selectedTotal = pendingCases
    .filter((item) => item.revenue_id && selectedPayments.has(item.revenue_id))
    .reduce((sum, item) => sum + Number(item.balance_amount ?? 0), 0);
  const togglePayment = (revenueId: string) => {
    setSelectedPayments((current) => {
      const next = new Set(current);
      if (next.has(revenueId)) next.delete(revenueId);
      else next.add(revenueId);
      return next;
    });
  };

  return (
    <StaffArea active="Cases" title="Patient cases by category">
      <View style={styles.content}>
        <ReportDateFilter value={dateRange} onChange={setDateRange} />
        <View style={styles.filters}>
          {caseCategoryFilters.map((item) => (
            <Pressable
              key={item.value}
              accessibilityRole="button"
              accessibilityState={{ selected: item.value === category }}
              onPress={() => setCategory(item.value)}
              style={[styles.filter, item.value === category && styles.filterActive]}
            >
              <Text style={[styles.filterText, item.value === category && styles.filterTextActive]}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
        <Field
          label="Search cases"
          placeholder="Patient name, patient ID, mobile, case or bill no."
          value={search}
          onChangeText={setSearch}
          autoCapitalize="none"
        />
        <View style={styles.filters}>
          {([
            { value: 'all', label: 'All payments' },
            { value: 'pending', label: 'Pending' },
            { value: 'paid', label: 'Paid' },
            { value: 'cash', label: 'Cash' },
            { value: 'online', label: 'Online' },
          ] as const).map((filter) => (
            <Pressable
              key={filter.value}
              accessibilityRole="button"
              accessibilityState={{ selected: paymentFilter === filter.value }}
              onPress={() => setPaymentFilter(filter.value)}
              style={[styles.filter, paymentFilter === filter.value && styles.filterActive]}
            >
              <Text style={[styles.filterText, paymentFilter === filter.value && styles.filterTextActive]}>{filter.label}</Text>
            </Pressable>
          ))}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: !clinicFilter }}
            onPress={() => setClinicFilter('')}
            style={[styles.filter, !clinicFilter && styles.filterActive]}
          >
            <Text style={[styles.filterText, !clinicFilter && styles.filterTextActive]}>All clinics</Text>
          </Pressable>
          {clinicNames.map((clinicName) => (
            <Pressable
              key={clinicName}
              accessibilityRole="button"
              accessibilityState={{ selected: clinicFilter === clinicName }}
              onPress={() => setClinicFilter(clinicName)}
              style={[styles.filter, clinicFilter === clinicName && styles.filterActive]}
            >
              <Text style={[styles.filterText, clinicFilter === clinicName && styles.filterTextActive]}>{clinicName}</Text>
            </Pressable>
          ))}
          <Text style={styles.count}>
            {loading ? 'Loading cases…' : `${filteredCases.length} of ${cases.length} cases · ${pendingCases.length} pending · ${reportRangeLabel(dateRange)}`}
          </Text>
        </View>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {pendingCases.length > 0 ? (
          <Card style={styles.bulkCard}>
            <Text style={styles.bulkTitle}>Update pending cases in bulk</Text>
            <Text style={styles.bulkHint}>Review the selected cases and enter a remark before confirming the payment update.</Text>
            <View style={styles.bulkControls}>
              <Pressable onPress={() => setPaymentMode('cash')} style={[styles.modeButton, paymentMode === 'cash' && styles.modeButtonActive]}>
                <Text style={[styles.modeText, paymentMode === 'cash' && styles.modeTextActive]}>Cash</Text>
              </Pressable>
              <Pressable onPress={() => setPaymentMode('online')} style={[styles.modeButton, paymentMode === 'online' && styles.modeButtonActive]}>
                <Text style={[styles.modeText, paymentMode === 'online' && styles.modeTextActive]}>Online</Text>
              </Pressable>
              <DateTimeField label="Payment date" mode="date" value={paymentDate} onChangeText={setPaymentDate} />
            </View>
            <Text style={styles.selectionSummary}>
              {selectedPayments.size} selected · ₹{selectedTotal.toLocaleString('en-IN')} outstanding
            </Text>
            <Field
              label="Payment remark"
              placeholder="For example: collected at clinic counter"
              value={paymentRemarks}
              onChangeText={setPaymentRemarks}
              maxLength={500}
              multiline
            />
            {confirmingBulk ? (
              <View style={styles.confirmPanel}>
                <Text style={styles.confirmTitle}>Confirm bulk payment update</Text>
                <Text style={styles.bulkHint}>
                  This will mark {selectedPayments.size} selected cases (₹{selectedTotal.toLocaleString('en-IN')}) as paid by {paymentMode}, dated {paymentDate}.
                </Text>
                <View style={styles.bulkControls}>
                  <AppButton compact onPress={() => void updateSelectedPayments()} disabled={updating || selectedPayments.size === 0 || paymentRemarks.trim().length < 3}>
                    {updating ? 'Updating payments…' : 'Confirm and mark paid'}
                  </AppButton>
                  <AppButton compact variant="outline" onPress={() => setConfirmingBulk(false)} disabled={updating}>Go back</AppButton>
                </View>
              </View>
            ) : (
              <AppButton compact onPress={() => setConfirmingBulk(true)} disabled={selectedPayments.size === 0}>
                Review {selectedPayments.size} selected payment{selectedPayments.size === 1 ? '' : 's'}
              </AppButton>
            )}
          </Card>
        ) : null}
        {loading ? <Text style={styles.status}>Loading cases…</Text> : null}
        {!loading && cases.length === 0 ? (
          <Card><Text style={styles.status}>No cases have been recorded in this date range.</Text></Card>
        ) : null}
        {!loading && cases.length > 0 && filteredCases.length === 0 ? (
          <Card><Text style={styles.status}>No cases match these search and filter options.</Text></Card>
        ) : null}
        {filteredCases.map((item, index) => (
          <Card key={item.id} style={styles.caseCard}>
            <View style={styles.caseHeader}>
              <Text style={styles.serialNumber}>{index + 1}</Text>
              {item.payment_status === 'pending' && item.revenue_id ? (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: selectedPayments.has(item.revenue_id) }}
                  onPress={() => togglePayment(item.revenue_id!)}
                  style={[styles.checkbox, selectedPayments.has(item.revenue_id) && styles.checkboxActive]}
                >
                  {selectedPayments.has(item.revenue_id) ? <Text style={styles.checkboxMark}>✓</Text> : null}
                </Pressable>
              ) : null}
              <View style={styles.caseDetails}>
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={`Open history for ${item.full_name}`}
                  onPress={() => router.push({ pathname: '/admin/patient/[id]', params: { id: item.patient_id } })}
                >
                  <Text style={styles.patientName}>{item.full_name}</Text>
                </Pressable>
                <Text style={styles.patientMeta}>{item.patient_code} · {item.phone ?? 'No mobile number'}</Text>
              </View>
              <Text style={styles.caseDate}>{formatDateTimeDisplay(item.visited_at)}</Text>
            </View>
            <Text style={styles.caseType}>
              {caseCategories.find((caseCategory) => caseCategory.value === item.case_category)?.label ?? item.case_category}
              {' · '}
              {item.case_type}
            </Text>
            {item.invoice_number ? (
              <View style={styles.billNumberBadge}>
                <Text style={styles.billNumberLabel}>BILL NO.</Text>
                <Text style={styles.billNumber}>{item.invoice_number}</Text>
              </View>
            ) : null}
            {item.chief_complaint ? <Text style={styles.complaint}>{item.chief_complaint}</Text> : null}
            <View style={styles.caseFooter}>
              <Text style={styles.clinic}>{item.clinic_name}</Text>
              {item.payment_status === 'pending' && item.revenue_id ? (
                <Text style={styles.paymentBalance}>
                  ₹{Number(item.balance_amount ?? 0).toLocaleString('en-IN')} due
                </Text>
              ) : null}
              <Text style={[styles.payment, item.payment_status === 'paid' && styles.paymentPaid]}>
                {item.payment_status ?? 'No payment entry'}
              </Text>
            </View>
            {item.payment_status === 'paid' ? (
              <View style={styles.paymentDetails}>
                <Text style={styles.paymentMeta}>
                  ₹{Number(item.amount_paid ?? 0).toLocaleString('en-IN')} · {item.payment_mode ?? 'Mode not recorded'}
                  {item.paid_at ? ` · ${formatDateTimeDisplay(item.paid_at)}` : ''}
                </Text>
                {item.payment_remarks ? <Text style={styles.paymentRemark}>Remark: {item.payment_remarks}</Text> : null}
                {item.revenue_id && revertingCaseId !== item.id ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setRevertingCaseId(item.id);
                      setRevertRemarks('');
                    }}
                    style={styles.revertLink}
                  >
                    <Text style={styles.revertLinkText}>Revert to pending</Text>
                  </Pressable>
                ) : null}
                {item.revenue_id && revertingCaseId === item.id ? (
                  <View style={styles.confirmPanel}>
                    <Text style={styles.confirmTitle}>Revert this payment?</Text>
                    <Text style={styles.bulkHint}>The paid amount will be cleared and restored as an outstanding balance. Enter a reason for the audit trail.</Text>
                    <Field
                      label="Reason for reverting"
                      placeholder="For example: payment was recorded against the wrong case"
                      value={revertRemarks}
                      onChangeText={setRevertRemarks}
                      maxLength={500}
                      multiline
                    />
                    <View style={styles.bulkControls}>
                      <AppButton compact onPress={() => void revertPayment(item)} disabled={reverting || revertRemarks.trim().length < 3}>
                        {reverting ? 'Reverting…' : 'Confirm revert'}
                      </AppButton>
                      <AppButton compact variant="outline" onPress={() => setRevertingCaseId(null)} disabled={reverting}>Cancel</AppButton>
                    </View>
                  </View>
                ) : null}
              </View>
            ) : item.payment_remarks ? (
              <Text style={styles.paymentRemark}>Remark: {item.payment_remarks}</Text>
            ) : null}
          </Card>
        ))}
      </View>
    </StaffArea>
  );
}

const styles = StyleSheet.create({
  content: { gap: 10, paddingBottom: 24 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 4 },
  count: { alignSelf: 'center', color: theme.color.muted, fontSize: 12, marginLeft: 'auto' },
  billNumberBadge: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 10, paddingVertical: 6, borderRadius: theme.radius.pill, backgroundColor: theme.color.mint },
  billNumberLabel: { color: theme.color.green, fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  billNumber: { color: theme.color.ink, fontSize: 12, fontWeight: '800' },
  bulkCard: { gap: 10, padding: 17 },
  bulkTitle: { color: theme.color.ink, fontSize: 16, fontWeight: '800' },
  bulkHint: { color: theme.color.muted, fontSize: 12, lineHeight: 18 },
  selectionSummary: { color: theme.color.ink, fontSize: 13, fontWeight: '800' },
  confirmPanel: { gap: 9, padding: 13, borderRadius: 13, borderWidth: 1, borderColor: theme.color.gold, backgroundColor: theme.color.paper },
  confirmTitle: { color: theme.color.ink, fontSize: 14, fontWeight: '800' },
  bulkControls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  modeButton: { paddingHorizontal: 13, paddingVertical: 9, borderRadius: 18, borderWidth: 1, borderColor: theme.color.line },
  modeButtonActive: { backgroundColor: theme.color.ink, borderColor: theme.color.ink },
  modeText: { color: theme.color.ink, fontSize: 12, fontWeight: '700' },
  modeTextActive: { color: theme.color.white },
  filter: { paddingHorizontal: 15, paddingVertical: 10, borderWidth: 1, borderColor: theme.color.line, borderRadius: theme.radius.pill, backgroundColor: theme.color.white },
  filterActive: { backgroundColor: theme.color.ink, borderColor: theme.color.ink },
  filterText: { color: theme.color.ink, fontSize: 13, fontWeight: '700' },
  filterTextActive: { color: theme.color.white },
  status: { color: theme.color.muted, fontSize: 14, paddingVertical: 12 },
  caseCard: { gap: 8, padding: 14 },
  caseHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
  serialNumber: { width: 23, color: theme.color.muted, fontSize: 12, fontWeight: '700', textAlign: 'center', marginTop: 2 },
  checkbox: { width: 22, height: 22, borderWidth: 1, borderColor: theme.color.green, borderRadius: 6, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  checkboxActive: { backgroundColor: theme.color.green },
  checkboxMark: { color: theme.color.white, fontSize: 14, fontWeight: '800' },
  caseDetails: { flex: 1, gap: 4 },
  patientName: { color: theme.color.ink, fontSize: 16, fontWeight: '700' },
  patientMeta: { color: theme.color.muted, fontSize: 12 },
  caseDate: { color: theme.color.muted, fontSize: 12, textAlign: 'right' },
  caseType: { color: theme.color.green, fontSize: 14, fontWeight: '800' },
  complaint: { color: theme.color.inkSoft, fontSize: 13, lineHeight: 19 },
  caseFooter: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, borderTopWidth: 1, borderColor: theme.color.line, paddingTop: 9 },
  clinic: { color: theme.color.muted, fontSize: 12, flex: 1 },
  payment: { color: theme.color.coral, fontSize: 12, fontWeight: '800', textTransform: 'uppercase' },
  paymentBalance: { color: theme.color.coral, fontSize: 12, fontWeight: '700' },
  paymentPaid: { color: theme.color.green },
  paymentDetails: { gap: 7 },
  paymentMeta: { color: theme.color.inkSoft, fontSize: 12 },
  paymentRemark: { color: theme.color.muted, fontSize: 12, lineHeight: 18 },
  revertLink: { alignSelf: 'flex-start', paddingVertical: 6 },
  revertLinkText: { color: theme.color.coral, fontSize: 12, fontWeight: '800' },
});
