import { router } from 'expo-router';
import {
  ArrowUpRight,
  CalendarDays,
  ClipboardPlus,
  Clock3,
  History,
  ReceiptText,
  UsersRound,
  WalletCards,
} from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useAuth } from '@/auth/AuthProvider';
import { StaffArea } from '@/components/StaffArea';
import { AppButton, Card, Notice } from '@/components/ui';
import { theme } from '@/constants/theme';
import { apiGet } from '@/lib/api';
import { formatGoaDateTimeParts, goaDateInput } from '@/lib/dates';
import { formatPatientDisplayId, type ClinicDashboard, type ClinicModule, type ClinicUpcomingAppointment } from '@/lib/tenant-access';

type OverviewCard = {
  key: string;
  label: string;
  value: string;
  detail: string;
  path: string;
  icon: typeof UsersRound;
  iconBackground: string;
};

const moduleCards: {
  key: ClinicModule;
  label: string;
  description: string;
  icon: typeof UsersRound;
  path: string;
}[] = [
  { key: 'appointments', label: 'Appointments', description: 'Manage the clinic schedule', icon: CalendarDays, path: '/admin/modules/appointments' },
  { key: 'patients', label: 'Patients', description: 'Patient directory and details', icon: UsersRound, path: '/admin/modules/patients' },
  { key: 'visits', label: 'Visits', description: 'Consultations and clinical notes', icon: ClipboardPlus, path: '/admin/modules/visits' },
  { key: 'revenue', label: 'Revenue', description: 'Bills and payments received', icon: WalletCards, path: '/admin/modules/revenue' },
  { key: 'expenses', label: 'Expenses', description: 'Clinic costs and records', icon: ReceiptText, path: '/admin/modules/expenses' },
  { key: 'seminars', label: 'Seminars', description: 'Sessions and registrations', icon: Clock3, path: '/admin/modules/seminars' },
];

function greeting() {
  const hour = Number(new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    hourCycle: 'h23',
  }).format(new Date()));
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

export default function ClinicWorkspaceScreen() {
  const { profile, activeTenant } = useAuth();
  const { width } = useWindowDimensions();
  const wide = width >= 1050;
  const overviewColumns = width >= 1250 ? 6 : width >= 850 ? 3 : width >= 540 ? 2 : 1;
  const moduleColumns = width >= 1100 ? 4 : width >= 700 ? 3 : 2;
  const [dashboard, setDashboard] = useState<ClinicDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setDashboard(await apiGet<ClinicDashboard>('mt-dashboard'));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load clinic overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void load();
    });
    return () => { active = false; };
  }, [load]);

  const visibleModules = dashboard ? moduleCards.filter(({ key }) => dashboard.counts[key] !== null) : [];
  const overviewCards: OverviewCard[] = [];
  const overview = dashboard?.overview;
  const money = (value: number | string | null | undefined) => (
    value === null || value === undefined
      ? '—'
      : `₹${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
  );
  if (dashboard?.counts.appointments !== null && dashboard?.counts.appointments !== undefined) {
    overviewCards.push({
      key: 'appointments',
      label: 'Appointments today',
      value: overview?.appointmentsToday === null || overview?.appointmentsToday === undefined
        ? '—' : String(overview.appointmentsToday),
      detail: 'Across this clinic',
      path: '/admin/modules/appointments',
      icon: CalendarDays,
      iconBackground: theme.color.mint,
    });
  }
  if (dashboard?.counts.patients !== null && dashboard?.counts.patients !== undefined) {
    overviewCards.push({
      key: 'patients',
      label: 'Patient records',
      value: String(dashboard.counts.patients),
      detail: 'Clinic directory',
      path: '/admin/modules/patients',
      icon: UsersRound,
      iconBackground: theme.color.coralSoft,
    });
  }
  if (dashboard?.counts.visits !== null && dashboard?.counts.visits !== undefined) {
    overviewCards.push({
      key: 'visits',
      label: 'Patient visits',
      value: String(dashboard.counts.visits),
      detail: 'All recorded visits',
      path: '/admin/modules/visits',
      icon: ClipboardPlus,
      iconBackground: theme.color.mint,
    });
  }
  if (dashboard?.counts.revenue !== null && dashboard?.counts.revenue !== undefined) {
    overviewCards.push({
      key: 'pending',
      label: 'Pending cases',
      value: overview?.pendingCaseCount === null || overview?.pendingCaseCount === undefined
        ? '—' : String(overview.pendingCaseCount),
      detail: `${money(dashboard.financialTotals?.pendingBalance)} outstanding`,
      path: '/admin/modules/revenue',
      icon: Clock3,
      iconBackground: theme.color.coralSoft,
    });
    overviewCards.push({
      key: 'revenue',
      label: 'Revenue this month',
      value: money(overview?.revenueThisMonth),
      detail: `${money(dashboard.financialTotals?.revenueCollected)} collected · ${money(dashboard.financialTotals?.billedTotal)} billed all time`,
      path: '/admin/modules/revenue',
      icon: WalletCards,
      iconBackground: '#F6EFDF',
    });
  }
  if (dashboard?.counts.expenses !== null && dashboard?.counts.expenses !== undefined) {
    overviewCards.push({
      key: 'expenses',
      label: 'Expenses this month',
      value: money(overview?.expensesThisMonth),
      detail: `${money(dashboard.financialTotals?.expensesTotal)} all time · ${dashboard.counts.expenses} records`,
      path: '/admin/modules/expenses',
      icon: ReceiptText,
      iconBackground: theme.color.coralSoft,
    });
  }
  if (dashboard?.counts.seminars !== null && dashboard?.counts.seminars !== undefined) {
    overviewCards.push({
      key: 'seminars',
      label: 'Upcoming seminars',
      value: overview?.upcomingSeminars === null || overview?.upcomingSeminars === undefined
        ? '—' : String(overview.upcomingSeminars),
      detail: 'Scheduled sessions',
      path: '/admin/modules/seminars',
      icon: Clock3,
      iconBackground: theme.color.mint,
    });
  }
  const quickActions = [
    { key: 'appointments' as const, label: 'Add appointment', icon: CalendarDays },
    { key: 'patients' as const, label: 'Add patient record', icon: UsersRound },
    { key: 'visits' as const, label: 'Add visit', icon: ClipboardPlus },
    { key: 'revenue' as const, label: 'Record payment', icon: WalletCards },
  ].filter(({ key }) => dashboard?.permissions?.[key]?.create);
  const upcomingAppointments: ClinicUpcomingAppointment[] = dashboard?.upcomingAppointments ?? [];

  return (
    <StaffArea active="Overview" title="Clinic overview">
      <View style={styles.content}>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Card style={[styles.welcomeCard, width < 540 && styles.welcomeCardStacked]}>
          <View style={styles.welcomeCopy}>
            <Text style={styles.welcomeEyebrow}>{goaDateInput()} · CLINIC WORKSPACE</Text>
            <Text style={styles.welcomeTitle}>
              {greeting()}{profile?.full_name ? `, ${profile.full_name.split(' ')[0]}` : ''}.
            </Text>
            <Text style={styles.welcomeDescription}>Today&apos;s care, activity and collections.</Text>
          </View>
          {dashboard?.permissions?.visits?.create ? (
            <AppButton
              variant="light"
              onPress={() => router.push({
                pathname: '/admin/modules/[module]',
                params: { module: 'visits', create: Date.now().toString() },
              })}
              style={styles.welcomeAction}
            >
              Add a visit
            </AppButton>
          ) : null}
        </Card>

        <View style={styles.sectionHeading}>
          <View>
            <Text style={styles.sectionTitle}>Practice at a glance</Text>
            <Text style={styles.sectionDescription}>Key activity and financial totals · Goa local time</Text>
          </View>
          <Text style={styles.moduleCount}>{overviewCards.length} INDICATORS</Text>
        </View>

        {loading ? <Text style={styles.loading}>Loading your clinic workspace…</Text> : null}
        {!loading && overviewCards.length === 0 ? (
          <Notice>No modules are currently assigned to your account. Ask a clinic administrator to grant access.</Notice>
        ) : null}
        <View style={styles.overviewGrid}>
          {overviewCards.map(({ key, label, value, detail, path, icon: Icon, iconBackground }) => (
            <Pressable
              key={key}
              accessibilityRole="button"
              onPress={() => router.push(path as never)}
              style={({ pressed }) => [
                styles.overviewCardPressable,
                { flexBasis: overviewColumns === 6 ? '15%' : overviewColumns === 3 ? '31%' : overviewColumns === 2 ? '48%' : '100%' },
                pressed && styles.cardPressed,
              ]}
            >
              <Card style={styles.overviewCard}>
                <View style={styles.overviewCardTop}>
                  <View style={[styles.overviewIcon, { backgroundColor: iconBackground }]}><Icon size={17} color={theme.color.green} /></View>
                  <ArrowUpRight size={15} color={theme.color.muted} />
                </View>
                <Text style={styles.overviewValue}>{loading ? '—' : value}</Text>
                <Text style={styles.overviewLabel}>{label}</Text>
                <Text style={styles.overviewDetail}>{detail}</Text>
              </Card>
            </Pressable>
          ))}
        </View>

        <View style={[styles.activityLayout, wide && styles.activityLayoutWide]}>
          {dashboard?.counts.appointments !== null && dashboard?.counts.appointments !== undefined ? (
            <Card style={styles.activityCard}>
              <View style={styles.activityHeading}>
                <View>
                  <Text style={styles.activityEyebrow}>COMING UP</Text>
                  <Text style={styles.sectionTitle}>Next appointments</Text>
                </View>
                <Pressable
                  accessibilityRole="link"
                  onPress={() => router.push('/admin/modules/appointments')}
                  style={styles.viewAll}
                >
                  <Text style={styles.viewAllText}>View all</Text>
                  <ArrowUpRight size={15} color={theme.color.ink} />
                </Pressable>
              </View>
              {upcomingAppointments.map((appointment) => {
                const parts = formatGoaDateTimeParts(appointment.appointment_at);
                return (
                  <Pressable
                    key={appointment.id}
                    accessibilityRole="button"
                    onPress={() => router.push('/admin/modules/appointments')}
                    style={styles.appointmentRow}
                  >
                    <View style={styles.appointmentDate}>
                      <Text style={styles.appointmentDateText}>{parts.date || '—'}</Text>
                      <Text style={styles.appointmentTimeText}>{parts.time || ''}</Text>
                    </View>
                    <View style={styles.appointmentCopy}>
                      <Text style={styles.appointmentPatient}>{appointment.patient_name}</Text>
                      <Text style={styles.appointmentMeta}>
                        {appointment.service_type} · {appointment.clinic_name}
                      </Text>
                      <Text style={styles.appointmentCode}>{formatPatientDisplayId(appointment.patient_id)}</Text>
                    </View>
                    <Text style={styles.appointmentStatus}>{appointment.status.replace('_', ' ')}</Text>
                  </Pressable>
                );
              })}
              {!loading && upcomingAppointments.length === 0 ? (
                <Text style={styles.emptyActivity}>No upcoming appointments. Your schedule is clear.</Text>
              ) : null}
            </Card>
          ) : null}

          {quickActions.length > 0 || activeTenant?.role === 'owner' || activeTenant?.role === 'admin' ? (
            <Card style={styles.quickCard}>
              <Text style={styles.activityEyebrow}>QUICK ACTIONS</Text>
              <Text style={styles.quickTitle}>Care, without extra steps.</Text>
              <Text style={styles.quickDescription}>Common tasks are one tap away.</Text>
              {quickActions.map(({ key, label, icon: Icon }) => (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  onPress={() => router.push({
                    pathname: '/admin/modules/[module]',
                    params: { module: key, create: Date.now().toString() },
                  })}
                  style={({ pressed }) => [styles.quickAction, pressed && styles.quickActionPressed]}
                >
                  <Icon size={16} color={theme.color.white} />
                  <Text style={styles.quickActionPrimaryText}>{label}</Text>
                </Pressable>
              ))}
              {activeTenant?.role === 'owner' || activeTenant?.role === 'admin' ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push('/admin/team')}
                  style={({ pressed }) => [styles.quickActionSecondary, pressed && styles.quickActionPressed]}
                >
                  <UsersRound size={16} color={theme.color.ink} />
                  <Text style={styles.quickActionSecondaryText}>Manage staff access</Text>
                </Pressable>
              ) : null}
            </Card>
          ) : null}
        </View>

        <View style={styles.sectionHeading}>
          <View>
            <Text style={styles.sectionTitle}>Clinic workspaces</Text>
            <Text style={styles.sectionDescription}>Open a module to review records and take action.</Text>
          </View>
          <Text style={styles.moduleCount}>{visibleModules.length} MODULES</Text>
        </View>
        <View style={styles.moduleGrid}>
          {visibleModules.map(({ key, label, description, icon: Icon, path }) => (
            <Pressable
              key={key}
              accessibilityRole="button"
              onPress={() => router.push(path as never)}
              style={({ pressed }) => [
                styles.moduleCardPressable,
                { flexBasis: moduleColumns === 4 ? '23%' : moduleColumns === 3 ? '31%' : '48%' },
                pressed && styles.cardPressed,
              ]}
            >
              <Card style={styles.moduleCard}>
                <View style={styles.moduleIcon}><Icon size={18} color={theme.color.green} /></View>
                <View style={styles.moduleCardCopy}>
                  <Text style={styles.moduleCardLabel}>{label}</Text>
                  <Text style={styles.moduleCardDescription}>{description}</Text>
                </View>
                <ArrowUpRight size={15} color={theme.color.muted} />
              </Card>
            </Pressable>
          ))}
        </View>

        {(activeTenant?.role === 'owner' || activeTenant?.role === 'admin') ? (
          <Pressable accessibilityRole="button" onPress={() => router.push('/admin/audit')}>
            <Card style={styles.auditCard}>
              <View style={styles.auditIcon}><History size={18} color={theme.color.green} /></View>
              <View style={styles.auditCopy}>
                <Text style={styles.auditTitle}>Team activity</Text>
                <Text style={styles.auditDescription}>Review who created or updated clinic records.</Text>
              </View>
              <ArrowUpRight size={17} color={theme.color.muted} />
            </Card>
          </Pressable>
        ) : null}
      </View>
    </StaffArea>
  );
}

const styles = StyleSheet.create({
  content: { gap: 12, paddingBottom: 18 },
  welcomeCard: { minHeight: 82, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14, padding: 15, backgroundColor: theme.color.navy, borderColor: theme.color.navy },
  welcomeCardStacked: { flexDirection: 'column', alignItems: 'stretch', gap: 8, padding: 13 },
  welcomeCopy: { flex: 1, gap: 3 },
  welcomeEyebrow: { color: theme.color.gold, fontSize: 9, fontWeight: '800', letterSpacing: 1.1 },
  welcomeTitle: { color: theme.color.white, fontSize: 21, lineHeight: 26, fontWeight: '700', letterSpacing: -0.4 },
  welcomeDescription: { color: theme.color.mintDark, fontSize: 11, lineHeight: 15, maxWidth: 540 },
  welcomeAction: { minWidth: 130 },
  sectionHeading: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10, marginTop: 1 },
  sectionTitle: { color: theme.color.ink, fontSize: 17, fontWeight: '800' },
  sectionDescription: { color: theme.color.muted, fontSize: 12, marginTop: 3 },
  moduleCount: { color: theme.color.muted, fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  loading: { color: theme.color.muted, fontSize: 13 },
  overviewGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  overviewCardPressable: { flexGrow: 1, minWidth: 145 },
  overviewCard: { minHeight: 92, justifyContent: 'space-between', alignItems: 'flex-start', gap: 3, padding: 10 },
  overviewCardTop: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  overviewIcon: { width: 25, height: 25, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  overviewValue: { color: theme.color.ink, fontSize: 18, fontWeight: '800', marginTop: 1 },
  overviewLabel: { color: theme.color.inkSoft, fontSize: 11, lineHeight: 14, fontWeight: '800' },
  overviewDetail: { color: theme.color.muted, fontSize: 9, lineHeight: 12 },
  activityLayout: { gap: 12 },
  activityLayoutWide: { flexDirection: 'row', alignItems: 'stretch' },
  activityCard: { flex: 1.5, minWidth: 0, padding: 14 },
  quickCard: { flex: 1, minWidth: 260, padding: 14, gap: 7 },
  activityHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 8 },
  activityEyebrow: { color: theme.color.green, fontSize: 10, fontWeight: '800', letterSpacing: 1.05, marginBottom: 5 },
  viewAll: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 7, paddingHorizontal: 8 },
  viewAllText: { color: theme.color.ink, fontSize: 12, fontWeight: '800' },
  appointmentRow: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: theme.color.line, paddingVertical: 10 },
  appointmentDate: { minWidth: 56, minHeight: 49, alignItems: 'center', justifyContent: 'center', padding: 5, borderRadius: 12, backgroundColor: theme.color.mint },
  appointmentDateText: { color: theme.color.ink, fontSize: 10, fontWeight: '800', textAlign: 'center' },
  appointmentTimeText: { color: theme.color.green, fontSize: 9, fontWeight: '700', marginTop: 2 },
  appointmentCopy: { flex: 1, minWidth: 0, gap: 3 },
  appointmentPatient: { color: theme.color.ink, fontSize: 13, fontWeight: '800' },
  appointmentMeta: { color: theme.color.muted, fontSize: 10, lineHeight: 14 },
  appointmentCode: { color: theme.color.green, fontSize: 10, fontWeight: '700' },
  appointmentStatus: { color: theme.color.inkSoft, fontSize: 9, fontWeight: '700', textTransform: 'capitalize' },
  emptyActivity: { color: theme.color.muted, fontSize: 12, lineHeight: 18, paddingVertical: 18 },
  quickTitle: { color: theme.color.ink, fontSize: 17, fontWeight: '800' },
  quickDescription: { color: theme.color.muted, fontSize: 12, lineHeight: 17, marginBottom: 3 },
  quickAction: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 13, backgroundColor: theme.color.ink },
  quickActionPrimaryText: { color: theme.color.white, fontSize: 12, fontWeight: '800' },
  quickActionSecondary: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12, borderWidth: 1, borderColor: theme.color.line, borderRadius: 13, backgroundColor: theme.color.white },
  quickActionSecondaryText: { color: theme.color.ink, fontSize: 12, fontWeight: '800' },
  quickActionPressed: { opacity: 0.8 },
  moduleGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  moduleCardPressable: { flexGrow: 0, minWidth: 150 },
  cardPressed: { opacity: 0.82, transform: [{ scale: 0.99 }] },
  moduleCard: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 9, padding: 9 },
  moduleIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.mint },
  moduleCardCopy: { flex: 1, gap: 3 },
  moduleCardLabel: { color: theme.color.ink, fontSize: 12, fontWeight: '800' },
  moduleCardDescription: { color: theme.color.muted, fontSize: 10, lineHeight: 14 },
  auditCard: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13 },
  auditIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: theme.color.mint, alignItems: 'center', justifyContent: 'center' },
  auditCopy: { flex: 1, gap: 2 },
  auditTitle: { color: theme.color.ink, fontSize: 13, fontWeight: '800' },
  auditDescription: { color: theme.color.muted, fontSize: 11, lineHeight: 15 },
});
