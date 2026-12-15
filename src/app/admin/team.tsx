import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAuth, type TenantMembership } from '@/auth/AuthProvider';
import { StaffArea } from '@/components/StaffArea';
import { AppButton, Card, Field, Notice } from '@/components/ui';
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '@/lib/api';
import { clinicBrand, type ClinicSpecialty } from '@/constants/clinic-brand';
import { theme } from '@/constants/theme';

type DoctorSpecialty = ClinicSpecialty | 'both';
type Member = {
  id: number | string;
  user_id: string;
  full_name: string | null;
  phone: string;
  role: TenantMembership['role'];
  clinical_specialty: DoctorSpecialty | null;
  is_active: number | boolean;
};
type Domain = {
  id: string;
  hostname: string;
  verification_token: string;
  is_verified: number | boolean;
};
type PermissionResponse = {
  role: string;
  permissions: string[];
  defaults: string[];
  overrides: { permission_code: string; is_allowed: number | boolean }[];
};

const permissionGroups = [
  { code: 'appointments', label: 'Appointments' },
  { code: 'patients', label: 'Patients' },
  { code: 'visits', label: 'Clinical visits' },
  { code: 'prescriptions', label: 'Prescriptions' },
  { code: 'reports', label: 'Reports' },
  { code: 'revenue', label: 'Revenue & payments' },
  { code: 'expenses', label: 'Expenses' },
  { code: 'seminars', label: 'Seminars' },
  { code: 'clinics', label: 'Clinic details' },
  { code: 'audit', label: 'Activity log' },
] as const;
const permissionActions = [
  { code: 'view', label: 'View' },
  { code: 'create', label: 'Add' },
  { code: 'update', label: 'Edit' },
  { code: 'delete', label: 'Delete' },
  { code: 'master.manage', label: 'Dose master' },
] as const;

const staffRoles: Member['role'][] = ['admin', 'doctor', 'receptionist', 'custom'];
const doctorSpecialtyOptions: { value: DoctorSpecialty; label: string }[] = [
  ...clinicBrand.appointmentSpecialties.map(({ value, label }) => ({ value, label })),
  ...(clinicBrand.id === 'vatsalya' ? [{ value: 'both' as const, label: 'Both' }] : []),
];
const roleDescriptions: Partial<Record<Member['role'], string>> = {
  admin: 'Full access to every clinic feature. Use this role only for trusted clinic administrators.',
  doctor: 'Clinical visits, patient records and appointments. Financial and other access can be adjusted with Rights.',
  receptionist: 'Appointments and basic patient registration by default. Clinical notes, revenue and expenses stay restricted unless an administrator changes Rights.',
  custom: 'No feature access by default. Add only the modules and actions this staff member needs with Rights.',
};

export default function ClinicTeamScreen() {
  const { activeTenant } = useAuth();
  const [members, setMembers] = useState<Member[]>([]);
  const [domains, setDomains] = useState<Domain[]>([]);
  const [permissions, setPermissions] = useState<Record<string, boolean>>({});
  const [permissionNames, setPermissionNames] = useState<string[]>([]);
  const [permissionRole, setPermissionRole] = useState<string | null>(null);
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [phone, setPhone] = useState('');
  const [accountMode, setAccountMode] = useState<'new' | 'existing'>('new');
  const [fullName, setFullName] = useState('');
  const [initialPassword, setInitialPassword] = useState('');
  const [role, setRole] = useState<Member['role']>('receptionist');
  const [doctorSpecialty, setDoctorSpecialty] = useState<DoctorSpecialty | null>(null);
  const [hostname, setHostname] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isAdmin = activeTenant?.role === 'owner' || activeTenant?.role === 'admin';

  const loadTeam = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { members: nextMembers } = await apiGet<{ members: Member[] }>('tenant-members');
      setMembers(nextMembers);
      if (isAdmin) {
        const { domains: nextDomains } = await apiGet<{ domains: Domain[] }>('tenant-domains');
        setDomains(nextDomains);
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load clinic access settings.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadTeam();
    });
    return () => { active = false; };
  }, [loadTeam]);

  const addMember = async () => {
    if (accountMode === 'new' && !fullName.trim()) {
      setError('Enter the new staff member’s full name.');
      return;
    }
    if (accountMode === 'new' && Array.from(initialPassword).length < 10) {
      setError('Set an initial password with at least 10 characters.');
      return;
    }
    if (role === 'doctor' && !doctorSpecialty) {
      setError(`Assign this doctor to ${clinicBrand.appointmentSpecialties.map((item) => item.label.toLowerCase()).join(' or ')} before adding them.`);
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const { created_account: createdAccount } = await apiPost<{ created_account: boolean }>('tenant-members', {
        phone: phone.replace(/\D/g, ''),
        role,
        clinical_specialty: role === 'doctor' ? doctorSpecialty : null,
        ...(accountMode === 'new' ? { full_name: fullName.trim(), password: initialPassword } : {}),
      });
      setPhone('');
      setFullName('');
      setInitialPassword('');
      setDoctorSpecialty(null);
      setNotice(createdAccount
        ? 'Staff account created and clinic access granted. Share the temporary password securely.'
        : 'Existing account added to this clinic workspace.');
      await loadTeam();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not add this staff member.');
    } finally {
      setSaving(false);
    }
  };

  const updateDoctorSpecialty = async (member: Member, specialty: DoctorSpecialty) => {
    setError(null);
    setNotice(null);
    try {
      await apiPatch('tenant-member-specialty', {
        user_id: member.user_id,
        clinical_specialty: specialty,
      });
      setNotice(`Appointment specialty updated for ${member.full_name || member.phone}.`);
      await loadTeam();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not update this doctor specialty.');
    }
  };

  const toggleMember = (member: Member) => {
    const active = Boolean(Number(member.is_active));
    Alert.alert(
      `${active ? 'Deactivate' : 'Reactivate'} ${member.full_name || member.phone}?`,
      active ? 'They will lose access to this clinic workspace.' : 'They will regain access with their current clinic role.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: active ? 'Deactivate' : 'Reactivate',
          style: active ? 'destructive' : 'default',
          onPress: () => {
            void apiPatch('tenant-member-status', { user_id: member.user_id, is_active: !active })
              .then(loadTeam)
              .catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : 'Could not update staff access.'));
          },
        },
      ],
    );
  };

  const editPermissions = async (member: Member) => {
    setError(null);
    setSelectedMember(member);
    try {
      const response = await apiGet<PermissionResponse>('tenant-member-permissions', { user_id: member.user_id });
      const next = Object.fromEntries(response.permissions.map((permission) => [permission, response.defaults.includes(permission)]));
      for (const override of response.overrides) next[override.permission_code] = Boolean(Number(override.is_allowed));
      setPermissionRole(response.role);
      setPermissionNames(response.permissions);
      setPermissions(next);
    } catch (requestError) {
      setSelectedMember(null);
      setError(requestError instanceof Error ? requestError.message : 'Could not load this member’s permissions.');
    }
  };

  const savePermissions = async () => {
    if (!selectedMember) return;
    setSaving(true);
    setError(null);
    try {
      await apiPut('tenant-member-permissions', { permissions }, { user_id: selectedMember.user_id });
      setNotice(`Permissions updated for ${selectedMember.full_name || selectedMember.phone}.`);
      setSelectedMember(null);
      setPermissionRole(null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not save permissions.');
    } finally {
      setSaving(false);
    }
  };

  const addDomain = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await apiPost<{ domain: Domain; verification_record: string }>('tenant-domains', { hostname: hostname.trim() });
      setDomains((current) => [response.domain, ...current]);
      setNotice(`Add a DNS TXT record named ${response.verification_record} with the value ${response.domain.verification_token}, then verify it here.`);
      setHostname('');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not add this domain.');
    } finally {
      setSaving(false);
    }
  };

  const verifyDomain = async (domain: Domain) => {
    setError(null);
    try {
      await apiPost('tenant-domain-verify', {}, { id: domain.id });
      setNotice(`${domain.hostname} has been verified.`);
      await loadTeam();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not verify the domain.');
    }
  };

  const removeDomain = (domain: Domain) => Alert.alert(
    'Remove clinic domain?',
    `${domain.hostname} will no longer open this clinic workspace.`,
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          void apiDelete('tenant-domains', { id: domain.id })
            .then(loadTeam)
            .catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : 'Could not remove the domain.'));
        },
      },
    ],
  );

  return (
    <StaffArea active="Staff & access" title="Staff & access">
      <View style={styles.content}>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {notice ? <Notice tone="success">{notice}</Notice> : null}

        {isAdmin ? (
          <Card>
            <Text style={styles.sectionTitle}>Create or add clinic staff</Text>
            <Text style={styles.copy}>New staff accounts are created privately here and receive only the clinic role and feature access you assign.</Text>
            <View style={styles.roles}>
              {([
                ['new', 'Create new account'],
                ['existing', 'Add existing account'],
              ] as const).map(([value, label]) => (
                <Pressable
                  key={value}
                  accessibilityRole="button"
                  accessibilityState={{ selected: accountMode === value }}
                  onPress={() => setAccountMode(value)}
                  style={[styles.roleChip, accountMode === value && styles.roleChipSelected]}
                >
                  <Text style={[styles.roleText, accountMode === value && styles.roleTextSelected]}>{label}</Text>
                </Pressable>
              ))}
            </View>
            {accountMode === 'new' ? (
              <>
                <Field label="Staff full name" placeholder="Enter their full name" value={fullName} onChangeText={setFullName} autoCapitalize="words" maxLength={120} />
                <Field
                  label="Temporary password"
                  placeholder="At least 10 characters"
                  value={initialPassword}
                  onChangeText={setInitialPassword}
                  hint="Share this password privately. Staff can change it after signing in."
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={72}
                />
              </>
            ) : null}
            <Field label="Staff mobile number" placeholder="98765 43210" value={phone} onChangeText={(value) => setPhone(value.replace(/\D/g, '').slice(0, 10))} keyboardType="phone-pad" maxLength={10} />
            <Text style={styles.label}>Clinic role</Text>
            <View style={styles.roles}>
              {staffRoles.map((item) => (
                <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: role === item }} onPress={() => { setRole(item); if (item !== 'doctor') setDoctorSpecialty(null); }} style={[styles.roleChip, role === item && styles.roleChipSelected]}>
                  <Text style={[styles.roleText, role === item && styles.roleTextSelected]}>{item}</Text>
                </Pressable>
              ))}
            </View>
            {role === 'doctor' ? (
              <>
                <Text style={styles.label}>Appointment specialty</Text>
                <View style={styles.roles}>
                  {doctorSpecialtyOptions.map(({ value, label }) => (
                    <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: doctorSpecialty === value }} onPress={() => setDoctorSpecialty(value)} style={[styles.roleChip, doctorSpecialty === value && styles.roleChipSelected]}>
                      <Text style={[styles.roleText, doctorSpecialty === value && styles.roleTextSelected]}>{label}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : null}
            {roleDescriptions[role] ? <Text style={styles.roleDescription}>{roleDescriptions[role]}</Text> : null}
            <AppButton onPress={() => void addMember()} disabled={saving || phone.length !== 10 || (accountMode === 'new' && (!fullName.trim() || Array.from(initialPassword).length < 10)) || (role === 'doctor' && !doctorSpecialty)}>
              {saving ? 'Saving…' : accountMode === 'new' ? 'Create account & grant access' : 'Add existing account'}
            </AppButton>
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>Clinic team</Text>
          {loading ? <Text style={styles.copy}>Loading staff…</Text> : null}
          {!loading && members.length === 0 ? <Text style={styles.copy}>No active clinic members were found.</Text> : null}
          {members.map((member) => {
            const active = Boolean(Number(member.is_active));
            return (
              <View key={member.user_id} style={styles.memberRow}>
                <View style={styles.memberInfo}>
                  <Text style={styles.memberName}>{member.full_name || member.phone}</Text>
                  <Text style={styles.copy}>ID {member.id} · {member.phone} · {member.role}{active ? '' : ' · inactive'}</Text>
                  {member.role === 'doctor' ? (
                    <>
                      <Text style={styles.copy}>
                        Appointment specialty · {member.clinical_specialty === 'both'
                          ? 'Both sections'
                          : clinicBrand.appointmentSpecialties.find(({ value }) => value === member.clinical_specialty)?.label ?? 'Not assigned'}
                      </Text>
                      {isAdmin && active ? (
                        <View style={styles.specialtyChoices}>
                          {doctorSpecialtyOptions.map(({ value, label }) => (
                            <Pressable
                              key={value}
                              accessibilityRole="button"
                              accessibilityState={{ selected: member.clinical_specialty === value }}
                              onPress={() => void updateDoctorSpecialty(member, value)}
                              style={[styles.specialtyChoice, member.clinical_specialty === value && styles.specialtyChoiceActive]}
                            >
                              <Text style={[styles.specialtyChoiceText, member.clinical_specialty === value && styles.specialtyChoiceTextActive]}>{label}</Text>
                            </Pressable>
                          ))}
                        </View>
                      ) : null}
                    </>
                  ) : null}
                </View>
                {isAdmin && member.role !== 'owner' ? (
                  <View style={styles.memberActions}>
                    {member.role !== 'admin' ? <Pressable onPress={() => void editPermissions(member)}><Text style={styles.action}>Rights</Text></Pressable> : null}
                    <Pressable onPress={() => toggleMember(member)}><Text style={styles.actionDanger}>{active ? 'Disable' : 'Enable'}</Text></Pressable>
                  </View>
                ) : null}
              </View>
            );
          })}
        </Card>

        {selectedMember ? (
          <Card>
            <View style={styles.permissionsHeading}>
              <View style={styles.permissionsHeadingCopy}>
                <Text style={styles.sectionTitle}>Access rights</Text>
                <Text style={styles.copy}>{selectedMember.full_name || selectedMember.phone} · {permissionRole ?? selectedMember.role}</Text>
              </View>
              <View style={styles.permissionCount}>
                <Text style={styles.permissionCountValue}>{Object.values(permissions).filter(Boolean).length}/{permissionNames.length}</Text>
                <Text style={styles.permissionCountLabel}>ALLOWED</Text>
              </View>
            </View>
            <Text style={styles.copy}>Choose exactly what this team member can view, add, edit or delete. The API also enforces every permission.</Text>
            <Text style={styles.copy}>Prescription dose-master access is separate from permission to write prescriptions. Reports also require appointment, revenue and expense view rights.</Text>
            {permissionGroups.map((group) => {
              const groupPermissions = permissionNames.filter((permission) => permission.startsWith(`${group.code}.`));
              if (!groupPermissions.length) return null;
              return (
                <View key={group.code} style={styles.permissionGroup}>
                  <Text style={styles.permissionGroupTitle}>{group.label}</Text>
                  <View style={styles.permissionActions}>
                    {permissionActions.map((action) => {
                      const permission = `${group.code}.${action.code}`;
                      if (!groupPermissions.includes(permission)) return null;
                      const checked = Boolean(permissions[permission]);
                      return (
                        <Pressable
                          key={permission}
                          accessibilityRole="checkbox"
                          accessibilityLabel={action.code === 'master.manage'
                            ? 'Manage prescription medicine and dose master'
                            : `${action.label} ${group.label}`}
                          accessibilityState={{ checked }}
                          onPress={() => setPermissions((current) => ({ ...current, [permission]: !current[permission] }))}
                          style={[styles.permissionToggle, checked && styles.permissionToggleChecked]}
                        >
                          <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
                            {checked ? <Text style={styles.checkmark}>✓</Text> : null}
                          </View>
                          <Text style={[styles.permissionToggleText, checked && styles.permissionToggleTextChecked]}>{action.label}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              );
            })}
            <View style={styles.buttonRow}>
              <AppButton variant="outline" onPress={() => { setSelectedMember(null); setPermissionRole(null); }}>Cancel</AppButton>
              <AppButton onPress={() => void savePermissions()} disabled={saving}>{saving ? 'Saving…' : 'Save rights'}</AppButton>
            </View>
          </Card>
        ) : null}

        {isAdmin ? (
          <Card>
            <Text style={styles.sectionTitle}>Clinic domains</Text>
            <Text style={styles.copy}>Connect a domain or subdomain to this clinic’s booking site after pointing its DNS to your hosting provider.</Text>
            <Field label="Domain name" placeholder="appointments.example.com" value={hostname} onChangeText={setHostname} autoCapitalize="none" maxLength={253} />
            <AppButton onPress={() => void addDomain()} disabled={saving || !hostname.trim()}>{saving ? 'Saving…' : 'Add domain'}</AppButton>
            {domains.map((domain) => (
              <View key={domain.id} style={styles.domainRow}>
                <View style={styles.memberInfo}>
                  <Text style={styles.memberName}>{domain.hostname}</Text>
                  <Text style={styles.copy}>{Boolean(Number(domain.is_verified)) ? 'Verified' : 'Waiting for DNS verification'}</Text>
                  {!Boolean(Number(domain.is_verified)) ? (
                    <Text selectable style={styles.dnsText}>
                      TXT _{clinicBrand.tenantSlug}-clinic-verification.{domain.hostname} = {domain.verification_token}
                    </Text>
                  ) : null}
                </View>
                {!Boolean(Number(domain.is_verified)) ? <Pressable onPress={() => void verifyDomain(domain)}><Text style={styles.action}>Verify</Text></Pressable> : null}
                <Pressable onPress={() => removeDomain(domain)}><Text style={styles.actionDanger}>Remove</Text></Pressable>
              </View>
            ))}
          </Card>
        ) : null}
      </View>
    </StaffArea>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingBottom: 24 },
  sectionTitle: { color: theme.color.ink, fontSize: 18, fontWeight: '700', marginBottom: 4 },
  copy: { color: theme.color.muted, fontSize: 13, lineHeight: 19 },
  label: { color: theme.color.ink, fontWeight: '700', fontSize: 14, marginBottom: 8 },
  roles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 },
  roleChip: { borderWidth: 1, borderColor: theme.color.line, borderRadius: 18, paddingHorizontal: 13, paddingVertical: 9 },
  roleChipSelected: { backgroundColor: theme.color.mint, borderColor: theme.color.green },
  roleText: { color: theme.color.muted, fontSize: 13, textTransform: 'capitalize' },
  roleTextSelected: { color: theme.color.green, fontWeight: '700' },
  roleDescription: { color: theme.color.muted, fontSize: 12, lineHeight: 18, marginTop: -8, marginBottom: 14 },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 13, borderTopWidth: 1, borderTopColor: theme.color.line },
  memberInfo: { flex: 1, gap: 3 },
  specialtyChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  specialtyChoice: { borderWidth: 1, borderColor: theme.color.line, borderRadius: 16, paddingHorizontal: 9, paddingVertical: 6 },
  specialtyChoiceActive: { backgroundColor: theme.color.ink, borderColor: theme.color.ink },
  specialtyChoiceText: { color: theme.color.inkSoft, fontSize: 10, fontWeight: '700' },
  specialtyChoiceTextActive: { color: theme.color.white },
  memberName: { color: theme.color.ink, fontSize: 14, fontWeight: '700' },
  memberActions: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  action: { color: theme.color.green, fontSize: 13, fontWeight: '700', paddingVertical: 8 },
  actionDanger: { color: theme.color.danger, fontSize: 13, fontWeight: '700', paddingVertical: 8 },
  permissionsHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 10 },
  permissionsHeadingCopy: { flex: 1 },
  permissionCount: { minWidth: 70, alignItems: 'center', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 12, backgroundColor: theme.color.mint },
  permissionCountValue: { color: theme.color.ink, fontSize: 14, fontWeight: '800' },
  permissionCountLabel: { color: theme.color.muted, fontSize: 8, fontWeight: '800', letterSpacing: 0.8, marginTop: 2 },
  permissionGroup: { gap: 8, paddingVertical: 12, borderTopWidth: 1, borderTopColor: theme.color.line },
  permissionGroupTitle: { color: theme.color.ink, fontSize: 13, fontWeight: '800' },
  permissionActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  permissionToggle: { flexGrow: 1, flexBasis: 105, minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 9, borderRadius: 11, backgroundColor: theme.color.paper, borderWidth: 1, borderColor: theme.color.line },
  permissionToggleChecked: { backgroundColor: theme.color.mint, borderColor: theme.color.mintDark },
  permissionToggleText: { color: theme.color.muted, fontSize: 11, fontWeight: '700' },
  permissionToggleTextChecked: { color: theme.color.green },
  checkbox: { width: 22, height: 22, borderWidth: 1, borderColor: theme.color.line, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  checkboxChecked: { backgroundColor: theme.color.green, borderColor: theme.color.green },
  checkmark: { color: theme.color.white, fontWeight: '800', fontSize: 15 },
  buttonRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 16 },
  domainRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, borderTopWidth: 1, borderTopColor: theme.color.line },
  dnsText: { color: theme.color.muted, fontSize: 11, lineHeight: 16, marginTop: 3 },
});
