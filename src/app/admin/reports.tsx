import { router } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Animated, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { ArrowRight, Banknote, ChevronDown, ChevronUp, Clock3, CreditCard, X } from 'lucide-react-native';
import { RevenueChart, type RevenueSlice } from '@/components/RevenueChart';
import { IncomeBarChart, type IncomeClinic } from '@/components/IncomeBarChart';
import { StaffArea } from '@/components/StaffArea';
import { AppButton, Card, Field, Notice } from '@/components/ui';
import { clinicBrand } from '@/constants/clinic-brand';
import { DateTimeField } from '@/components/DateTimeField';
import { initialReportDateRange, isValidReportDateRange, ReportDateFilter, reportRangeLabel, type ReportDateRange } from '@/components/ReportDateFilter';
import { theme } from '@/constants/theme';
import { useAutoRefresh } from '@/hooks/useAutoRefresh';
import { exportCsv } from '@/lib/export-csv';
import { formatDateDisplay, formatDateTimeDisplay, goaDateInput, goaDateIso, goaNoonIso } from '@/lib/dates';
import { apiGet, apiPatch } from '@/lib/api';
import { getAppointmentServiceLabel } from '@/constants/appointment-services';

const chartColors = [theme.color.green, theme.color.coral, theme.color.gold, theme.color.inkSoft, '#7774BB', '#9555A5', theme.color.navy];

type RevenueEntry = {
  id: string;
  invoice_number: string;
  amount: number;
  gross_amount: number;
  discount_amount: number;
  amount_paid: number;
  balance_amount: number;
  doctor_percentage: number;
  doctor_share: number;
  description: string;
  created_at: string;
  visited_at: string | null;
  payment_status: 'pending' | 'paid';
  payment_mode: 'cash' | 'online' | null;
  paid_at: string | null;
  payment_remarks: string | null;
  patient_name: string | null;
  patient_code: string | null;
  patient_phone: string | null;
  clinics: { id: string; name: string } | null;
};

type Expense = {
  id: string;
  category: string;
  description: string;
  amount: number;
  spent_at: string;
  clinics: { id: string; name: string } | null;
};

type OtherIncomeEntry = {
  id: string;
  source: string;
  description: string;
  amount: number;
  received_at: string;
};

type DoctorAppointmentReport = {
  doctor_user_id: string | null;
  doctor_name: string;
  specialty: string | null;
  appointment_count: number;
  completed_count: number;
  cancelled_count: number;
};

type ServiceAppointmentReport = {
  service_type: string;
  specialty: string | null;
  appointment_count: number;
  completed_count: number;
  cancelled_count: number;
};

type AppointmentReports = {
  by_doctor: DoctorAppointmentReport[];
  by_service: ServiceAppointmentReport[];
};

type RevenueMetricMode = 'all' | 'patient-fees' | 'expenses' | 'pending' | 'doctor-share' | 'discounts';

type RevenueMetricDetail = {
  id: string;
  kind: 'patient' | 'other-income' | 'expense';
  title: string;
  subtitle: string;
  amount: number;
  dateOrder: number;
  recordId?: string;
};

function matchesRevenueSearch(entry: RevenueEntry, search: string) {
  const query = search.trim().toLocaleLowerCase();
  if (!query) return true;
  const digits = query.replace(/\D/g, '');
  const values = [
    entry.invoice_number,
    entry.patient_name,
    entry.patient_code,
    entry.patient_phone,
    entry.description,
    entry.clinics?.name,
    entry.payment_remarks,
  ];
  return values.some((value) => {
    if (!value) return false;
    return value.toLocaleLowerCase().includes(query)
      || (digits.length >= 5 && value.replace(/\D/g, '').includes(digits));
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function isAmount(value: unknown): value is number | string {
  return (typeof value === 'number' || typeof value === 'string') && Number.isFinite(Number(value));
}

function isClinic(value: unknown): boolean {
  return value === null
    || (isRecord(value) && typeof value.id === 'string' && typeof value.name === 'string');
}

function isRevenueEntry(value: unknown): value is RevenueEntry {
  if (!isRecord(value)) return false;
  const entry = value;
  return typeof entry.id === 'string'
    && typeof entry.invoice_number === 'string'
    && isAmount(entry.amount)
    && isAmount(entry.gross_amount)
    && isAmount(entry.discount_amount)
    && isAmount(entry.amount_paid)
    && isAmount(entry.balance_amount)
    && isAmount(entry.doctor_percentage)
    && isAmount(entry.doctor_share)
    && typeof entry.description === 'string'
    && typeof entry.created_at === 'string'
    && (entry.visited_at === null || typeof entry.visited_at === 'string')
    && (entry.payment_status === 'pending' || entry.payment_status === 'paid')
    && (entry.paid_at === null || typeof entry.paid_at === 'string')
    && (entry.payment_mode === null || entry.payment_mode === 'cash' || entry.payment_mode === 'online')
    && (entry.payment_remarks === null || typeof entry.payment_remarks === 'string')
    && isClinic(entry.clinics);
}

function isExpense(value: unknown): value is Expense {
  if (!isRecord(value)) return false;
  const expense = value;
  return typeof expense.id === 'string'
    && typeof expense.spent_at === 'string'
    && typeof expense.category === 'string'
    && typeof expense.description === 'string'
    && isAmount(expense.amount)
    && isClinic(expense.clinics);
}

function isOtherIncomeEntry(value: unknown): value is OtherIncomeEntry {
  if (!isRecord(value)) return false;
  return typeof value.id === 'string'
    && typeof value.source === 'string'
    && typeof value.description === 'string'
    && isAmount(value.amount)
    && typeof value.received_at === 'string';
}

function isCount(value: unknown): value is number | string {
  return isAmount(value) && Number(value) >= 0;
}

function isDoctorAppointmentReport(value: unknown): value is DoctorAppointmentReport {
  return isRecord(value)
    && (value.doctor_user_id === null || typeof value.doctor_user_id === 'string')
    && typeof value.doctor_name === 'string'
    && (value.specialty === null || typeof value.specialty === 'string')
    && isCount(value.appointment_count)
    && isCount(value.completed_count)
    && isCount(value.cancelled_count);
}

function isServiceAppointmentReport(value: unknown): value is ServiceAppointmentReport {
  return isRecord(value)
    && typeof value.service_type === 'string'
    && (value.specialty === null || typeof value.specialty === 'string')
    && isCount(value.appointment_count)
    && isCount(value.completed_count)
    && isCount(value.cancelled_count);
}

export default function ReportsScreen() {
  const { width } = useWindowDimensions();
  const compact = width < 820;
  const inlinePaymentFields = width >= 640;
  const [entries, setEntries] = useState<RevenueEntry[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [otherIncomeEntries, setOtherIncomeEntries] = useState<OtherIncomeEntry[]>([]);
  const [appointmentReports, setAppointmentReports] = useState<AppointmentReports>({ by_doctor: [], by_service: [] });
  const [dateRange, setDateRange] = useState<ReportDateRange>(initialReportDateRange);
  const [visibleBillCount, setVisibleBillCount] = useState(12);
  const [revenueTab, setRevenueTab] = useState<'all' | 'pending' | 'paid'>('all');
  const [paymentSearch, setPaymentSearch] = useState('');
  const [paymentClinicFilter, setPaymentClinicFilter] = useState('');
  const [registerSearch, setRegisterSearch] = useState('');
  const [registerClinicFilter, setRegisterClinicFilter] = useState('');
  const [settlementId, setSettlementId] = useState<string | null>(null);
  const [settlementAmount, setSettlementAmount] = useState('');
  const [settlementDate, setSettlementDate] = useState(goaDateInput());
  const [settlementMode, setSettlementMode] = useState<'cash' | 'online'>('cash');
  const [settlementRemarks, setSettlementRemarks] = useState('');
  const [paymentDetailsMode, setPaymentDetailsMode] = useState<'cash' | 'online' | 'pending' | null>(null);
  const [revenueMetricMode, setRevenueMetricMode] = useState<RevenueMetricMode | null>(null);
  const [visibleMetricDetailCount, setVisibleMetricDetailCount] = useState(12);
  const [settling, setSettling] = useState(false);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestSequence = useRef(0);

  const loadRevenue = useCallback(async (background = false) => {
    const requestId = ++requestSequence.current;
    if (!isValidReportDateRange(dateRange)) {
      if (requestId === requestSequence.current) setLoading(false);
      return;
    }
    if (!background) setLoading(true);
    setError(null);
    try {
      const response = await apiGet<unknown>('mt-clinic-reports', {
        start_date: dateRange.startDate,
        end_date: dateRange.endDate,
      });
      if (!isRecord(response)
        || !Array.isArray(response.entries)
        || !response.entries.every(isRevenueEntry)
        || !Array.isArray(response.expenses)
        || !response.expenses.every(isExpense)
        || !Array.isArray(response.other_income)
        || !response.other_income.every(isOtherIncomeEntry)
        || !isRecord(response.appointment_reports)
        || !Array.isArray(response.appointment_reports.by_doctor)
        || !response.appointment_reports.by_doctor.every(isDoctorAppointmentReport)
        || !Array.isArray(response.appointment_reports.by_service)
        || !response.appointment_reports.by_service.every(isServiceAppointmentReport)) {
        throw new Error('The tenant-scoped reports response is incomplete. Deploy the matching backend API.');
      }
      const data = response.entries;
      const expenseRows = response.expenses;
      const otherIncomeRows = response.other_income;
      if (requestId === requestSequence.current) {
        setEntries(data);
        setExpenses(expenseRows);
        setOtherIncomeEntries(otherIncomeRows);
        setAppointmentReports(response.appointment_reports as AppointmentReports);
      }
    } catch (loadError) {
      if (requestId === requestSequence.current) {
        setError(loadError instanceof Error ? loadError.message : 'Could not load revenue reports.');
      }
    } finally {
      if (requestId === requestSequence.current) setLoading(false);
    }
  }, [dateRange]);

  useAutoRefresh(loadRevenue, true);

  const filtered = useMemo(() => {
    return entries.filter((entry) => {
      if (!entry.paid_at) return false;
      const date = goaDateIso(formatDateDisplay(entry.paid_at));
      return date !== null && date >= dateRange.startDate && date <= dateRange.endDate;
    });
  }, [dateRange, entries]);

  const filteredExpenses = useMemo(() => {
    return expenses.filter((entry) => {
      const date = goaDateIso(formatDateDisplay(entry.spent_at));
      return date !== null && date >= dateRange.startDate && date <= dateRange.endDate;
    });
  }, [dateRange, expenses]);

  const filteredOtherIncome = useMemo(() => {
    return otherIncomeEntries.filter((entry) => {
      const date = goaDateIso(formatDateDisplay(entry.received_at));
      return date !== null && date >= dateRange.startDate && date <= dateRange.endDate;
    });
  }, [dateRange, otherIncomeEntries]);

  const paidFiltered = useMemo(
    () => filtered.filter((entry) => Number(entry.amount_paid ?? (entry.payment_status === 'paid' ? entry.amount : 0)) > 0),
    [filtered],
  );
  const pendingEntries = useMemo(
    () => entries.filter((entry) => entry.payment_status === 'pending'),
    [entries],
  );
  const totals = useMemo(() => {
    const pending = pendingEntries.reduce((sum, entry) => sum + Number(entry.balance_amount ?? entry.amount), 0);
    const patientCollected = paidFiltered.reduce((sum, entry) => sum + Number(entry.amount_paid ?? entry.amount), 0);
    const otherIncome = filteredOtherIncome.reduce((sum, entry) => sum + Number(entry.amount), 0);
    const collected = patientCollected + otherIncome;
    const periodExpenses = filteredExpenses.reduce((sum, entry) => sum + Number(entry.amount), 0);
    const discounts = paidFiltered.reduce((sum, entry) => sum + Number(entry.discount_amount ?? 0), 0);
    const doctorShare = paidFiltered.reduce((sum, entry) => sum + Number(entry.doctor_share ?? 0), 0);
    const cash = paidFiltered.filter((entry) => entry.payment_mode === 'cash')
      .reduce((sum, entry) => sum + Number(entry.amount_paid ?? entry.amount), 0);
    const online = paidFiltered.filter((entry) => entry.payment_mode === 'online')
      .reduce((sum, entry) => sum + Number(entry.amount_paid ?? entry.amount), 0);
    const cashCases = paidFiltered.filter((entry) => entry.payment_mode === 'cash').length;
    const onlineCases = paidFiltered.filter((entry) => entry.payment_mode === 'online').length;
    return { collected, patientCollected, otherIncome, periodExpenses, pending, pendingCases: pendingEntries.length, discounts, doctorShare, cash, online, cashCases, onlineCases };
  }, [filteredExpenses, filteredOtherIncome, paidFiltered, pendingEntries]);
  const revenueMetricDetails = useMemo<RevenueMetricDetail[]>(() => {
    if (!revenueMetricMode) return [];
    if (revenueMetricMode === 'expenses') {
      return filteredExpenses.map((entry) => ({
        id: entry.id,
        kind: 'expense' as const,
        title: entry.category,
        subtitle: `${entry.description} · ${entry.clinics?.name ?? 'Practice-wide'} · ${formatDateTimeDisplay(entry.spent_at)}`,
        amount: Number(entry.amount),
        dateOrder: new Date(entry.spent_at).getTime(),
      })).sort((a, b) => b.dateOrder - a.dateOrder);
    }

    const patientRows = (revenueMetricMode === 'pending'
      ? pendingEntries
      : revenueMetricMode === 'doctor-share'
        ? paidFiltered.filter((entry) => Number(entry.doctor_share) > 0)
        : revenueMetricMode === 'discounts'
          ? paidFiltered.filter((entry) => Number(entry.discount_amount) > 0)
          : paidFiltered)
      .map((entry) => {
        const date = entry.payment_status === 'pending' ? entry.created_at : entry.paid_at ?? entry.created_at;
        const amount = revenueMetricMode === 'pending'
          ? Number(entry.balance_amount ?? entry.amount)
          : revenueMetricMode === 'doctor-share'
            ? Number(entry.doctor_share)
            : revenueMetricMode === 'discounts'
              ? Number(entry.discount_amount)
              : Number(entry.amount_paid ?? entry.amount);
        return {
          id: entry.id,
          kind: 'patient' as const,
          title: entry.patient_name ?? 'Patient not linked',
          subtitle: `${entry.patient_code ? `${entry.patient_code} · ` : ''}${entry.invoice_number} · ${entry.description} · ${formatDateTimeDisplay(date)}`,
          amount,
          dateOrder: new Date(date).getTime(),
          recordId: entry.id,
        };
      });
    const otherIncomeRows = revenueMetricMode === 'all'
      ? filteredOtherIncome.map((entry) => ({
        id: entry.id,
        kind: 'other-income' as const,
        title: entry.source,
        subtitle: `${entry.description ? `${entry.description} · ` : ''}${formatDateTimeDisplay(entry.received_at)}`,
        amount: Number(entry.amount),
        dateOrder: new Date(entry.received_at).getTime(),
      }))
      : [];
    return [...patientRows, ...otherIncomeRows].sort((a, b) => b.dateOrder - a.dateOrder);
  }, [filteredExpenses, filteredOtherIncome, paidFiltered, pendingEntries, revenueMetricMode]);
  const revenueMetricDetailTitle = revenueMetricMode === 'all'
    ? 'All collected revenue entries'
    : revenueMetricMode === 'patient-fees'
      ? 'Patient fee entries'
      : revenueMetricMode === 'expenses'
        ? 'Practice expense entries'
        : revenueMetricMode === 'pending'
          ? 'Outstanding patient payments'
          : revenueMetricMode === 'doctor-share'
            ? 'Patient entries with doctor share'
            : 'Patient entries with discounts';
  const revenueMetricDetailTotal = revenueMetricDetails.reduce((sum, entry) => sum + entry.amount, 0);
  const toggleRevenueMetric = (mode: RevenueMetricMode) => {
    setVisibleMetricDetailCount(12);
    setRevenueMetricMode((current) => current === mode ? null : mode);
  };
  const clinicNames = useMemo(
    () => [...new Set(entries.map((entry) => entry.clinics?.name).filter((name): name is string => Boolean(name)))].sort(),
    [entries],
  );
  const revenueRows = useMemo(() => {
    const rows = revenueTab === 'pending'
      ? pendingEntries
      : revenueTab === 'paid'
        ? filtered.filter((entry) => entry.payment_status === 'paid')
        : [...pendingEntries, ...filtered.filter((entry) => entry.payment_status === 'paid')];
    return rows.filter((entry) =>
      (!registerClinicFilter || entry.clinics?.name === registerClinicFilter)
      && matchesRevenueSearch(entry, registerSearch));
  }, [filtered, pendingEntries, registerClinicFilter, registerSearch, revenueTab]);

  const settlePayment = async (entry: RevenueEntry) => {
    const amount = Number(settlementAmount);
    const paidAt = `${settlementDate} 12:00:00`;
    const validPaymentDate = goaNoonIso(settlementDate);
    if (
      !settlementAmount.trim()
      || !Number.isFinite(amount)
      || amount <= 0
      || amount > Number(entry.balance_amount)
      || !validPaymentDate
    ) {
      setError('Enter a positive amount no greater than the outstanding balance and a valid payment date.');
      return;
    }
    setSettling(true);
    setError(null);
    try {
      await apiPatch('mt-module', {
        amount_paid: Number(entry.amount_paid) + amount,
        paid_at: paidAt,
        payment_mode: settlementMode,
        payment_remarks: settlementRemarks.trim(),
      }, { module: 'revenue', id: entry.id });
      setSettlementId(null);
      setSettlementAmount('');
      setSettlementRemarks('');
      setSettlementDate(goaDateInput());
      await loadRevenue(true);
    } catch (settleError) {
      setError(settleError instanceof Error ? settleError.message : 'Could not mark this payment as paid.');
    } finally {
      setSettling(false);
    }
  };

  const byClinic = useMemo<RevenueSlice[]>(() => {
    const sums = new Map<string, { name: string; amount: number }>();
    paidFiltered.forEach((entry) => {
      const name = entry.clinics?.name ?? 'Other';
      const existing = sums.get(name) ?? { name, amount: 0 };
      existing.amount += Number(entry.amount_paid ?? entry.amount);
      sums.set(name, existing);
    });
    if (totals.otherIncome > 0) {
      sums.set('Other practice income', { name: 'Other practice income', amount: totals.otherIncome });
    }
    return Array.from(sums.values())
      .sort((a, b) => b.amount - a.amount)
      .map((item, index) => ({ ...item, color: chartColors[index % chartColors.length] }));
  }, [paidFiltered, totals.otherIncome]);

  const byClinicIncome = useMemo<IncomeClinic[]>(() => {
    const sums = new Map<string, IncomeClinic>();
    paidFiltered.forEach((entry) => {
      const name = entry.clinics?.name ?? 'Other';
      const item = sums.get(name) ?? { name, revenue: 0, expenses: 0 };
      item.revenue += Number(entry.amount_paid ?? entry.amount);
      sums.set(name, item);
    });
    if (totals.otherIncome > 0) {
      sums.set('Other practice income', { name: 'Other practice income', revenue: totals.otherIncome, expenses: 0 });
    }
    const practiceExpenseTotal = filteredExpenses.reduce((sum, expense) => sum + Number(expense.amount), 0);
    if (practiceExpenseTotal > 0) {
      sums.set('Practice-wide expenses', { name: 'Practice-wide expenses', revenue: 0, expenses: practiceExpenseTotal });
    }
    return Array.from(sums.values()).sort((a, b) => b.revenue - a.revenue);
  }, [filteredExpenses, paidFiltered, totals.otherIncome]);

  const paymentDetailRows = useMemo(() => paymentDetailsMode
    ? (paymentDetailsMode === 'pending'
      ? pendingEntries
      : paidFiltered.filter((entry) => entry.payment_mode === paymentDetailsMode))
      .filter((entry) =>
        (!paymentClinicFilter || entry.clinics?.name === paymentClinicFilter)
        && matchesRevenueSearch(entry, paymentSearch))
    : [], [paidFiltered, paymentClinicFilter, paymentDetailsMode, paymentSearch, pendingEntries]);
  const paymentDetailTotal = paymentDetailRows.reduce(
    (sum, entry) => sum + Number(paymentDetailsMode === 'pending' ? entry.balance_amount ?? entry.amount : entry.amount_paid ?? entry.amount),
    0,
  );

  const exportReport = async (kind: 'transactions' | 'clinics' | 'appointments') => {
    setExporting(true);
    setError(null);
    try {
      const periodName = `${dateRange.startDate}-to-${dateRange.endDate}`;
      const stamp = new Date().toISOString().slice(0, 10);
      if (kind === 'appointments') {
        const specialtyLabel = (value: string | null) => clinicBrand.appointmentSpecialties
          .find(({ value: specialty }) => specialty === value)?.label ?? value ?? 'Not assigned';
        const rows: (string | number)[][] = [
          [`${clinicBrand.tenantName} appointment activity`, periodName, `Generated ${formatDateTimeDisplay(new Date())}`],
          [],
          ['Group', 'Doctor / service', 'Specialty', 'Appointments', 'Completed', 'Cancelled'],
          ...appointmentReports.by_doctor.map((item) => [
            'Doctor',
            item.doctor_name,
            specialtyLabel(item.specialty),
            Number(item.appointment_count),
            Number(item.completed_count),
            Number(item.cancelled_count),
          ]),
          ...appointmentReports.by_service.map((item) => [
            'Service',
            getAppointmentServiceLabel(item.service_type),
            specialtyLabel(item.specialty),
            Number(item.appointment_count),
            Number(item.completed_count),
            Number(item.cancelled_count),
          ]),
        ];
        await exportCsv(`${clinicBrand.appSlug}-appointments-${periodName}-${stamp}.csv`, rows);
      } else if (kind === 'clinics') {
        const rows: (string | number)[][] = [
          [`${clinicBrand.tenantName} summary`, periodName, `Generated ${formatDateTimeDisplay(new Date())}`],
          [],
          ['Clinic', 'Collected revenue (INR)', 'Expenses (INR)', 'Net income (INR)'],
          ...byClinicIncome.map((clinic) => [
            clinic.name,
            clinic.revenue,
            clinic.expenses,
            clinic.revenue - clinic.expenses,
          ]),
          ['Total practice', byClinicIncome.reduce((sum, clinic) => sum + clinic.revenue, 0), totals.periodExpenses, byClinicIncome.reduce((sum, clinic) => sum + clinic.revenue - clinic.expenses, 0)],
        ];
        await exportCsv(`${clinicBrand.appSlug}-summary-${periodName}-${stamp}.csv`, rows);
      } else {
        const rows: (string | number)[][] = [
          [`${clinicBrand.appName} revenue and expense report`, periodName, `Generated ${formatDateTimeDisplay(new Date())}`],
          [],
          ['Entry type', 'Visit / expense date & time', 'Payment date & time', 'Clinic', 'Reference / category', 'Description', 'Gross (INR)', 'Discount (INR)', 'Net payable (INR)', 'Collected (INR)', 'Balance (INR)', 'Status', 'Payment mode', 'Remarks'],
          ...filtered.map((entry) => [
            'Revenue',
            formatDateTimeDisplay(entry.visited_at ?? entry.created_at),
            formatDateTimeDisplay(entry.paid_at),
            entry.clinics?.name ?? 'Other',
            entry.invoice_number,
            entry.description,
            Number(entry.gross_amount),
            Number(entry.discount_amount),
            Number(entry.amount),
            Number(entry.amount_paid),
            Number(entry.balance_amount),
            entry.payment_status,
            entry.payment_mode ?? '',
            entry.payment_remarks ?? '',
          ]),
          ...filteredExpenses.map((expense) => [
            'Expense',
            formatDateTimeDisplay(expense.spent_at),
            '',
            expense.clinics?.name ?? 'Other',
            'Expense',
            '',
            0,
            0,
            0,
            -Number(expense.amount),
            0,
            expense.category,
            '',
            '',
          ]),
          ...filteredOtherIncome.map((income) => [
            'Other income',
            formatDateTimeDisplay(income.received_at),
            '',
            'Practice-wide',
            income.source,
            income.description,
            0,
            0,
            Number(income.amount),
            Number(income.amount),
            0,
            'Received',
            '',
            '',
          ]),
        ];
        await exportCsv(`${clinicBrand.appSlug}-transactions-${periodName}-${stamp}.csv`, rows);
      }
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : 'Could not export this report.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <StaffArea active="Reports" title="Clinic reports">
      <View style={styles.content}>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Card style={styles.exportCard}>
          <View style={styles.exportCopy}>
            <Text style={styles.chartTitle}>Export reports for Excel</Text>
            <Text style={styles.chartSubtitle}>Download spreadsheet-ready CSV files for {reportRangeLabel(dateRange).toLowerCase()}.</Text>
          </View>
          <View style={styles.exportActions}>
            <Pressable accessibilityRole="button" disabled={exporting || loading} onPress={() => void exportReport('clinics')} style={[styles.exportButton, (exporting || loading) && styles.exportButtonDisabled]}>
              <Text style={styles.exportButtonText}>{exporting ? 'Preparing…' : 'Clinic summary CSV'}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={exporting || loading} onPress={() => void exportReport('appointments')} style={[styles.exportButton, (exporting || loading) && styles.exportButtonDisabled]}>
              <Text style={styles.exportButtonText}>Doctor & service CSV</Text>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={exporting || loading} onPress={() => void exportReport('transactions')} style={[styles.exportButton, styles.exportButtonSecondary, (exporting || loading) && styles.exportButtonDisabled]}>
              <Text style={[styles.exportButtonText, styles.exportButtonTextSecondary]}>Revenue & expense CSV</Text>
            </Pressable>
          </View>
        </Card>
        <ReportDateFilter value={dateRange} onChange={(range) => {
          setVisibleBillCount(12);
          setDateRange(range);
        }} />
        <View style={[styles.appointmentReports, compact && styles.appointmentReportsCompact]}>
          <Card style={styles.appointmentReportCard}>
            <Text style={styles.chartTitle}>Appointments by doctor</Text>
            <Text style={styles.chartSubtitle}>{reportRangeLabel(dateRange)} · all appointment statuses</Text>
            {appointmentReports.by_doctor.map((item) => {
              const specialty = clinicBrand.appointmentSpecialties.find(({ value }) => value === item.specialty)?.label
                ?? item.specialty
                ?? 'Specialty not assigned';
              return (
                <View key={`${item.doctor_user_id ?? 'unassigned'}-${item.specialty ?? 'none'}`} style={styles.appointmentReportRow}>
                  <View style={styles.appointmentReportCopy}>
                    <Text style={styles.appointmentReportTitle}>{item.doctor_name}</Text>
                    <Text style={styles.appointmentReportMeta}>{specialty}</Text>
                  </View>
                  <View style={styles.appointmentReportCounts}>
                    <Text style={styles.appointmentReportTotal}>{Number(item.appointment_count)}</Text>
                    <Text style={styles.appointmentReportMeta}>visits</Text>
                  </View>
                  <Text style={styles.appointmentReportMeta}>
                    {Number(item.completed_count)} completed · {Number(item.cancelled_count)} cancelled
                  </Text>
                </View>
              );
            })}
            {!loading && appointmentReports.by_doctor.length === 0 ? (
              <Text style={styles.empty}>No appointments for this period.</Text>
            ) : null}
          </Card>
          <Card style={styles.appointmentReportCard}>
            <Text style={styles.chartTitle}>Appointments by service</Text>
            <Text style={styles.chartSubtitle}>{reportRangeLabel(dateRange)} · all appointment statuses</Text>
            {appointmentReports.by_service.map((item) => {
              const specialty = clinicBrand.appointmentSpecialties.find(({ value }) => value === item.specialty)?.label
                ?? item.specialty
                ?? 'Specialty not assigned';
              return (
                <View key={`${item.service_type}-${item.specialty ?? 'none'}`} style={styles.appointmentReportRow}>
                  <View style={styles.appointmentReportCopy}>
                    <Text style={styles.appointmentReportTitle}>{getAppointmentServiceLabel(item.service_type)}</Text>
                    <Text style={styles.appointmentReportMeta}>{specialty}</Text>
                  </View>
                  <View style={styles.appointmentReportCounts}>
                    <Text style={styles.appointmentReportTotal}>{Number(item.appointment_count)}</Text>
                    <Text style={styles.appointmentReportMeta}>visits</Text>
                  </View>
                  <Text style={styles.appointmentReportMeta}>
                    {Number(item.completed_count)} completed · {Number(item.cancelled_count)} cancelled
                  </Text>
                </View>
              );
            })}
            {!loading && appointmentReports.by_service.length === 0 ? (
              <Text style={styles.empty}>No appointments for this period.</Text>
            ) : null}
          </Card>
        </View>
        <View style={styles.metrics}>
          <RevenueMetric title={`Collected · ${reportRangeLabel(dateRange)}`} amount={totals.collected} color={theme.color.green} onPress={() => toggleRevenueMetric('all')} selected={revenueMetricMode === 'all'} />
          <RevenueMetric title="Patient fee collection" amount={totals.patientCollected} color={theme.color.navy} onPress={() => toggleRevenueMetric('patient-fees')} selected={revenueMetricMode === 'patient-fees'} />
          <OtherIncomeMetric amount={totals.otherIncome} onPress={() => toggleRevenueMetric('all')} />
          <RevenueMetric title="Practice expenses" amount={totals.periodExpenses} color={theme.color.coral} onPress={() => toggleRevenueMetric('expenses')} selected={revenueMetricMode === 'expenses'} />
          <RevenueMetric title="Outstanding balance" amount={totals.pending} color={theme.color.inkSoft} onPress={() => toggleRevenueMetric('pending')} selected={revenueMetricMode === 'pending'} />
          <RevenueMetric title="Doctor share recorded" amount={totals.doctorShare} color={theme.color.gold} onPress={() => toggleRevenueMetric('doctor-share')} selected={revenueMetricMode === 'doctor-share'} />
          <RevenueMetric title="Discounts recorded" amount={totals.discounts} color={theme.color.coral} onPress={() => toggleRevenueMetric('discounts')} selected={revenueMetricMode === 'discounts'} />
        </View>
        {revenueMetricMode ? (
          <Card style={styles.metricDetailCard}>
            <View style={styles.metricDetailHeader}>
              <View style={styles.metricDetailHeading}>
                <Text style={styles.eyebrow}>
                  {revenueMetricMode === 'pending' ? 'ALL OUTSTANDING' : reportRangeLabel(dateRange).toUpperCase()}
                </Text>
                <Text style={styles.chartTitle}>{revenueMetricDetailTitle} ({revenueMetricDetails.length})</Text>
              </View>
              <View style={styles.metricDetailActions}>
                <Text style={styles.paymentDetailTotal}>₹{revenueMetricDetailTotal.toLocaleString('en-IN')}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close revenue details"
                  onPress={() => setRevenueMetricMode(null)}
                  style={styles.closeDetailButton}
                >
                  <X size={17} color={theme.color.inkSoft} />
                </Pressable>
              </View>
            </View>
            {revenueMetricDetails.slice(0, visibleMetricDetailCount).map((entry, index) => (
              <RevenueMetricDetailRow
                key={`${entry.kind}-${entry.id}`}
                entry={entry}
                index={index}
                onOpenBill={(id) => router.push({ pathname: '/admin/bill/[recordId]', params: { recordId: id } })}
              />
            ))}
            {revenueMetricDetails.length > visibleMetricDetailCount ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setVisibleMetricDetailCount((count) => count + 12)}
                style={styles.moreBills}
              >
                <Text style={styles.moreBillsText}>Load more entries ({revenueMetricDetails.length - visibleMetricDetailCount} remaining)</Text>
              </Pressable>
            ) : null}
            {!loading && revenueMetricDetails.length === 0 ? (
              <Text style={styles.empty}>No entries for this selection and date range.</Text>
            ) : null}
          </Card>
        ) : null}
        <View style={styles.paymentCases}>
          <Text style={styles.eyebrow}>PAYMENT CASES · {reportRangeLabel(dateRange).toUpperCase()}</Text>
          <View style={styles.paymentCaseRow}>
            <PaymentCount
              title="Cash cases"
              count={totals.cashCases}
              amount={totals.cash}
              color={theme.color.gold}
              selected={paymentDetailsMode === 'cash'}
              onPress={() => setPaymentDetailsMode(paymentDetailsMode === 'cash' ? null : 'cash')}
            />
            <PaymentCount
              title="Online cases"
              count={totals.onlineCases}
              amount={totals.online}
              color={theme.color.navy}
              selected={paymentDetailsMode === 'online'}
              onPress={() => setPaymentDetailsMode(paymentDetailsMode === 'online' ? null : 'online')}
            />
            <PaymentCount
              title="Pending cases"
              count={totals.pendingCases}
              amount={totals.pending}
              amountCaption="outstanding"
              color={theme.color.coral}
              selected={paymentDetailsMode === 'pending'}
              onPress={() => setPaymentDetailsMode(paymentDetailsMode === 'pending' ? null : 'pending')}
            />
          </View>
        </View>
        {paymentDetailsMode ? (
          <Card style={styles.paymentDetailCard}>
            <View style={styles.paymentDetailHeader}>
              <View>
                <Text style={styles.eyebrow}>
                  {paymentDetailsMode === 'pending' ? 'PENDING CASES' : paymentDetailsMode === 'cash' ? 'CASH COLLECTIONS' : 'ONLINE COLLECTIONS'}
                </Text>
                <Text style={styles.chartTitle}>
                  {paymentDetailRows.length} {paymentDetailsMode === 'pending' ? 'case' : 'payment'}{paymentDetailRows.length === 1 ? '' : 's'}
                  {paymentDetailsMode !== 'pending' ? ` · ${reportRangeLabel(dateRange)}` : ' · Outstanding'}
                </Text>
              </View>
              <Text style={styles.paymentDetailTotal}>₹{paymentDetailTotal.toLocaleString('en-IN')}</Text>
            </View>
            <Field
              label="Search payments"
              placeholder="Patient, patient ID, mobile or bill no."
              value={paymentSearch}
              onChangeText={setPaymentSearch}
              autoCapitalize="none"
            />
            <View style={styles.clinicFilters}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: !paymentClinicFilter }}
                onPress={() => setPaymentClinicFilter('')}
                style={[styles.clinicFilter, !paymentClinicFilter && styles.clinicFilterActive]}
              >
                <Text style={[styles.clinicFilterText, !paymentClinicFilter && styles.clinicFilterTextActive]}>All clinics</Text>
              </Pressable>
              {clinicNames.map((clinicName) => (
                <Pressable
                  key={clinicName}
                  accessibilityRole="button"
                  accessibilityState={{ selected: paymentClinicFilter === clinicName }}
                  onPress={() => setPaymentClinicFilter(clinicName)}
                  style={[styles.clinicFilter, paymentClinicFilter === clinicName && styles.clinicFilterActive]}
                >
                  <Text style={[styles.clinicFilterText, paymentClinicFilter === clinicName && styles.clinicFilterTextActive]}>{clinicName}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.filterCount}>{paymentDetailRows.length} matching {paymentDetailsMode === 'pending' ? 'cases' : 'payments'}</Text>
            {paymentDetailRows.map((entry, index) => (
              <Pressable
                key={entry.id}
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/admin/bill/[recordId]', params: { recordId: entry.id } })}
                style={({ pressed }) => [styles.paymentDetailRow, pressed && styles.paymentDetailPressed]}
              >
                <Text style={styles.serialNumber}>{index + 1}</Text>
                <View style={styles.paymentDetailInfo}>
                  <Text style={styles.paymentDetailName}>{entry.patient_name ?? 'Patient not linked'}</Text>
                  <Text style={styles.billMeta}>
                    {entry.patient_code ? `${entry.patient_code} · ` : ''}{entry.clinics?.name ?? 'Clinic'} · Visit {formatDateTimeDisplay(entry.visited_at ?? entry.created_at)}
                  </Text>
                  <Text style={styles.billMeta}>
                    {entry.paid_at ? `Payment · ${formatDateTimeDisplay(entry.paid_at)}` : 'Payment pending'}
                  </Text>
                  <View style={styles.billNumberBadge}>
                    <Text style={styles.billNumberLabel}>BILL NO.</Text>
                    <Text style={styles.billNumber}>{entry.invoice_number}</Text>
                  </View>
                  <Text style={styles.billMeta}>{entry.description}</Text>
                  {entry.payment_remarks ? <Text style={styles.paymentRemark}>Remark: {entry.payment_remarks}</Text> : null}
                </View>
                <Text style={styles.paymentDetailAmount}>
                  ₹{Number(paymentDetailsMode === 'pending' ? entry.balance_amount ?? entry.amount : entry.amount_paid ?? entry.amount).toLocaleString('en-IN')}
                </Text>
              </Pressable>
            ))}
            {paymentDetailRows.length === 0 ? (
              <Text style={styles.empty}>
                {paymentDetailsMode === 'pending' ? 'No pending cases.' : `No ${paymentDetailsMode} payments in this date range.`}
              </Text>
            ) : null}
          </Card>
        ) : null}
        <Card style={styles.chartCard}>
          <View style={styles.chartHeader}>
            <View>
              <Text style={styles.eyebrow}>PRACTICE AT A GLANCE</Text>
              <Text style={styles.chartTitle}>Revenue by clinic &amp; other sources</Text>
              <Text style={styles.chartSubtitle}>{reportRangeLabel(dateRange)} · INR</Text>
            </View>
          </View>
          <View style={[styles.chartBody, compact && styles.chartBodyCompact]}>
            <View style={styles.chartWrap}>
              {loading ? <Text style={styles.loading}>Loading report…</Text> : <RevenueChart slices={byClinic} />}
            </View>
            <View style={styles.legend}>
              {byClinic.length === 0 && !loading ? (
                <Text style={styles.empty}>No revenue entries for this period.</Text>
              ) : null}
              {byClinic.map((slice) => {
                const total = byClinic.reduce((sum, item) => sum + item.amount, 0);
                const share = total > 0 ? Math.round((slice.amount / total) * 100) : 0;
                return (
                  <View key={slice.name} style={styles.legendRow}>
                    <View style={[styles.legendDot, { backgroundColor: slice.color }]} />
                    <Text style={styles.legendName} numberOfLines={1}>{slice.name}</Text>
                    <Text style={styles.legendAmount}>₹{slice.amount.toLocaleString('en-IN')}</Text>
                    <Text style={styles.legendShare}>{share}%</Text>
                  </View>
                );
              })}
            </View>
          </View>
        </Card>
        <Card style={styles.clinicSummaryCard}>
          <View style={styles.chartHeader}>
            <View>
              <Text style={styles.eyebrow}>PRACTICE INCOME BREAKDOWN</Text>
              <Text style={styles.chartTitle}>Collected revenue by source</Text>
              <Text style={styles.chartSubtitle}>Collected revenue minus recorded expenses for this period.</Text>
            </View>
          </View>
          {byClinicIncome.map((clinic, index) => {
            const net = clinic.revenue - clinic.expenses;
            return (
              <View key={clinic.name} style={styles.clinicSummaryRow}>
                <View style={[styles.legendDot, { backgroundColor: chartColors[index % chartColors.length] }]} />
                <Text style={styles.clinicSummaryName}>{clinic.name}</Text>
                <View style={styles.clinicSummaryValues}>
                  <SummaryValue label="Collected" value={clinic.revenue} />
                  <SummaryValue label="Expenses" value={clinic.expenses} />
                  <SummaryValue label="Net" value={net} emphasized />
                </View>
              </View>
            );
          })}
          {byClinicIncome.length === 0 && !loading ? <Text style={styles.empty}>No clinic revenue or expense entries for this period.</Text> : null}
          {loading ? <Text style={styles.loading}>Loading clinic totals…</Text> : null}
        </Card>
        <Card style={styles.tableCard}>
          <View style={styles.chartHeader}>
            <View>
              <Text style={styles.eyebrow}>NET PRACTICE VIEW</Text>
              <Text style={styles.chartTitle}>Revenue vs expenses by source</Text>
              <Text style={styles.chartSubtitle}>{reportRangeLabel(dateRange)} · Expenses ₹{totals.periodExpenses.toLocaleString('en-IN')}</Text>
            </View>
            <View style={styles.chartLegend}>
              <View style={styles.legendRow}><View style={[styles.legendDot, { backgroundColor: theme.color.green }]} /><Text style={styles.legendName}>Collected</Text></View>
              <View style={styles.legendRow}><View style={[styles.legendDot, { backgroundColor: theme.color.coral }]} /><Text style={styles.legendName}>Expenses</Text></View>
            </View>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator>
            {loading ? <Text style={styles.loading}>Loading report…</Text> : <IncomeBarChart clinics={byClinicIncome} />}
          </ScrollView>
        </Card>
        <Card style={styles.tableCard}>
          <Text style={styles.eyebrow}>REVENUE REGISTER</Text>
          <Text style={styles.chartTitle}>Patient-wise revenue ({revenueRows.length} entries)</Text>
          <View style={styles.revenueTabs}>
            {([
              { value: 'all', label: 'All' },
              { value: 'pending', label: 'Pending' },
              { value: 'paid', label: 'Paid' },
            ] as const).map((tab) => (
              <Pressable
                key={tab.value}
                accessibilityRole="button"
                accessibilityState={{ selected: revenueTab === tab.value }}
                onPress={() => setRevenueTab(tab.value)}
                style={[styles.periodButton, revenueTab === tab.value && styles.periodActive]}
              >
                <Text style={[styles.periodText, revenueTab === tab.value && styles.periodTextActive]}>{tab.label}</Text>
              </Pressable>
            ))}
          </View>
          <Field
            label="Search revenue register"
            placeholder="Patient, patient ID, mobile or bill no."
            value={registerSearch}
            onChangeText={(value) => {
              setRegisterSearch(value);
              setVisibleBillCount(12);
            }}
            autoCapitalize="none"
          />
          <View style={styles.clinicFilters}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: !registerClinicFilter }}
              onPress={() => {
                setRegisterClinicFilter('');
                setVisibleBillCount(12);
              }}
              style={[styles.clinicFilter, !registerClinicFilter && styles.clinicFilterActive]}
            >
              <Text style={[styles.clinicFilterText, !registerClinicFilter && styles.clinicFilterTextActive]}>All clinics</Text>
            </Pressable>
            {clinicNames.map((clinicName) => (
              <Pressable
                key={clinicName}
                accessibilityRole="button"
                accessibilityState={{ selected: registerClinicFilter === clinicName }}
                onPress={() => {
                  setRegisterClinicFilter(clinicName);
                  setVisibleBillCount(12);
                }}
                style={[styles.clinicFilter, registerClinicFilter === clinicName && styles.clinicFilterActive]}
              >
                <Text style={[styles.clinicFilterText, registerClinicFilter === clinicName && styles.clinicFilterTextActive]}>{clinicName}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.filterCount}>{revenueRows.length} matching entries</Text>
          {revenueRows.slice(0, visibleBillCount).map((entry, index) => (
            <View key={entry.id} style={styles.billEntry}>
              <View style={styles.billRow}>
                <Text style={styles.serialNumber}>{index + 1}</Text>
                <View style={styles.billInfo}>
                  <Pressable
                    accessibilityRole="link"
                    accessibilityLabel={`Open bill ${entry.invoice_number}`}
                    onPress={() => router.push({ pathname: '/admin/bill/[recordId]', params: { recordId: entry.id } })}
                  >
                    <Text style={styles.billPatientName}>{entry.patient_name ?? 'Patient not linked'}</Text>
                  </Pressable>
                  <Text style={styles.billMeta}>
                    {entry.patient_code ? `${entry.patient_code} · ` : ''}{entry.patient_phone ?? 'No mobile'} · {entry.description}
                  </Text>
                  <Text style={styles.billMeta}>
                    {entry.clinics?.name ?? 'Clinic'} · Visit {formatDateTimeDisplay(entry.visited_at ?? entry.created_at)}
                  </Text>
                  <View style={styles.billNumberBadge}>
                    <Text style={styles.billNumberLabel}>BILL NO.</Text>
                    <Text style={styles.billNumber}>{entry.invoice_number}</Text>
                  </View>
                  {entry.payment_remarks ? <Text style={styles.paymentRemark}>Remark: {entry.payment_remarks}</Text> : null}
                </View>
                <View style={styles.billRight}>
                  <Text style={[styles.billStatus, entry.payment_status === 'paid' && styles.billStatusPaid]}>{entry.payment_status}</Text>
                  <Text style={styles.billAmount}>
                    Collected ₹{Number(entry.amount_paid ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                  </Text>
                  <Text style={styles.billDate}>
                    Bill ₹{Number(entry.gross_amount ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                    {' · '}Discount ₹{Number(entry.discount_amount ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                    {' · '}Net ₹{Number(entry.amount ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                  </Text>
                  {Number(entry.balance_amount ?? 0) > 0 ? (
                    <Text style={styles.billBalance}>
                      Due ₹{Number(entry.balance_amount).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                    </Text>
                  ) : entry.payment_status === 'paid' ? (
                    <Text style={styles.billDate}>Paid in full</Text>
                  ) : (
                    <Text style={styles.billDate}>No balance recorded</Text>
                  )}
                  <Text style={styles.billDate}>
                    {entry.paid_at ? formatDateTimeDisplay(entry.paid_at) : 'No payment recorded'}
                    {entry.payment_mode ? ` · ${entry.payment_mode.toUpperCase()}` : ''}
                  </Text>
                  {entry.payment_status === 'pending' && settlementId !== entry.id ? (
                    <AppButton compact onPress={() => {
                      setSettlementId(entry.id);
                      setSettlementAmount('');
                      setSettlementRemarks('');
                      setSettlementDate(goaDateInput());
                    }}>
                      Mark paid
                    </AppButton>
                  ) : null}
                </View>
              </View>
              {entry.payment_status === 'pending' && settlementId === entry.id ? (
                <View style={styles.settlementForm}>
                  <View style={[styles.settlementFieldsRow, inlinePaymentFields && styles.settlementFieldsRowInline]}>
                    <View style={styles.settlementField}>
                      <Field label="Amount received (INR)" value={settlementAmount} onChangeText={setSettlementAmount} placeholder="0.00" keyboardType="decimal-pad" />
                    </View>
                    <View style={styles.settlementField}>
                      <DateTimeField label="Payment date" mode="date" value={settlementDate} onChangeText={setSettlementDate} placeholder="05/11/2026" />
                    </View>
                  </View>
                  <Field label="Payment remark (optional)" value={settlementRemarks} onChangeText={setSettlementRemarks} placeholder="Add context for this payment" maxLength={500} multiline />
                  <View style={styles.revenueTabs}>
                    {([
                      { value: 'cash', label: 'Cash' },
                      { value: 'online', label: 'Online' },
                    ] as const).map((option) => (
                      <Pressable key={option.value} onPress={() => setSettlementMode(option.value)} style={[styles.periodButton, settlementMode === option.value && styles.periodActive]}>
                        <Text style={[styles.periodText, settlementMode === option.value && styles.periodTextActive]}>{option.label}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <View style={styles.settlementActions}>
                    <AppButton compact onPress={() => void settlePayment(entry)} disabled={settling}>
                      {settling ? 'Saving…' : 'Save payment'}
                    </AppButton>
                    <AppButton compact variant="outline" onPress={() => setSettlementId(null)} disabled={settling}>Cancel</AppButton>
                  </View>
                </View>
              ) : null}
            </View>
          ))}
          {revenueRows.length > visibleBillCount ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setVisibleBillCount((count) => count + 12)}
              style={styles.moreBills}
            >
              <Text style={styles.moreBillsText}>Load more bills ({revenueRows.length - visibleBillCount} remaining)</Text>
            </Pressable>
          ) : null}
          {!loading && revenueRows.length === 0 ? <Text style={styles.empty}>No revenue entries match these search and filter options.</Text> : null}
          {!loading && filtered.length === 0 ? <Text style={styles.empty}>No payments recorded for this period.</Text> : null}
        </Card>
        <Text style={styles.privacyNote}>Reports use recorded payments and expenses. Clinic-wise net income is collected revenue less logged expenses.</Text>
      </View>
    </StaffArea>
  );
}

function SummaryValue({ label, value, emphasized = false }: { label: string; value: number; emphasized?: boolean }) {
  return (
    <View style={styles.summaryValue}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={[styles.summaryAmount, emphasized && styles.summaryAmountEmphasized]}>₹{value.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</Text>
    </View>
  );
}

function RevenueMetric({
  title,
  amount,
  color,
  onPress,
  selected,
}: {
  title: string;
  amount: number;
  color: string;
  onPress: () => void;
  selected: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ₹${amount.toLocaleString('en-IN')}. ${selected ? 'Hide' : 'Show'} entries.`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={styles.metricPressable}
    >
      <Card style={[styles.metric, selected && styles.metricSelected]}>
        <View style={[styles.metricAccent, { backgroundColor: color }]} />
        <View style={styles.metricTitleRow}>
          <Text style={styles.metricTitle}>{title}</Text>
          <ArrowRight size={14} color={color} />
        </View>
        <Text style={styles.metricValue}>₹{amount.toLocaleString('en-IN')}</Text>
        <Text style={[styles.metricHint, { color }]}>{selected ? 'Tap to hide entries' : 'Tap to view entries'}</Text>
      </Card>
    </Pressable>
  );
}

function RevenueMetricDetailRow({
  entry,
  index,
  onOpenBill,
}: {
  entry: RevenueMetricDetail;
  index: number;
  onOpenBill: (id: string) => void;
}) {
  const isExpense = entry.kind === 'expense';
  return (
    <Pressable
      accessibilityRole={entry.recordId ? 'button' : undefined}
      accessibilityLabel={entry.recordId ? `Open bill for ${entry.title}` : undefined}
      disabled={!entry.recordId}
      onPress={() => {
        if (entry.recordId) onOpenBill(entry.recordId);
      }}
      style={({ pressed }) => [styles.metricDetailRow, pressed && styles.paymentDetailPressed]}
    >
      <Text style={styles.serialNumber}>{index + 1}</Text>
      <View style={styles.paymentDetailInfo}>
        <Text style={styles.paymentDetailName}>{entry.title}</Text>
        <Text style={styles.billMeta}>{entry.subtitle}</Text>
      </View>
      <Text style={[styles.paymentDetailAmount, isExpense && styles.metricExpenseAmount]}>
        {isExpense ? '−' : entry.kind === 'other-income' ? '+' : ''}₹{entry.amount.toLocaleString('en-IN')}
      </Text>
    </Pressable>
  );
}

function OtherIncomeMetric({ amount, onPress }: { amount: number; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Other practice income, ₹${amount.toLocaleString('en-IN')}. Tap to view all entries.`}
      onPress={onPress}
      style={styles.metricPressable}
    >
      <Card style={[styles.metric, styles.otherIncomeMetric]}>
        <View style={[styles.metricAccent, { backgroundColor: theme.color.green }]} />
        <View style={styles.otherIncomeMetricHeading}>
          <Text style={styles.metricTitle}>Other practice income</Text>
          <ArrowRight size={15} color={theme.color.green} />
        </View>
        <Text style={[styles.metricValue, styles.otherIncomeMetricValue]}>₹{amount.toLocaleString('en-IN')}</Text>
        <Text style={styles.otherIncomeMetricHint}>Tap to view all entries</Text>
      </Card>
    </Pressable>
  );
}

function PaymentCount({
  title,
  count,
  amount,
  amountCaption = 'collected',
  color,
  selected,
  onPress,
}: {
  title: string;
  count: number;
  amount: number;
  amountCaption?: string;
  color: string;
  selected: boolean;
  onPress: () => void;
}) {
  const Icon = title === 'Cash cases' ? Banknote : title === 'Pending cases' ? Clock3 : CreditCard;
  const Chevron = selected ? ChevronUp : ChevronDown;
  const [scale] = useState(() => new Animated.Value(1));
  const animateScale = (toValue: number) => {
    Animated.spring(scale, {
      toValue,
      useNativeDriver: Platform.OS !== 'web',
      speed: 24,
      bounciness: 3,
    }).start();
  };
  return (
    <Animated.View style={[styles.paymentCountAnimated, { transform: [{ scale }] }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={`${title}, ${count} cases, ₹${amount.toLocaleString('en-IN')}. ${selected ? 'Hide' : 'Show'} details.`}
        onPress={onPress}
        onPressIn={() => animateScale(0.985)}
        onPressOut={() => animateScale(1)}
        style={[styles.paymentCount, selected && styles.paymentCountSelected]}
      >
        <View style={[styles.paymentCountAccent, { backgroundColor: color }]} />
        <View style={styles.paymentCountHeader}>
          <View style={[styles.paymentIconWrap, { backgroundColor: `${color}18` }]}>
            <Icon size={20} color={color} />
          </View>
          <View style={styles.paymentCountTitleWrap}>
            <Text style={styles.paymentCountTitle}>{title}</Text>
            <Text style={styles.paymentCountHint}>Tap to view details</Text>
          </View>
          <Chevron size={18} color={theme.color.muted} />
        </View>
        <Text style={styles.paymentCountValue}>{count.toLocaleString('en-IN')}</Text>
        <View style={styles.paymentCountFooter}>
          <Text style={styles.paymentCountAmount}>₹{amount.toLocaleString('en-IN')}</Text>
          <Text style={styles.paymentCountCaption}>{amountCaption}</Text>
        </View>
        <View pointerEvents="none" style={[styles.paymentOrb, { backgroundColor: `${color}0D` }]} />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  content: { gap: 12, paddingBottom: 22 },
  appointmentReports: { flexDirection: 'row', alignItems: 'stretch', gap: 12 },
  appointmentReportsCompact: { flexDirection: 'column' },
  appointmentReportCard: { flex: 1, gap: 8 },
  appointmentReportRow: { minHeight: 55, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: theme.color.line },
  appointmentReportCopy: { flex: 1, gap: 3 },
  appointmentReportTitle: { color: theme.color.ink, fontSize: 12, fontWeight: '800' },
  appointmentReportMeta: { color: theme.color.muted, fontSize: 10, lineHeight: 15 },
  appointmentReportCounts: { alignItems: 'center', minWidth: 44 },
  appointmentReportTotal: { color: theme.color.green, fontSize: 16, fontWeight: '900' },
  exportCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 15, padding: 18 },
  exportCopy: { flex: 1, minWidth: 210 },
  exportActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  exportButton: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 15, borderRadius: 12, backgroundColor: theme.color.ink },
  exportButtonSecondary: { backgroundColor: theme.color.mint },
  exportButtonDisabled: { opacity: 0.55 },
  exportButtonText: { color: theme.color.white, fontSize: 12, fontWeight: '700' },
  exportButtonTextSecondary: { color: theme.color.ink },
  metrics: { flexDirection: 'row', gap: 9, flexWrap: 'wrap' },
  metricPressable: { flexGrow: 1, flexBasis: 150, borderRadius: theme.radius.md },
  metric: { flexGrow: 1, flexBasis: 150, padding: 14, overflow: 'hidden' },
  otherIncomeMetric: { height: '100%', backgroundColor: theme.color.mint, borderWidth: 1, borderColor: theme.color.green },
  otherIncomeMetricHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 5 },
  otherIncomeMetricValue: { color: theme.color.green },
  otherIncomeMetricHint: { color: theme.color.green, fontSize: 10, fontWeight: '700', marginTop: 4 },
  metricSelected: { borderWidth: 2, borderColor: theme.color.green },
  metricTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 5 },
  metricHint: { fontSize: 10, fontWeight: '700', marginTop: 4 },
  metricDetailCard: { padding: 17, gap: 7 },
  metricDetailHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingBottom: 8 },
  metricDetailHeading: { flex: 1, gap: 3 },
  metricDetailActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  closeDetailButton: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: theme.color.paper },
  metricDetailRow: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderColor: theme.color.line, paddingVertical: 9 },
  metricExpenseAmount: { color: theme.color.coral },
  paymentCases: { gap: 9 },
  paymentCaseRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  paymentCountAnimated: { flex: 1, minWidth: 230 },
  paymentCount: {
    position: 'relative',
    gap: 5,
    padding: 19,
    overflow: 'hidden',
    borderRadius: 20,
    borderColor: theme.color.line,
  },
  paymentCountSelected: { borderColor: theme.color.green, borderWidth: 2 },
  paymentCountAccent: { position: 'absolute', top: 0, left: 0, right: 0, height: 4 },
  paymentCountHeader: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  paymentIconWrap: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  paymentCountTitleWrap: { flex: 1, gap: 3 },
  paymentCountTitle: { color: theme.color.ink, fontSize: 14, fontWeight: '800' },
  paymentCountHint: { color: theme.color.muted, fontSize: 10 },
  paymentCountValue: { color: theme.color.ink, fontSize: 32, fontWeight: '800', letterSpacing: -1, marginTop: 6 },
  paymentCountFooter: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  paymentCountAmount: { color: theme.color.inkSoft, fontSize: 15, fontWeight: '800' },
  paymentCountCaption: { color: theme.color.muted, fontSize: 11 },
  paymentOrb: { position: 'absolute', width: 120, height: 120, borderRadius: 60, right: -34, bottom: -60 },
  paymentDetailCard: { padding: 19, gap: 8 },
  paymentDetailHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingBottom: 9 },
  paymentDetailTotal: { color: theme.color.ink, fontSize: 20, fontWeight: '800' },
  paymentDetailRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, borderTopWidth: 1, borderColor: theme.color.line },
  serialNumber: { width: 25, color: theme.color.muted, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  paymentDetailPressed: { opacity: 0.75 },
  paymentDetailInfo: { flex: 1, gap: 4 },
  paymentDetailName: { color: theme.color.ink, fontSize: 14, fontWeight: '800' },
  paymentDetailAmount: { color: theme.color.ink, fontSize: 14, fontWeight: '800' },
  clinicFilters: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 8 },
  clinicFilter: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: theme.radius.pill, backgroundColor: theme.color.white, borderWidth: 1, borderColor: theme.color.line },
  clinicFilterActive: { backgroundColor: theme.color.ink, borderColor: theme.color.ink },
  clinicFilterText: { color: theme.color.inkSoft, fontSize: 11, fontWeight: '700' },
  clinicFilterTextActive: { color: theme.color.white },
  filterCount: { color: theme.color.muted, fontSize: 12, fontWeight: '700', marginBottom: 4 },
  billNumberBadge: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 10, paddingVertical: 6, borderRadius: theme.radius.pill, backgroundColor: theme.color.mint },
  billNumberLabel: { color: theme.color.green, fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  billNumber: { color: theme.color.ink, fontSize: 12, fontWeight: '800' },
  paymentRemark: { color: theme.color.muted, fontSize: 11, lineHeight: 16 },
  metricAccent: { position: 'absolute', top: 0, left: 0, right: 0, height: 3 },
  metricTitle: { color: theme.color.muted, fontSize: 14, fontWeight: '700' },
  metricValue: { color: theme.color.ink, fontSize: 24, fontWeight: '700', marginTop: 10 },
  chartCard: { padding: 22 },
  clinicSummaryCard: { padding: 22, gap: 12 },
  clinicSummaryRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 11, paddingVertical: 13, borderTopWidth: 1, borderColor: theme.color.line },
  clinicSummaryName: { flex: 1, minWidth: 150, color: theme.color.ink, fontSize: 14, fontWeight: '700' },
  clinicSummaryValues: { flex: 2, minWidth: 250, flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  summaryValue: { minWidth: 72, gap: 4 },
  summaryLabel: { color: theme.color.muted, fontSize: 10, fontWeight: '700' },
  summaryAmount: { color: theme.color.inkSoft, fontSize: 12, fontWeight: '600' },
  summaryAmountEmphasized: { color: theme.color.green, fontWeight: '800' },
  chartHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' },
  eyebrow: { color: theme.color.green, fontSize: 13, fontWeight: '800', letterSpacing: 1.2 },
  chartTitle: { color: theme.color.ink, fontSize: 17, fontWeight: '700', marginTop: 5 },
  chartSubtitle: { color: theme.color.muted, fontSize: 14, marginTop: 4 },
  revenueTabs: { flexDirection: 'row', flexWrap: 'wrap', borderRadius: 13, backgroundColor: theme.color.mint, padding: 3, gap: 2, alignSelf: 'flex-start', marginTop: 12, marginBottom: 8 },
  periodButton: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  periodActive: { backgroundColor: theme.color.ink },
  periodText: { color: theme.color.muted, fontSize: 13, fontWeight: '700' },
  periodTextActive: { color: theme.color.white },
  chartBody: { flexDirection: 'row', alignItems: 'center', gap: 24, marginTop: 17 },
  chartBodyCompact: { flexDirection: 'column', alignItems: 'stretch' },
  chartWrap: { minWidth: 190, alignItems: 'center', justifyContent: 'center' },
  legend: { flex: 1, gap: 11 },
  chartLegend: { gap: 6 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  legendDot: { width: 9, height: 9, borderRadius: 4 },
  legendName: { flex: 1, color: theme.color.inkSoft, fontSize: 14 },
  legendAmount: { color: theme.color.ink, fontSize: 14, fontWeight: '700' },
  legendShare: { color: theme.color.muted, fontSize: 13, width: 40, textAlign: 'right' },
  empty: { color: theme.color.muted, fontSize: 14, paddingVertical: 15 },
  loading: { color: theme.color.muted, fontSize: 14 },
  tableCard: { padding: 20 },
  billEntry: { borderTopWidth: 1, borderColor: theme.color.line, paddingVertical: 9 },
  billRow: { minHeight: 55, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12, borderTopWidth: 1, borderColor: theme.color.line },
  moreBills: { alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 11, marginTop: 10, borderRadius: theme.radius.pill, backgroundColor: theme.color.mint },
  moreBillsText: { color: theme.color.green, fontSize: 13, fontWeight: '700' },
  billInfo: { flex: 1, gap: 4 },
  billPatientName: { color: theme.color.ink, fontSize: 14, fontWeight: '700' },
  billMeta: { color: theme.color.muted, fontSize: 13 },
  billDate: { color: theme.color.muted, fontSize: 13 },
  billRight: { alignItems: 'flex-end', gap: 4, minWidth: 180, maxWidth: 260 },
  billStatus: { color: theme.color.coral, fontSize: 13, fontWeight: '800', textTransform: 'uppercase' },
  billStatusPaid: { color: theme.color.green },
  billAmount: { color: theme.color.ink, fontSize: 14, fontWeight: '700', minWidth: 65, textAlign: 'right' },
  billBalance: { color: theme.color.coral, fontSize: 13, fontWeight: '700', textAlign: 'right' },
  settlementForm: { marginTop: 10, padding: 13, borderRadius: 13, backgroundColor: theme.color.paper, gap: 8 },
  settlementFieldsRow: { flexDirection: 'column', gap: 0 },
  settlementFieldsRowInline: { flexDirection: 'row', gap: 12 },
  settlementField: { flex: 1, minWidth: 0 },
  settlementActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  privacyNote: { color: theme.color.muted, fontSize: 13, textAlign: 'center' },
});
