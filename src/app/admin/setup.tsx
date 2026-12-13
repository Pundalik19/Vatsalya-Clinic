import { router } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useAuth } from '@/auth/AuthProvider';
import { StaffArea } from '@/components/StaffArea';
import { Card } from '@/components/ui';
import { theme } from '@/constants/theme';

export default function ClinicSetupScreen() {
  const { memberships } = useAuth();

  useEffect(() => {
    if (memberships.length > 0) router.replace('/admin/workspace');
  }, [memberships.length]);

  if (memberships.length > 0) return null;

  return (
    <StaffArea active="" title="Clinic access" requiresTenant={false}>
      <Card style={styles.card}>
        <Text style={styles.heading}>Clinic access is assigned by the owner.</Text>
        <Text style={styles.description}>
          This account is not linked to a clinic workspace yet. Contact the clinic owner to request access.
          New workspaces are provisioned privately by the deployment administrator.
        </Text>
      </Card>
    </StaffArea>
  );
}

const styles = StyleSheet.create({
  card: { width: '100%', maxWidth: 720, alignSelf: 'center' },
  heading: { color: theme.color.ink, fontSize: 24, fontWeight: '700', marginBottom: 8 },
  description: { color: theme.color.muted, fontSize: 15, lineHeight: 22 },
});
