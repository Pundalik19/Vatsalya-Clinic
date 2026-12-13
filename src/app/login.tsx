import { router } from 'expo-router';
import { ArrowLeft, ArrowRight, ShieldCheck, Stethoscope } from 'lucide-react-native';
import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useAuth } from '@/auth/AuthProvider';
import { AppButton, Field, Notice } from '@/components/ui';
import { theme } from '@/constants/theme';
import { clinicBrand } from '@/constants/clinic-brand';
import { apiPost, isBackendConfigured, type ApiProfile } from '@/lib/api';

export default function LoginScreen() {
  const { width } = useWindowDimensions();
  const compact = width < 760;
  const { error: authError, signIn } = useAuth();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const authenticate = async () => {
    const formattedPhone = phone.replace(/\D/g, '');
    if (!/^\d{10}$/.test(formattedPhone)) {
      setError('Enter your 10-digit mobile number.');
      return;
    }
    if (Array.from(password).length < 6) {
      setError('Enter a password with at least 6 characters.');
      return;
    }
    if (!isBackendConfigured) {
      setError(`Secure sign-in is not enabled yet. Configure the ${clinicBrand.appName} API URL in .env to continue.`);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const { token, profile } = await apiPost<{ token: string; profile: ApiProfile }>('login', {
        phone: formattedPhone,
        password,
      });
      await signIn(token, profile);
      router.replace('/admin/workspace');
    } catch (signInError) {
      const message = signInError instanceof Error ? signInError.message : 'Could not sign in.';
      setError(message.includes('could not complete') ? 'This mobile number may already be registered. Please sign in instead, or contact the clinic.' : message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView
      style={styles.scrollView}
      contentContainerStyle={[styles.scroll, compact && styles.scrollCompact]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={[styles.layout, compact && styles.layoutCompact]}>
        <View style={[styles.photoPanel, compact && styles.photoPanelCompact]}>
          <Pressable accessibilityRole="link" onPress={() => router.replace('/')} style={styles.backLink}>
            <ArrowLeft size={16} color={theme.color.white} />
            <Text style={styles.backText}>Back to clinic website</Text>
          </Pressable>
          <View style={styles.photoBottom}>
            <View style={styles.photoIcon}><ShieldCheck size={18} color={theme.color.ink} /></View>
            <Text style={styles.photoTitle}>A secure clinic workspace.</Text>
            <Text style={styles.photoDescription}>
              Clinic teams can manage appointments, patient records and daily operations in one place.
            </Text>
            <Text style={styles.photoDoctor}>{clinicBrand.tenantName.toUpperCase()}</Text>
          </View>
        </View>

        <View style={[styles.formPanel, compact && styles.formPanelCompact]}>
          <View style={styles.brandMark}><Stethoscope size={22} color={theme.color.white} /></View>
          <Text style={styles.eyebrow}>{clinicBrand.appName} TEAM ACCESS</Text>
          <Text style={styles.title}>Welcome back.</Text>
          <Text style={styles.subtitle}>Sign in with your mobile number and password.</Text>
          {authError ? <Notice tone="error">{authError}</Notice> : null}
          {!isBackendConfigured ? (
            <Notice>
              Backend setup required: set the {clinicBrand.appName} API URL in .env and configure its dedicated MySQL
              database. No patient data is stored in this app before setup.
            </Notice>
          ) : null}
          {error ? <Notice tone="error">{error}</Notice> : null}
          <Field
            label="Mobile number"
            placeholder="98765 43210"
            keyboardType="phone-pad"
            value={phone}
            onChangeText={(value) => setPhone(value.replace(/\D/g, '').slice(0, 10))}
            autoComplete="tel"
            textContentType="telephoneNumber"
            maxLength={10}
          />
          <Field
            label="Password"
            placeholder="Your password"
            value={password}
            onChangeText={setPassword}
            hint="Use at least 6 characters."
            maxLength={72}
            autoComplete="current-password"
            textContentType="password"
            secureTextEntry={!showPassword}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
            accessibilityState={{ selected: showPassword }}
            onPress={() => setShowPassword((shown) => !shown)}
            style={styles.passwordToggle}
          >
            <Text style={styles.passwordToggleText}>{showPassword ? 'Hide password' : 'Show password'}</Text>
          </Pressable>
          <AppButton
            onPress={() => void authenticate()}
            disabled={busy || !isBackendConfigured}
            icon={<ArrowRight size={16} color={theme.color.white} />}
            style={styles.submitButton}
          >
            {busy ? 'Please wait…' : 'Sign in securely'}
          </AppButton>
          <Text style={styles.privacyNote}>Need staff access or a password reset? Contact the clinic administrator.</Text>
          <View style={styles.helpLine}>
            <Text style={styles.helpText}>Need an appointment?</Text>
            <Pressable accessibilityRole="link" onPress={() => router.push('/book')}>
              <Text style={styles.helpLink}>Book a visit</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollView: { flex: 1, backgroundColor: theme.color.paper },
  scroll: { flexGrow: 1, backgroundColor: theme.color.paper, padding: 22, paddingBottom: 32, justifyContent: 'center' },
  scrollCompact: { padding: 12, paddingBottom: 16, justifyContent: 'flex-start' },
  layout: {
    position: 'relative',
    flexDirection: 'row',
    maxWidth: 1120,
    minHeight: 650,
    width: '100%',
    alignSelf: 'center',
    backgroundColor: theme.color.white,
    borderRadius: 28,
    overflow: 'hidden',
    ...theme.shadow.card,
  },
  layoutCompact: {
    flexDirection: 'column',
    minHeight: 0,
    overflow: 'hidden',
    borderRadius: 22,
    shadowColor: 'transparent',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  photoPanel: {
    position: 'relative',
    flex: 1,
    minWidth: 0,
    minHeight: 650,
    justifyContent: 'space-between',
    padding: 30,
    backgroundColor: theme.color.navy,
  },
  photoPanelCompact: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', minHeight: 154, padding: 18 },
  backLink: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', paddingVertical: 6 },
  backText: { color: theme.color.white, fontSize: 12, fontWeight: '700' },
  photoBottom: { maxWidth: 390, gap: 8 },
  photoIcon: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.white },
  photoTitle: { color: theme.color.white, fontFamily: 'Georgia', fontSize: 32, lineHeight: 37 },
  photoDescription: { color: theme.color.mint, fontSize: 12, lineHeight: 18, maxWidth: 330 },
  photoDoctor: { color: theme.color.mintDark, fontSize: 9, fontWeight: '800', letterSpacing: 1.1, marginTop: 2 },
  formPanel: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
    margin: 14,
    paddingHorizontal: 34,
    paddingVertical: 28,
    borderRadius: 24,
    backgroundColor: theme.color.white,
    ...theme.shadow.card,
  },
  formPanelCompact: {
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: 'auto',
    marginTop: 0,
    marginHorizontal: 0,
    marginBottom: 0,
    paddingHorizontal: 19,
    paddingTop: 18,
    paddingBottom: 20,
    borderRadius: 0,
    shadowColor: 'transparent',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  brandMark: { width: 38, height: 38, borderRadius: 14, backgroundColor: theme.color.ink, alignItems: 'center', justifyContent: 'center', marginBottom: 13 },
  eyebrow: { color: theme.color.green, fontSize: 9, fontWeight: '800', letterSpacing: 1.5 },
  title: { color: theme.color.ink, fontSize: 31, fontWeight: '600', letterSpacing: -1, marginTop: 8 },
  subtitle: { color: theme.color.muted, fontSize: 13, lineHeight: 19, marginTop: 7, marginBottom: 16 },
  privacyNote: { color: theme.color.muted, fontSize: 11, lineHeight: 18 },
  passwordToggle: { alignSelf: 'flex-start', paddingVertical: 4, paddingHorizontal: 2 },
  passwordToggleText: { color: theme.color.green, fontSize: 12, fontWeight: '700' },
  helpLine: { flexDirection: 'row', gap: 5, justifyContent: 'center', marginTop: 15 },
  helpText: { color: theme.color.muted, fontSize: 12 },
  helpLink: { color: theme.color.ink, fontSize: 12, fontWeight: '800' },
  submitButton: { width: '100%', marginTop: 2 },
});
