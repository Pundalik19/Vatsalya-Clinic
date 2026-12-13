import { router } from 'expo-router';
import { ArrowLeft, CircleDollarSign, Pencil, Save, Trash2 } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { StaffArea } from '@/components/StaffArea';
import { AppButton, Card, Field, Notice } from '@/components/ui';
import { DateTimeField } from '@/components/DateTimeField';
import { theme } from '@/constants/theme';
import { useAutoRefresh } from '@/hooks/useAutoRefresh';
import { formatDateDisplay, formatDateTimeDisplay, goaDateInput, goaNoonIso } from '@/lib/dates';
import { apiDelete, apiGet, apiPatch, apiPost } from '@/lib/api';

type OtherIncomeEntry = {
  id: string;
  source: string;
  description: string;
  amount: number;
  received_at: string;
};

export default function OtherIncomeScreen() {
  const { width } = useWindowDimensions();
  const compact = width < 620;
  const [source, setSource] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(goaDateInput());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [entries, setEntries] = useState<OtherIncomeEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const requestSequence = useRef(0);

  const loadEntries = useCallback(async (background = false) => {
    const requestId = ++requestSequence.current;
    if (!background) setLoading(true);
    setError(null);
    try {
      const { entries: rows } = await apiGet<{ entries: OtherIncomeEntry[] }>('other-income');
      if (requestId === requestSequence.current) setEntries(rows);
    } catch (loadError) {
      if (requestId === requestSequence.current) {
        setError(loadError instanceof Error ? loadError.message : 'Could not load other income entries.');
      }
    } finally {
      if (requestId === requestSequence.current) setLoading(false);
    }
  }, []);

  useAutoRefresh(loadEntries);

  const saveEntry = async () => {
    const value = Number(amount);
    const receivedAt = goaNoonIso(date);
    if (!source.trim() || !Number.isFinite(value) || value <= 0 || !receivedAt) {
      setError('Enter an income source, positive amount, and valid date (DD/MM/YYYY).');
      return;
    }
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const body = {
        source: source.trim(),
        description: description.trim(),
        amount: value,
        received_at: receivedAt,
      };
      if (editingId) {
        await apiPatch('other-income', body, { id: editingId });
      } else {
        await apiPost('other-income', body);
      }
      setSource('');
      setDescription('');
      setAmount('');
      setDate(goaDateInput());
      setEditingId(null);
      setSuccess(editingId ? 'Other income entry updated.' : 'Other income saved and added to revenue.');
      await loadEntries(true);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save this income entry.');
    } finally {
      setBusy(false);
    }
  };

  const startEditing = (entry: OtherIncomeEntry) => {
    setEditingId(entry.id);
    setConfirmDeleteId(null);
    setSource(entry.source);
    setDescription(entry.description);
    setAmount(String(entry.amount));
    setDate(formatDateDisplay(entry.received_at));
    setError(null);
    setSuccess(null);
  };

  const cancelEditing = () => {
    setEditingId(null);
    setSource('');
    setDescription('');
    setAmount('');
    setDate(goaDateInput());
  };

  const removeEntry = async (id: string) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      cancelEditing();
      return;
    }
    setDeletingId(id);
    setError(null);
    setSuccess(null);
    try {
      await apiDelete('other-income', { id });
      setConfirmDeleteId(null);
      setSuccess('Other income entry deleted.');
      await loadEntries(true);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Could not delete this income entry.');
    } finally {
      setDeletingId(null);
    }
  };

  const total = entries.reduce((sum, entry) => sum + Number(entry.amount), 0);

  return (
    <StaffArea active="Other Income" title="Other practice income">
      <View style={styles.content}>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {success ? <Notice tone="success">{success}</Notice> : null}
        <Pressable accessibilityRole="button" onPress={() => router.push('/admin/reports')} style={styles.backLink}>
          <ArrowLeft size={15} color={theme.color.green} />
          <Text style={styles.backText}>Back to revenue</Text>
        </Pressable>
        <Card style={styles.formCard}>
          <View style={styles.heading}>
            <View style={styles.icon}><CircleDollarSign size={19} color={theme.color.green} /></View>
            <View style={styles.headingCopy}>
              <Text style={styles.title}>{editingId ? 'Edit other income' : 'Record other income'}</Text>
              <Text style={styles.subtitle}>Log money received outside patient fees. It is included in total revenue and tracked separately.</Text>
            </View>
          </View>
          <View style={[styles.row, compact && styles.rowCompact]}>
            <View style={styles.fieldColumn}><Field label="Income source" value={source} onChangeText={setSource} placeholder="e.g. seminar, consulting, interest" maxLength={80} /></View>
            <View style={styles.fieldColumn}><Field label="Details (optional)" value={description} onChangeText={setDescription} placeholder="Add a note for this entry" maxLength={255} /></View>
          </View>
          <View style={[styles.row, compact && styles.rowCompact]}>
            <View style={styles.fieldColumn}><Field label="Amount (INR)" value={amount} onChangeText={setAmount} placeholder="0.00" keyboardType="decimal-pad" /></View>
            <View style={styles.fieldColumn}><DateTimeField label="Date received" mode="date" value={date} onChangeText={setDate} placeholder="05/11/2026" /></View>
          </View>
          <View style={styles.formActions}>
            <AppButton onPress={() => void saveEntry()} disabled={busy || deletingId !== null} icon={<Save size={15} color={theme.color.white} />}>
              {busy ? 'Saving income…' : editingId ? 'Save changes' : 'Save income'}
            </AppButton>
            {editingId ? (
              <AppButton variant="outline" onPress={cancelEditing} disabled={busy}>Cancel edit</AppButton>
            ) : null}
          </View>
        </Card>

        <Card style={styles.listCard}>
          <View style={styles.listHeading}>
            <View>
              <Text style={styles.eyebrow}>OTHER PRACTICE INCOME</Text>
              <Text style={styles.title}>All entries ({entries.length})</Text>
            </View>
            <Text style={styles.total}>₹{total.toLocaleString('en-IN')}</Text>
          </View>
          {loading ? <Text style={styles.empty}>Loading income entries…</Text> : null}
          {!loading && entries.length === 0 ? <Text style={styles.empty}>No other income has been recorded yet.</Text> : null}
          {entries.map((entry, index) => (
            <View key={entry.id} style={styles.entryItem}>
              <View style={styles.entryRow}>
                <Text style={styles.serial}>{index + 1}</Text>
                <View style={styles.entryIcon}><CircleDollarSign size={16} color={theme.color.green} /></View>
                <View style={styles.entryCopy}>
                  <Text style={styles.entryTitle}>{entry.source}</Text>
                  <Text style={styles.entryMeta}>
                    {entry.description ? `${entry.description} · ` : ''}{formatDateTimeDisplay(entry.received_at)}
                  </Text>
                </View>
                <View style={styles.entryRight}>
                  <Text style={styles.entryAmount}>+₹{Number(entry.amount).toLocaleString('en-IN')}</Text>
                  <View style={styles.entryActions}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${entry.source} income entry`}
                      disabled={busy || deletingId !== null}
                      onPress={() => startEditing(entry)}
                      style={styles.iconButton}
                    >
                      <Pencil size={15} color={theme.color.inkSoft} />
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Delete ${entry.source} income entry`}
                      disabled={busy || deletingId !== null}
                      onPress={() => void removeEntry(entry.id)}
                      style={[styles.iconButton, styles.deleteButton]}
                    >
                      <Trash2 size={15} color={theme.color.coral} />
                    </Pressable>
                  </View>
                </View>
              </View>
              {confirmDeleteId === entry.id ? (
                <View style={styles.deletePrompt}>
                  <Text style={styles.deletePromptText}>Delete this entry? Its amount will be removed from revenue totals.</Text>
                  <View style={styles.deleteActions}>
                    <AppButton compact onPress={() => void removeEntry(entry.id)} disabled={deletingId === entry.id}>
                      {deletingId === entry.id ? 'Deleting…' : 'Confirm delete'}
                    </AppButton>
                    <AppButton compact variant="outline" onPress={() => setConfirmDeleteId(null)} disabled={deletingId === entry.id}>Cancel</AppButton>
                  </View>
                </View>
              ) : null}
            </View>
          ))}
        </Card>
      </View>
    </StaffArea>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: 1050, alignSelf: 'center', gap: 12, paddingBottom: 24 },
  backLink: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 3 },
  backText: { color: theme.color.green, fontSize: 13, fontWeight: '700' },
  formCard: { padding: 18 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 12 },
  icon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.mint },
  headingCopy: { flex: 1, gap: 3 },
  title: { color: theme.color.ink, fontSize: 17, fontWeight: '700' },
  subtitle: { color: theme.color.muted, fontSize: 13, lineHeight: 19 },
  row: { flexDirection: 'row', gap: 10 },
  rowCompact: { flexDirection: 'column', gap: 0 },
  fieldColumn: { flex: 1, minWidth: 150 },
  formActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  listCard: { padding: 18 },
  listHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 10 },
  eyebrow: { color: theme.color.green, fontSize: 11, fontWeight: '800', letterSpacing: 0.9 },
  total: { color: theme.color.green, fontSize: 18, fontWeight: '800' },
  empty: { color: theme.color.muted, fontSize: 14, paddingVertical: 12 },
  entryItem: { borderTopWidth: 1, borderColor: theme.color.line, paddingVertical: 8 },
  entryRow: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 9 },
  serial: { width: 25, color: theme.color.muted, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  entryIcon: { width: 32, height: 32, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.mint },
  entryCopy: { flex: 1, gap: 3, minWidth: 0 },
  entryTitle: { color: theme.color.ink, fontSize: 14, fontWeight: '700' },
  entryMeta: { color: theme.color.muted, fontSize: 12, lineHeight: 17 },
  entryRight: { alignItems: 'flex-end', gap: 4 },
  entryAmount: { color: theme.color.green, fontSize: 13, fontWeight: '800' },
  entryActions: { flexDirection: 'row', gap: 4 },
  iconButton: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.paper },
  deleteButton: { backgroundColor: theme.color.coralSoft },
  deletePrompt: { gap: 8, marginTop: 6, marginLeft: 34, padding: 11, borderRadius: 12, backgroundColor: theme.color.coralSoft },
  deletePromptText: { color: theme.color.inkSoft, fontSize: 12, lineHeight: 18 },
  deleteActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
});
