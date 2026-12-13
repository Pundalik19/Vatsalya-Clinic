import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { StaffArea } from '@/components/StaffArea';
import { AppButton, Card, Field, Notice } from '@/components/ui';
import { theme } from '@/constants/theme';
import { apiPost } from '@/lib/api';

export default function AccountSecurityScreen() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const changePassword = async () => {
    if (newPassword.length < 10) {
      setError('Choose a new password with at least 10 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('The new passwords do not match.');
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await apiPost<{ message: string }>('change-password', {
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice(response.message);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not change your password.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <StaffArea active="Account & security" title="Account & security" requiresTenant={false}>
      <View style={styles.content}>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {notice ? <Notice tone="success">{notice}</Notice> : null}
        <Card style={styles.card}>
          <Text style={styles.heading}>Change password</Text>
          <Text style={styles.description}>
            Confirm your current password before choosing a new one. Changing it signs out other active sessions.
          </Text>
          <Field
            label="Current password"
            placeholder="Enter your current password"
            value={currentPassword}
            onChangeText={setCurrentPassword}
            secureTextEntry={!showPasswords}
            autoComplete="current-password"
            textContentType="password"
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Field
            label="New password"
            placeholder="At least 10 characters"
            value={newPassword}
            onChangeText={setNewPassword}
            hint="Choose a password you do not use for another service."
            secureTextEntry={!showPasswords}
            autoComplete="new-password"
            textContentType="newPassword"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={72}
          />
          <Field
            label="Confirm new password"
            placeholder="Re-enter the new password"
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            secureTextEntry={!showPasswords}
            autoComplete="new-password"
            textContentType="newPassword"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={72}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={showPasswords ? 'Hide passwords' : 'Show passwords'}
            accessibilityState={{ selected: showPasswords }}
            onPress={() => setShowPasswords((shown) => !shown)}
            style={styles.visibilityToggle}
          >
            <Text style={styles.visibilityText}>{showPasswords ? 'Hide passwords' : 'Show passwords'}</Text>
          </Pressable>
          <AppButton onPress={() => void changePassword()} disabled={saving || !currentPassword || !newPassword || !confirmPassword}>
            {saving ? 'Updating password…' : 'Update password'}
          </AppButton>
        </Card>
      </View>
    </StaffArea>
  );
}

const styles = StyleSheet.create({
  content: { gap: 12, paddingBottom: 24 },
  card: { maxWidth: 620, gap: 12 },
  heading: { color: theme.color.ink, fontSize: 18, fontWeight: '800' },
  description: { color: theme.color.muted, fontSize: 12, lineHeight: 18, marginBottom: 3 },
  visibilityToggle: { alignSelf: 'flex-start', paddingVertical: 6, paddingHorizontal: 2 },
  visibilityText: { color: theme.color.green, fontSize: 12, fontWeight: '700' },
});
