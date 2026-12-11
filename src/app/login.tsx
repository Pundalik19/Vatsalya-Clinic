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
import { apiPost, isBackendConfigured, type ApiProfile } from '@/lib/api';

export default function LoginScreen() {
  const { width } = useWindowDimensions();
  const compact = width < 760;
  const { error: authError, signIn } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [phone, setPhone] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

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
    if (mode === 'register' && !fullName.trim()) {
      setError('Enter your name to create an account.');
      return;
    }
    if (mode === 'register' && Array.from(password).length < 6) {
      setError('Choose a password with at least 6 characters.');
      return;
    }
    if (mode === 'register' && password !== confirmPassword) {
      setError('The passwords do not match.');
      return;
    }
    if (!isBackendConfigured) {
      setError('Secure sign-in is not enabled yet. Configure the Vatsalya API URL in .env to continue.');
      return;
    }

    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      if (mode === 'register') {
        await apiPost<{ message: string }>('register', {
          phone: formattedPhone,
          password,
          full_name: fullName.trim(),
        });
        setMode('login');
        setPassword('');
        setConfirmPassword('');
        setSuccess('Account created. Sign in now with your mobile number and password.');
        return;
      }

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
          <Pressable onPress={() => router.replace('/')} style={styles.backLink}>
            <ArrowLeft size={16} color={theme.color.white} />
            <Text style={styles.backText}>Back to clinic website</Text>
          </Pressable>
          <View style={styles.photoBottom}>
            <View style={styles.photoIcon}><ShieldCheck size={18} color={theme.color.ink} /></View>
            <Text style={styles.photoTitle}>A secure clinic workspace.</Text>
            <Text style={styles.photoDescription}>
              Clinic teams can manage appointments, patient records and daily operations in one place.
            </Text>
            <Text style={styles.photoDoctor}>VATSALYA MOTHER & CHILD CARE</Text>
          </View>
        </View>

        <View style={[styles.formPanel, compact && styles.formPanelCompact]}>
          <View style={styles.brandMark}><Stethoscope size={22} color={theme.color.white} /></View>
          <Text style={styles.eyebrow}>VATSALYA CLINIC TEAM ACCESS</Text>
          <Text style={styles.title}>{mode === 'login' ? 'Welcome back.' : 'Create your account.'}</Text>
          <Text style={styles.subtitle}>
            {mode === 'login'
              ? 'Sign in with your mobile number and password.'
              : 'Create an account with your mobile number and a strong password.'}
          </Text>
          {authError ? <Notice tone="error">{authError}</Notice> : null}
          {!isBackendConfigured ? (
            <Notice>
              Backend setup required: set the Vatsalya API URL in .env and configure its dedicated MySQL
              database. No patient data is stored in this app before setup.
            </Notice>
          ) : null}
          {error ? <Notice tone="error">{error}</Notice> : null}
          {success ? <Notice tone="success">{success}</Notice> : null}
          {mode === 'register' ? (
            <Field
              label="Full name"
              placeholder="Your name"
              value={fullName}
              onChangeText={setFullName}
              autoComplete="name"
              textContentType="name"
              autoCapitalize="words"
              maxLength={120}
            />
          ) : null}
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
            placeholder={mode === 'register' ? 'At least 6 characters' : 'Your password'}
            value={password}
            onChangeText={setPassword}
            hint="Use at least 6 characters."
            maxLength={72}
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            textContentType={mode === 'register' ? 'newPassword' : 'password'}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
          />
          {mode === 'register' ? (
            <>
              <Field
                label="Confirm password"
                placeholder="Enter your password again"
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                autoComplete="new-password"
                textContentType="newPassword"
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
              />
              <Notice>
                Your phone number is used as your username but is not verified without SMS.
                Staff accounts must be approved by the clinic.
              </Notice>
            </>
          ) : null}
          <AppButton
            onPress={() => void authenticate()}
            disabled={busy || !isBackendConfigured}
            icon={<ArrowRight size={16} color={theme.color.white} />}
          >
            {busy ? 'Please wait…' : mode === 'login' ? 'Sign in securely' : 'Create account'}
          </AppButton>
          {mode === 'login' ? (
            <Text style={styles.privacyNote}>Forgot your password? Contact the clinic administrator.</Text>
          ) : null}
          <Pressable
            onPress={() => {
              setMode(mode === 'login' ? 'register' : 'login');
              setPassword('');
              setConfirmPassword('');
              setError(null);
              setSuccess(null);
            }}
          >
            <Text style={styles.changeNumber}>
              {mode === 'login' ? 'New here? Create an account' : 'Already have an account? Sign in'}
            </Text>
          </Pressable>

          <View style={styles.formDivider} />
          <Text style={styles.privacyNote}>
            Passwords are protected on the server. Doctor access to clinical records is restricted
            by role checks on the secure server.
          </Text>
          <View style={styles.helpLine}>
            <Text style={styles.helpText}>Need an appointment?</Text>
            <Pressable onPress={() => router.push('/book')}>
              <Text style={styles.helpLink}>Book a visit</Text>
            </Pressable>
          </View>
          <Text style={styles.noAccount}>Clinic staff accounts must be approved by a Vatsalya administrator.</Text>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollView: { flex: 1, backgroundColor: theme.color.paper },
  scroll: { flexGrow: 1, backgroundColor: theme.color.paper, padding: 22, paddingBottom: 32, justifyContent: 'center' },
  scrollCompact: { padding: 16, paddingBottom: 24, justifyContent: 'flex-start' },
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
  photoPanelCompact: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', minHeight: 230, padding: 20 },
  backLink: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', paddingVertical: 6 },
  backText: { color: theme.color.white, fontSize: 12, fontWeight: '700' },
  photoBottom: { maxWidth: 390, gap: 12 },
  photoIcon: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.white },
  photoTitle: { color: theme.color.white, fontFamily: 'Georgia', fontSize: 35, lineHeight: 40 },
  photoDescription: { color: theme.color.mint, fontSize: 13, lineHeight: 21, maxWidth: 330 },
  photoDoctor: { color: theme.color.mintDark, fontSize: 9, fontWeight: '800', letterSpacing: 1.1, marginTop: 10 },
  formPanel: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
    margin: 14,
    paddingHorizontal: 42,
    paddingVertical: 42,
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
    paddingHorizontal: 22,
    paddingTop: 25,
    paddingBottom: 26,
    borderRadius: 0,
    shadowColor: 'transparent',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  brandMark: { width: 42, height: 42, borderRadius: 15, backgroundColor: theme.color.ink, alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  eyebrow: { color: theme.color.green, fontSize: 9, fontWeight: '800', letterSpacing: 1.5 },
  title: { color: theme.color.ink, fontSize: 34, fontWeight: '600', letterSpacing: -1, marginTop: 9 },
  subtitle: { color: theme.color.muted, fontSize: 13, lineHeight: 21, marginTop: 8, marginBottom: 23 },
  changeNumber: { color: theme.color.ink, textAlign: 'center', fontSize: 12, fontWeight: '700', padding: 14 },
  formDivider: { height: 1, backgroundColor: theme.color.line, marginVertical: 24 },
  privacyNote: { color: theme.color.muted, fontSize: 11, lineHeight: 18 },
  helpLine: { flexDirection: 'row', gap: 5, justifyContent: 'center', marginTop: 23 },
  helpText: { color: theme.color.muted, fontSize: 12 },
  helpLink: { color: theme.color.ink, fontSize: 12, fontWeight: '800' },
  noAccount: { color: theme.color.muted, fontSize: 10, lineHeight: 16, textAlign: 'center', marginTop: 20 },
});
