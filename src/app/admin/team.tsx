import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAuth, type TenantMembership } from '@/auth/AuthProvider';
import { StaffArea } from '@/components/StaffArea';
import { AppButton, Card, Field, Notice } from '@/components/ui';
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '@/lib/api';
import { theme } from '@/constants/theme';

type Member = {
  user_id: string;
  full_name: string | null;
  phone: string;
  role: TenantMembership['role'];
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

const staffRoles: Member['role'][] = ['admin', 'doctor', 'receptionist', 'custom'];

export default function ClinicTeamScreen() {
  const { activeTenant } = useAuth();
  const [members, setMembers] = useState<Member[]>([]);
  const [domains, setDomains] = useState<Domain[]>([]);
  const [permissions, setPermissions] = useState<Record<string, boolean>>({});
  const [permissionNames, setPermissionNames] = useState<string[]>([]);
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<Member['role']>('receptionist');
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
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiPost('tenant-members', { phone: phone.replace(/\D/g, ''), role });
      setPhone('');
      setNotice('Staff access saved. They can sign in to this clinic workspace now.');
      await loadTeam();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not add this staff member.');
    } finally {
      setSaving(false);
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
    <StaffArea active="Staff & domains" title="Staff & domains">
      <View style={styles.content}>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {notice ? <Notice tone="success">{notice}</Notice> : null}

        {isAdmin ? (
          <Card>
            <Text style={styles.sectionTitle}>Invite clinic staff</Text>
            <Text style={styles.copy}>Staff must create an account with their mobile number before you can add them here.</Text>
            <Field label="Staff mobile number" placeholder="98765 43210" value={phone} onChangeText={(value) => setPhone(value.replace(/\D/g, '').slice(0, 10))} keyboardType="phone-pad" maxLength={10} />
            <Text style={styles.label}>Clinic role</Text>
            <View style={styles.roles}>
              {staffRoles.map((item) => (
                <Pressable key={item} onPress={() => setRole(item)} style={[styles.roleChip, role === item && styles.roleChipSelected]}>
                  <Text style={[styles.roleText, role === item && styles.roleTextSelected]}>{item}</Text>
                </Pressable>
              ))}
            </View>
            <AppButton onPress={() => void addMember()} disabled={saving || phone.length !== 10}>{saving ? 'Adding…' : 'Add staff member'}</AppButton>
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
                  <Text style={styles.copy}>{member.phone} · {member.role}{active ? '' : ' · inactive'}</Text>
                </View>
                {isAdmin && member.role !== 'owner' ? (
                  <View style={styles.memberActions}>
                    <Pressable onPress={() => void editPermissions(member)}><Text style={styles.action}>Rights</Text></Pressable>
                    <Pressable onPress={() => toggleMember(member)}><Text style={styles.actionDanger}>{active ? 'Disable' : 'Enable'}</Text></Pressable>
                  </View>
                ) : null}
              </View>
            );
          })}
        </Card>

        {selectedMember ? (
          <Card>
            <Text style={styles.sectionTitle}>Module rights: {selectedMember.full_name || selectedMember.phone}</Text>
            <Text style={styles.copy}>Turn each action on or off for this staff member. A disabled action is denied by the API.</Text>
            {permissionNames.map((permission) => (
              <Pressable
                key={permission}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: Boolean(permissions[permission]) }}
                onPress={() => setPermissions((current) => ({ ...current, [permission]: !current[permission] }))}
                style={styles.permissionRow}
              >
                <View style={[styles.checkbox, permissions[permission] && styles.checkboxChecked]}>
                  {permissions[permission] ? <Text style={styles.checkmark}>✓</Text> : null}
                </View>
                <Text style={styles.permissionText}>{permission.replace('.', ' · ')}</Text>
              </Pressable>
            ))}
            <View style={styles.buttonRow}>
              <AppButton variant="outline" onPress={() => setSelectedMember(null)}>Cancel</AppButton>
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
                      TXT _vatsalya-clinic-verification.{domain.hostname} = {domain.verification_token}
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
  sectionTitle: { color: theme.color.ink, fontSize: 18, fontWeight: '700', marginBottom: 7 },
  copy: { color: theme.color.muted, fontSize: 13, lineHeight: 19 },
  label: { color: theme.color.ink, fontWeight: '700', fontSize: 14, marginBottom: 8 },
  roles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 },
  roleChip: { borderWidth: 1, borderColor: theme.color.line, borderRadius: 18, paddingHorizontal: 13, paddingVertical: 9 },
  roleChipSelected: { backgroundColor: theme.color.mint, borderColor: theme.color.green },
  roleText: { color: theme.color.muted, fontSize: 13, textTransform: 'capitalize' },
  roleTextSelected: { color: theme.color.green, fontWeight: '700' },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 13, borderTopWidth: 1, borderTopColor: theme.color.line },
  memberInfo: { flex: 1, gap: 3 },
  memberName: { color: theme.color.ink, fontSize: 14, fontWeight: '700' },
  memberActions: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  action: { color: theme.color.green, fontSize: 13, fontWeight: '700', paddingVertical: 8 },
  actionDanger: { color: theme.color.danger, fontSize: 13, fontWeight: '700', paddingVertical: 8 },
  permissionRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: theme.color.line },
  checkbox: { width: 22, height: 22, borderWidth: 1, borderColor: theme.color.line, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  checkboxChecked: { backgroundColor: theme.color.green, borderColor: theme.color.green },
  checkmark: { color: theme.color.white, fontWeight: '800', fontSize: 15 },
  permissionText: { color: theme.color.ink, fontSize: 13, textTransform: 'capitalize' },
  buttonRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 16 },
  domainRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, borderTopWidth: 1, borderTopColor: theme.color.line },
  dnsText: { color: theme.color.muted, fontSize: 11, lineHeight: 16, marginTop: 3 },
});
