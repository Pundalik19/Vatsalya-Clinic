import { router } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { BrandHeader } from '@/components/BrandHeader';
import { AppButton, Card, SectionTitle } from '@/components/ui';
import { theme } from '@/constants/theme';

export default function SitemapScreen() {
  return <View style={styles.page}><BrandHeader /><ScrollView contentContainerStyle={styles.content}>
    <SectionTitle eyebrow="SITE MAP" title="Important links" description="Quick access to clinic information and staff sign-in." />
    <Card style={styles.card}>
      {[
        ['Clinic home', '/'], ['Book an appointment', '/book'], ['Clinic contact details', '/contact'],
        ['Staff sign in', '/login'],
      ].map(([label, path]) => <AppButton key={path} variant="outline" onPress={() => router.push(path as never)}>{label}</AppButton>)}
    </Card>
  </ScrollView></View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: theme.color.paper },
  content: { width: '100%', maxWidth: 760, alignSelf: 'center', padding: 24, gap: 18 },
  card: { padding: 20, gap: 10 },
});
