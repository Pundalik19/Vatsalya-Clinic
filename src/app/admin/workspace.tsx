import { router } from 'expo-router';
import { CalendarDays, ClipboardPlus, History, ReceiptText, UsersRound, WalletCards } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { StaffArea } from '@/components/StaffArea';
import { Card, Notice } from '@/components/ui';
import { theme } from '@/constants/theme';
import { apiGet } from '@/lib/api';

type ModuleKey = 'patients' | 'appointments' | 'visits' | 'revenue' | 'expenses' | 'seminars';
type Dashboard = { tenant: { name: string; role: string }; counts: Record<ModuleKey, number | null> };

const moduleCards: { key: ModuleKey; label: string; icon: typeof UsersRound; path: string }[] = [
  { key: 'appointments', label: 'Appointments', icon: CalendarDays, path: '/admin/modules/appointments' },
  { key: 'patients', label: 'Patients', icon: UsersRound, path: '/admin/modules/patients' },
  { key: 'visits', label: 'Visits', icon: ClipboardPlus, path: '/admin/modules/visits' },
  { key: 'revenue', label: 'Revenue', icon: WalletCards, path: '/admin/modules/revenue' },
  { key: 'expenses', label: 'Expenses', icon: ReceiptText, path: '/admin/modules/expenses' },
  { key: 'seminars', label: 'Seminars', icon: CalendarDays, path: '/admin/modules/seminars' },
];

export default function ClinicWorkspaceScreen() {
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setDashboard(await apiGet<Dashboard>('mt-dashboard'));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load clinic overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void load();
    });
    return () => { active = false; };
  }, [load]);

  return (
    <StaffArea active="Overview" title={dashboard?.tenant.name ?? 'Clinic overview'}>
      <View style={styles.content}>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <View style={styles.grid}>
          {moduleCards.map(({ key, label, icon: Icon, path }) => (
            <Pressable key={key} accessibilityRole="button" onPress={() => router.push(path as never)} style={styles.cardPressable}>
              <Card style={styles.metricCard}>
                <View style={styles.metricIcon}><Icon size={20} color={theme.color.green} /></View>
                <Text style={styles.metricValue}>{loading ? '—' : dashboard?.counts[key] === null ? '—' : String(dashboard?.counts[key] ?? 0)}</Text>
                <Text style={styles.metricLabel}>{label}</Text>
                {dashboard?.counts[key] === null ? <Text style={styles.hiddenCaption}>Not permitted</Text> : null}
              </Card>
            </Pressable>
          ))}
        </View>
        <Pressable accessibilityRole="button" onPress={() => router.push('/admin/audit')}>
          <Card style={styles.auditCard}>
            <History size={20} color={theme.color.green} />
            <View style={styles.auditCopy}>
              <Text style={styles.auditTitle}>User activity log</Text>
              <Text style={styles.auditDescription}>See which team member created, edited, or deleted an entry.</Text>
            </View>
          </Card>
        </Pressable>
      </View>
    </StaffArea>
  );
}

const styles = StyleSheet.create({
  content: { gap: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  cardPressable: { width: '48%', minWidth: 150, flexGrow: 1 },
  metricCard: { minHeight: 145, alignItems: 'flex-start', justifyContent: 'center', gap: 7, padding: 18 },
  metricIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: theme.color.mint, alignItems: 'center', justifyContent: 'center' },
  metricValue: { color: theme.color.ink, fontSize: 26, fontWeight: '800' },
  metricLabel: { color: theme.color.muted, fontSize: 14, fontWeight: '700' },
  hiddenCaption: { color: theme.color.muted, fontSize: 11 },
  auditCard: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  auditCopy: { flex: 1, gap: 4 },
  auditTitle: { color: theme.color.ink, fontSize: 16, fontWeight: '700' },
  auditDescription: { color: theme.color.muted, fontSize: 13, lineHeight: 19 },
});
