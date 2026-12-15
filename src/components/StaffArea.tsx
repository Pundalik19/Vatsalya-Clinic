import { router } from 'expo-router';
import { CalendarDays, CalendarOff, ClipboardPlus, History, KeyRound, LayoutDashboard, LogOut, ReceiptText, Settings2, Stethoscope, UsersRound, WalletCards } from 'lucide-react-native';
import { useEffect, useState, type PropsWithChildren } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useAuth } from '@/auth/AuthProvider';
import { AppButton, Notice } from '@/components/ui';
import { theme } from '@/constants/theme';
import { clinicBrand } from '@/constants/clinic-brand';
import { apiGet, isBackendConfigured } from '@/lib/api';
import type { ClinicDashboard, ClinicModule, ClinicModulePermissions } from '@/lib/tenant-access';

type NavigationItem = {
  label: string;
  path: string;
  icon: typeof LayoutDashboard;
  module?: ClinicModule;
  adminOnly?: boolean;
};

type WorkspaceAccessState = {
  tenantId: string;
  modulePermissions: Record<ClinicModule, ClinicModulePermissions> | null;
  sharedPermissions: ClinicDashboard['sharedPermissions'] | null;
  error: string | null;
};

const navigation: NavigationItem[] = [
  { label: 'Overview', path: '/admin/workspace', icon: LayoutDashboard },
  { label: 'Account & security', path: '/admin/account', icon: KeyRound },
  { label: 'Appointments', path: '/admin/modules/appointments', icon: CalendarDays, module: 'appointments' },
  { label: 'Block appointments', path: '/admin/appointment-blocks', icon: CalendarOff, module: 'appointments' },
  { label: 'Patients', path: '/admin/modules/patients', icon: UsersRound, module: 'patients' },
  { label: 'Visits', path: '/admin/modules/visits', icon: ClipboardPlus, module: 'visits' },
  { label: 'Prescriptions', path: '/admin/prescriptions', icon: ClipboardPlus, module: 'prescriptions' },
  { label: 'Reports', path: '/admin/reports', icon: ClipboardPlus },
  { label: 'Revenue', path: '/admin/modules/revenue', icon: WalletCards, module: 'revenue' },
  { label: 'Expenses', path: '/admin/modules/expenses', icon: ReceiptText, module: 'expenses' },
  { label: 'Seminars', path: '/admin/modules/seminars', icon: CalendarDays, module: 'seminars' },
  { label: 'Settings', path: '/admin/settings', icon: Settings2, adminOnly: true },
  { label: 'Staff & access', path: '/admin/team', icon: UsersRound, adminOnly: true },
  { label: 'Activity log', path: '/admin/audit', icon: History },
];

export function StaffArea({
  children,
  active,
  title,
  requiresTenant = true,
}: PropsWithChildren<{ active: string; title: string; requiresTenant?: boolean }>) {
  const { width } = useWindowDimensions();
  const compact = width < 850;
  const { session, profile, memberships, activeTenant, loading, selectTenant, signOut: authSignOut } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [accessState, setAccessState] = useState<WorkspaceAccessState | null>(null);
  const isAdmin = activeTenant?.role === 'owner' || activeTenant?.role === 'admin';
  const canSwitchWorkspace = isAdmin && memberships.length > 1;
  const activeTenantId = activeTenant?.id;

  useEffect(() => {
    let active = true;
    if (!requiresTenant || !activeTenantId || isAdmin) {
      return () => { active = false; };
    }
    void apiGet<{
      permissions?: Record<ClinicModule, ClinicModulePermissions>;
      counts: Record<ClinicModule, number | null>;
      sharedPermissions?: ClinicDashboard['sharedPermissions'];
    }>('mt-dashboard').then((response) => {
      if (!active) return;
      const modulePermissions = response.permissions ?? Object.fromEntries(
        Object.entries(response.counts).map(([module, count]) => [
          module,
          { view: count !== null, create: false, update: false, delete: false },
        ]),
      ) as Record<ClinicModule, ClinicModulePermissions>;
      setAccessState({
        tenantId: activeTenantId,
        modulePermissions,
        sharedPermissions: response.sharedPermissions ?? { 'clinics.view': false, 'audit.view': false, 'reports.view': false },
        error: null,
      });
    }).catch((loadError: unknown) => {
      if (!active) return;
      setAccessState({
        tenantId: activeTenantId,
        modulePermissions: null,
        sharedPermissions: null,
        error: loadError instanceof Error ? loadError.message : 'Could not load your workspace access.',
      });
    });
    return () => { active = false; };
  }, [activeTenantId, isAdmin, requiresTenant]);

  const signOut = async () => {
    setSigningOut(true);
    setSignOutError(null);
    try {
      await authSignOut();
      router.replace('/');
    } catch (error) {
      setSignOutError(`Could not sign out: ${error instanceof Error ? error.message : 'unknown server error'}`);
    } finally {
      setSigningOut(false);
    }
  };

  const switchWorkspace = async (tenantId: string) => {
    setWorkspaceError(null);
    try {
      await selectTenant(tenantId);
      setWorkspaceMenuOpen(false);
      router.replace('/admin/workspace');
    } catch (switchError) {
      setWorkspaceError(switchError instanceof Error ? switchError.message : 'Could not switch clinic workspaces.');
    }
  };

  if (!isBackendConfigured) {
    return (
      <View style={styles.center}>
        <Notice>Connect the {clinicBrand.appName} API and its dedicated MySQL database before staff sign in.</Notice>
        <AppButton onPress={() => router.push('/login')}>Sign in</AppButton>
      </View>
    );
  }
  if (loading) {
    return <View style={styles.center}><Text style={styles.loadingText}>Opening your secure workspace…</Text></View>;
  }
  if (!session) {
    return (
      <View style={styles.center}>
        <Text style={styles.guardTitle}>Sign in to continue</Text>
        <Text style={styles.guardCopy}>The doctor workspace is available only to authorised accounts.</Text>
        <AppButton onPress={() => router.push('/login')}>Go to secure sign-in</AppButton>
      </View>
    );
  }
  if (requiresTenant && memberships.length === 0) {
    return (
      <View style={styles.center}>
        <Text style={styles.guardTitle}>Set up your clinic workspace</Text>
        <Text style={styles.guardCopy}>Create the {clinicBrand.appName} workspace or ask a clinic administrator to add your account.</Text>
        <AppButton onPress={() => router.replace('/admin/setup')}>Set up a clinic</AppButton>
      </View>
    );
  }
  if (requiresTenant && !activeTenant) {
    return (
      <View style={styles.center}>
        <Text style={styles.guardTitle}>Choose a clinic</Text>
        <Text style={styles.guardCopy}>Your account has access to more than one clinic workspace.</Text>
        {memberships.map((tenant) => (
          <AppButton key={tenant.id} variant="outline" onPress={() => void selectTenant(tenant.id)}>
            {tenant.name} · {tenant.role}
          </AppButton>
        ))}
      </View>
    );
  }
  const tenantAccess = accessState && accessState.tenantId === activeTenantId ? accessState : null;
  const visibleNavigation = navigation.filter((item) => {
    if (item.adminOnly && !isAdmin) return false;
    if (item.module && !isAdmin) return Boolean(tenantAccess?.modulePermissions?.[item.module]?.view);
    if (item.label === 'Activity log' && !isAdmin) return Boolean(tenantAccess?.sharedPermissions?.['audit.view']);
    if (item.label === 'Reports' && !isAdmin) {
      return Boolean(
        tenantAccess?.sharedPermissions?.['reports.view']
        && tenantAccess.modulePermissions?.appointments.view
        && tenantAccess.modulePermissions?.revenue.view
        && tenantAccess.modulePermissions?.expenses.view,
      );
    }
    return true;
  });
  const accessError = tenantAccess?.error;

  return (
    <View style={styles.workspace}>
      <View style={[styles.topbar, compact && styles.topbarCompact]}>
        <Pressable onPress={() => router.replace('/')} style={styles.brand}>
          <View style={styles.brandMark}><Stethoscope size={22} color={theme.color.green} /></View>
          <View>
            <Text style={styles.brandName}>{activeTenant?.name ?? clinicBrand.appName}</Text>
            <Text style={styles.brandCaption}>{clinicBrand.id === 'dr-tanvi' ? 'OPHTHALMOLOGY' : 'MOTHER & CHILD CARE'}</Text>
          </View>
        </Pressable>
        <View style={[styles.topRight, compact && styles.topRightCompact]}>
          {!compact ? (
            <View>
              <Text style={styles.welcome}>Good day{profile?.full_name ? `, ${profile.full_name}` : ''}</Text>
              <Text style={styles.role}>{activeTenant?.role.toUpperCase() ?? profile?.role.toUpperCase()} ACCESS</Text>
            </View>
          ) : null}
          {canSwitchWorkspace ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: workspaceMenuOpen }}
              onPress={() => setWorkspaceMenuOpen((open) => !open)}
              style={[styles.switchWorkspace, compact && styles.switchWorkspaceCompact]}
            >
              <Text style={styles.switchWorkspaceText}>{compact ? 'Switch' : 'Switch workspace'}</Text>
            </Pressable>
          ) : null}
          <Pressable accessibilityRole="button" accessibilityLabel="Sign out" onPress={() => void signOut()} disabled={signingOut} style={styles.signOut}>
            <LogOut size={15} color={theme.color.ink} />
            {!compact ? <Text style={styles.signOutText}>{signingOut ? 'Signing out…' : 'Sign out'}</Text> : null}
          </Pressable>
        </View>
      </View>
      {workspaceMenuOpen ? (
        <View style={styles.workspacePicker}>
          <Text style={styles.workspacePickerTitle}>Choose a clinic workspace</Text>
          {memberships.map((tenant) => (
            <Pressable
              key={tenant.id}
              accessibilityRole="button"
              accessibilityState={{ selected: tenant.id === activeTenantId }}
              onPress={() => void switchWorkspace(tenant.id)}
              style={[styles.workspaceOption, tenant.id === activeTenantId && styles.workspaceOptionActive]}
            >
              <Text style={styles.workspaceOptionName}>{tenant.name}</Text>
              <Text style={styles.workspaceOptionDetail}>{tenant.slug} · {tenant.role}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {workspaceError ? <View style={styles.signOutNotice}><Notice tone="error">{workspaceError}</Notice></View> : null}
      {signOutError ? <View style={styles.signOutNotice}><Notice tone="error">{signOutError}</Notice></View> : null}
      <View style={[styles.body, compact && styles.bodyCompact]}>
        {!compact ? (
          <View style={styles.sidebar}>
            <ScrollView style={styles.sidebarScroll} showsVerticalScrollIndicator>
              {visibleNavigation.map((item) => {
                const Icon = item.icon;
                return (
                  <Pressable
                    accessibilityRole="button"
                    key={item.label}
                    onPress={() => router.push(item.path as never)}
                    style={[styles.sideLink, active === item.label && styles.sideLinkActive]}
                  >
                    <Icon size={19} color={active === item.label ? theme.color.white : theme.color.muted} />
                    <Text style={[styles.sideText, active === item.label && styles.sideTextActive]}>{item.label}</Text>
                  </Pressable>
                );
              })}
              <View style={styles.sidebarNote}>
                <Text style={styles.sidebarNoteTitle}>{activeTenant?.name ?? 'Clinic workspace setup'}</Text>
                <Text style={styles.sidebarNoteText}>{clinicBrand.appName} data stays within this workspace.</Text>
              </View>
            </ScrollView>
          </View>
        ) : null}
        <ScrollView
          style={styles.mainScroll}
          contentContainerStyle={[styles.content, compact && styles.contentCompact]}
          showsVerticalScrollIndicator
          keyboardShouldPersistTaps="handled"
        >
          {accessError ? <Notice tone="error">{accessError}</Notice> : null}
          <View style={styles.pageHeading}>
            <Text style={styles.pageEyebrow}>{clinicBrand.appName} · SECURE STAFF PORTAL</Text>
            <Text style={styles.pageTitle}>{title}</Text>
          </View>
          {children}
        </ScrollView>
      </View>
      {compact ? (
        <View style={styles.mobileNavContainer}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.mobileNav}>
            {visibleNavigation.map((item) => {
              const Icon = item.icon;
              return (
                <Pressable
                  accessibilityRole="button"
                  key={item.label}
                  onPress={() => router.push(item.path as never)}
                  style={[styles.mobileNavItem, active === item.label && styles.mobileNavItemActive]}
                >
                  <Icon size={16} color={active === item.label ? theme.color.white : theme.color.ink} />
                  <Text style={[styles.mobileNavText, active === item.label && styles.mobileNavTextActive]}>{item.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  workspace: { flex: 1, minHeight: '100%', backgroundColor: theme.color.adminBackground },
  center: { flex: 1, minHeight: 450, maxWidth: 450, alignSelf: 'center', justifyContent: 'center', alignItems: 'center', padding: 28, gap: 15 },
  loadingText: { color: theme.color.muted, fontSize: 13 },
  guardTitle: { color: theme.color.ink, fontSize: 24, fontWeight: '700', textAlign: 'center' },
  guardCopy: { color: theme.color.muted, fontSize: 13, lineHeight: 20, textAlign: 'center', marginBottom: 8 },
  topbar: { height: 75, backgroundColor: theme.color.white, borderBottomWidth: 1, borderColor: theme.color.line, paddingHorizontal: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  topbarCompact: { height: 64, paddingHorizontal: 17 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandMark: { width: 37, height: 37, alignItems: 'center', justifyContent: 'center' },
  brandLogo: { width: 37, height: 37 },
  brandName: { color: theme.color.ink, fontSize: 15, fontWeight: '800' },
  brandCaption: { color: theme.color.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1.15, marginTop: 2 },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  topRightCompact: { gap: 8 },
  welcome: { color: theme.color.ink, fontSize: 15, fontWeight: '700', textAlign: 'right' },
  role: { color: theme.color.muted, fontSize: 12, letterSpacing: 1, textAlign: 'right', marginTop: 3 },
  signOut: { minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 7, borderWidth: 1, borderColor: theme.color.line, borderRadius: 12, paddingHorizontal: 12 },
  signOutText: { color: theme.color.ink, fontSize: 14, fontWeight: '700' },
  switchWorkspace: { minHeight: 42, justifyContent: 'center', borderWidth: 1, borderColor: theme.color.line, borderRadius: 12, paddingHorizontal: 12 },
  switchWorkspaceCompact: { paddingHorizontal: 8 },
  switchWorkspaceText: { color: theme.color.ink, fontSize: 13, fontWeight: '700' },
  workspacePicker: { gap: 8, padding: 14, borderBottomWidth: 1, borderColor: theme.color.line, backgroundColor: theme.color.white },
  workspacePickerTitle: { color: theme.color.ink, fontSize: 14, fontWeight: '800', marginBottom: 2 },
  workspaceOption: { gap: 2, borderWidth: 1, borderColor: theme.color.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9 },
  workspaceOptionActive: { borderColor: theme.color.green, backgroundColor: theme.color.mint },
  workspaceOptionName: { color: theme.color.ink, fontSize: 13, fontWeight: '700' },
  workspaceOptionDetail: { color: theme.color.muted, fontSize: 11 },
  signOutNotice: { paddingHorizontal: 20, paddingTop: 12 },
  body: { flex: 1, minHeight: 0, width: '100%', maxWidth: 1440, alignSelf: 'center', flexDirection: 'row' },
  bodyCompact: { paddingBottom: 0 },
  sidebar: { width: 218, minHeight: 0, paddingHorizontal: 16, paddingTop: 25, borderRightWidth: 1, borderColor: theme.color.line, backgroundColor: theme.color.adminBackground },
  sidebarScroll: { flex: 1, minHeight: 0 },
  sideLink: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 14, paddingHorizontal: 13, borderRadius: 12, marginBottom: 5 },
  sideLinkActive: { backgroundColor: theme.color.ink },
  sideText: { color: theme.color.inkSoft, fontSize: 14, fontWeight: '600' },
  sideTextActive: { color: theme.color.white },
  sidebarNote: { backgroundColor: theme.color.mint, padding: 14, borderRadius: 14, marginTop: 24 },
  sidebarNoteTitle: { color: theme.color.ink, fontSize: 14, fontWeight: '800' },
  sidebarNoteText: { color: theme.color.muted, fontSize: 13, lineHeight: 19, marginTop: 5 },
  mainScroll: { flex: 1, minWidth: 0, minHeight: 0, backgroundColor: theme.color.adminBackground },
  content: { flexGrow: 1, minWidth: 0, padding: 28, paddingBottom: 45, maxWidth: 1200, width: '100%', alignSelf: 'center' },
  contentCompact: { paddingHorizontal: 16, paddingTop: 18, paddingBottom: 88 },
  pageHeading: { marginBottom: 23, gap: 5 },
  pageEyebrow: { color: theme.color.green, fontSize: 11, fontWeight: '800', letterSpacing: 1.4 },
  pageTitle: { color: theme.color.ink, fontSize: 28, fontWeight: '600', letterSpacing: -0.5 },
  mobileNavContainer: { height: 68, backgroundColor: theme.color.white, borderTopWidth: 1, borderColor: theme.color.line, justifyContent: 'center', zIndex: 10 },
  mobileNav: { paddingHorizontal: 8, paddingVertical: 7, gap: 5 },
  mobileNavItem: { minWidth: 70, alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 11 },
  mobileNavItemActive: { backgroundColor: theme.color.ink },
  mobileNavText: { color: theme.color.ink, fontSize: 12, fontWeight: '700' },
  mobileNavTextActive: { color: theme.color.white },
});
