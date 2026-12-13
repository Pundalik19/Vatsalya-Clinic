import { router } from 'expo-router';
import { ArrowUpRight, HeartPulse, Menu } from 'lucide-react-native';
import { useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { theme } from '@/constants/theme';
import { clinicBrand } from '@/constants/clinic-brand';
import { AppButton } from '@/components/ui';
import { useAccessibility } from '@/components/AccessibilityProvider';

export function BrandHeader() {
  const { width } = useWindowDimensions();
  const compact = width < 760;
  const [menuOpen, setMenuOpen] = useState(false);
  const [accessibilityOpen, setAccessibilityOpen] = useState(false);
  const { language, increaseText, decreaseText, setLanguage, hearingHelp, toggleHearingHelp } = useAccessibility();
  const labels = language === 'हिन्दी'
    ? { home: 'होम', contact: 'संपर्क करें', book: 'अपॉइंटमेंट बुक करें', login: 'स्टाफ लॉगिन' }
    : language === 'मराठी'
      ? { home: 'मुख्यपृष्ठ', contact: 'संपर्क करा', book: 'अपॉइंटमेंट बुक करा', login: 'स्टाफ लॉगिन' }
      : { home: 'Home', contact: 'Clinic contact', book: 'Book an appointment', login: 'Staff sign in' };

  const goTo = (path: '/' | '/contact' | '/book' | '/login') => {
    setMenuOpen(false);
    router.push(path);
  };

  const announce = (message: string) => {
    AccessibilityInfo.announceForAccessibility(message);
  };

  return (
    <View style={styles.shell}>
      <View style={[styles.accessibilityFloat, compact && styles.accessibilityFloatCompact]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Accessibility options" onPress={() => setAccessibilityOpen((open) => !open)} style={styles.accessibilityLauncher}>
          <Text style={styles.accessibilityLauncherText}>ACCESS</Text>
        </Pressable>
        {accessibilityOpen ? <View style={styles.accessibilityToolbar}>
          <Text style={styles.accessibilityLabel}>Language: {language}</Text>
          <Pressable accessibilityLabel="Increase font size" onPress={increaseText} style={styles.toolbarButton}><Text style={styles.toolbarText}>A+</Text></Pressable>
          <Pressable accessibilityLabel="Decrease font size" onPress={decreaseText} style={styles.toolbarButton}><Text style={styles.toolbarText}>A−</Text></Pressable>
          <View style={styles.languageChoices}>
            {(['English', 'हिन्दी', 'मराठी'] as const).map((option) => (
              <Pressable key={option} accessibilityLabel={`Use ${option}`} onPress={() => { setLanguage(option); announce(`Language changed to ${option}`); }} style={[styles.toolbarButton, language === option && styles.toolbarButtonActive]}>
                <Text style={styles.toolbarText}>{option}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable accessibilityRole="switch" accessibilityState={{ checked: hearingHelp }} accessibilityLabel="Hearing assistance" onPress={toggleHearingHelp} style={[styles.toolbarButton, hearingHelp && styles.toolbarButtonActive]}><Text style={styles.toolbarText}>Hearing {hearingHelp ? 'On' : 'Off'}</Text></Pressable>
          <Pressable onPress={() => router.push('/sitemap' as never)} style={styles.toolbarButton}><Text style={styles.toolbarText}>Sitemap</Text></Pressable>
          <Pressable onPress={() => router.push('/contact' as never)} style={styles.toolbarButton}><Text style={styles.toolbarText}>Contact us</Text></Pressable>
        </View> : null}
      </View>
      <View style={styles.headerMain}>
        <Pressable style={styles.brand} onPress={() => router.push('/')}>
        <View style={styles.mark}>
          <HeartPulse size={25} color={theme.color.green} />
        </View>
        <View>
          <Text style={styles.brandName}>{clinicBrand.appName}</Text>
          <Text style={styles.brandCaption}>{clinicBrand.id === 'dr-tanvi' ? 'OPHTHALMOLOGY' : 'MOTHER & CHILD CARE'}</Text>
        </View>
        </Pressable>
      {compact ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open menu"
          onPress={() => setMenuOpen((open) => !open)}
          style={styles.menuButton}
        >
          <Menu color={theme.color.ink} size={22} />
        </Pressable>
      ) : (
        <View style={styles.navigation}>
          <Pressable onPress={() => goTo('/')}><Text style={styles.navItem}>{labels.home}</Text></Pressable>
          <Pressable onPress={() => goTo('/contact')}><Text style={styles.navItem}>{labels.contact}</Text></Pressable>
          <AppButton
            compact
            variant="outline"
            onPress={() => goTo('/login')}
            icon={<ArrowUpRight size={15} color={theme.color.ink} />}
          >
            {labels.login}
          </AppButton>
          <AppButton compact onPress={() => goTo('/book')}>
            {labels.book}
          </AppButton>
        </View>
      )}
      </View>
      {compact && menuOpen ? (
        <View style={styles.mobileMenu}>
          <Pressable onPress={() => goTo('/')}><Text style={styles.mobileItem}>{labels.home}</Text></Pressable>
          <Pressable onPress={() => goTo('/contact')}><Text style={styles.mobileItem}>{labels.contact}</Text></Pressable>
          <AppButton compact variant="outline" onPress={() => goTo('/login')}>{labels.login}</AppButton>
          <AppButton compact onPress={() => goTo('/book')}>{labels.book}</AppButton>
          <View style={styles.accessibilityPanel}>
            <Text style={styles.accessibilityTitle}>Accessibility & help</Text>
            <View style={styles.accessibilityActions}>
              <Text style={styles.accessibilityText}>Use the accessibility toolbar above.</Text>
            </View>
            <View style={styles.helpLinks}>
              <Pressable onPress={() => goTo('/contact')}><Text style={styles.helpLink}>Clinic contact details</Text></Pressable>
              <Pressable onPress={() => router.push('/sitemap' as never)}><Text style={styles.helpLink}>Sitemap & important links</Text></Pressable>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    zIndex: 5,
    width: '100%',
    maxWidth: 1240,
    minHeight: 78,
    alignSelf: 'center',
    paddingHorizontal: 24,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.color.paper,
  },
  headerMain: { width: '100%', minHeight: 78, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  mark: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logo: { width: 42, height: 42 },
  brandName: { color: theme.color.ink, fontSize: 15, fontWeight: '800', letterSpacing: -0.4 },
  brandCaption: { color: theme.color.muted, fontSize: 8, fontWeight: '800', letterSpacing: 1.3, marginTop: 2 },
  navigation: { flexDirection: 'row', alignItems: 'center', gap: 26 },
  navItem: { color: theme.color.inkSoft, fontSize: 13, fontWeight: '600' },
  registrationStatus: { color: theme.color.muted, fontSize: 12, fontWeight: '600' },
  menuButton: {
    height: 42,
    width: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: theme.color.white,
  },
  mobileMenu: {
    position: 'absolute',
    top: 72,
    left: 16,
    right: 16,
    padding: 18,
    borderRadius: 18,
    gap: 14,
    backgroundColor: theme.color.white,
    borderColor: theme.color.line,
    borderWidth: 1,
    ...theme.shadow.card,
  },
  mobileItem: { color: theme.color.ink, fontSize: 15, fontWeight: '600', paddingVertical: 5 },
  accessibilityPanel: { gap: 9, borderTopWidth: 1, borderTopColor: theme.color.line, paddingTop: 12, marginTop: 2 },
  accessibilityTitle: { color: theme.color.ink, fontSize: 13, fontWeight: '800' },
  accessibilityActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  accessibilityButton: { backgroundColor: theme.color.mint, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 7 },
  accessibilityText: { color: theme.color.ink, fontSize: 12, fontWeight: '700' },
  helpLinks: { gap: 5 },
  helpLink: { color: theme.color.green, fontSize: 12, fontWeight: '700' },
  accessibilityFloat: { position: Platform.OS === 'web' ? 'fixed' : 'absolute', bottom: 20, right: 16, zIndex: 100, alignItems: 'flex-end' },
  accessibilityFloatCompact: { bottom: 88, right: 14 },
  accessibilityLauncher: { minWidth: 58, height: 34, borderRadius: 17, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.ink, ...theme.shadow.card },
  accessibilityLauncherText: { color: theme.color.white, fontSize: 9, fontWeight: '900', letterSpacing: 0.7 },
  accessibilityToolbar: { marginTop: 6, maxWidth: 250, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: 5, padding: 8, borderRadius: 16, backgroundColor: theme.color.white, borderWidth: 1, borderColor: theme.color.line, ...theme.shadow.card },
  accessibilityLabel: { color: theme.color.muted, fontSize: 11, fontWeight: '800', marginRight: 3 },
  toolbarButton: { backgroundColor: theme.color.mint, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 5 },
  toolbarButtonActive: { backgroundColor: theme.color.green },
  languageChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  toolbarText: { color: theme.color.ink, fontSize: 11, fontWeight: '800' },
});
