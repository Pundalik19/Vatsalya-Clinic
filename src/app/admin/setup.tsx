import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { StaffArea } from '@/components/StaffArea';
import { AppButton, Card, Field, Notice } from '@/components/ui';
import { theme } from '@/constants/theme';
import { apiPost } from '@/lib/api';
import { useAuth } from '@/auth/AuthProvider';

function slugify(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 63);
}

export default function ClinicSetupScreen() {
  const { memberships, refreshMemberships } = useAuth();
  const [practiceName, setPracticeName] = useState('');
  const [clinicName, setClinicName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [mapUrl, setMapUrl] = useState('');
  const [slug, setSlug] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (memberships.length > 0) router.replace('/admin/workspace');
  }, [memberships.length]);

  if (memberships.length > 0) {
    return null;
  }

  const createWorkspace = async () => {
    setSaving(true);
    setError(null);
    try {
      await apiPost('tenant-create', {
        name: practiceName.trim(),
        slug: slugify(slug || practiceName),
        clinic_name: clinicName.trim(),
        address: address.trim(),
        phone: phone.trim(),
        map_url: mapUrl.trim() || undefined,
      });
      await refreshMemberships();
      router.replace('/admin/workspace');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not create the clinic workspace.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <StaffArea active="" title="Create a clinic workspace" requiresTenant={false}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Card>
          <Text style={styles.heading}>A separate workspace for your practice.</Text>
          <Text style={styles.description}>
            You will be the owner. Add your first location now; staff and other branches can be managed afterward.
          </Text>
          {error ? <Notice tone="error">{error}</Notice> : null}
          <Field label="Practice / business name" placeholder="Your clinic or business name" value={practiceName} onChangeText={(value) => {
            setPracticeName(value);
            if (!slug) setSlug(slugify(value));
            if (!clinicName) setClinicName(value);
          }} maxLength={160} />
          <Field label="Workspace web name" placeholder="vatsalya-clinic" value={slug} onChangeText={setSlug} autoCapitalize="none" maxLength={63} hint={`${slugify(slug || practiceName)}.yourproduct.com`} />
          <Field label="First clinic / location name" placeholder="Your first clinic location" value={clinicName} onChangeText={setClinicName} maxLength={120} />
          <Field label="Clinic address" placeholder="Street, city, postal code" value={address} onChangeText={setAddress} maxLength={255} />
          <Field label="Clinic phone" placeholder="Clinic contact number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={32} />
          <Field label="Google Maps link (optional)" placeholder="https://maps.google.com/..." value={mapUrl} onChangeText={setMapUrl} autoCapitalize="none" maxLength={500} />
          <AppButton onPress={() => void createWorkspace()} disabled={saving || !practiceName.trim() || !clinicName.trim() || !address.trim() || !phone.trim()}>
            {saving ? 'Creating workspace…' : 'Create clinic workspace'}
          </AppButton>
        </Card>
      </ScrollView>
    </StaffArea>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingBottom: 30 },
  heading: { color: theme.color.ink, fontSize: 24, fontWeight: '700', marginBottom: 8 },
  description: { color: theme.color.muted, fontSize: 15, lineHeight: 22, marginBottom: 22 },
});
