import { ReceiptText, Save } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { StaffArea } from '@/components/StaffArea';
import { AppButton, Card, Field, Notice } from '@/components/ui';
import { DateTimeField } from '@/components/DateTimeField';
import { theme } from '@/constants/theme';
import { useAutoRefresh } from '@/hooks/useAutoRefresh';
import { formatDateTimeDisplay, goaDateInput, goaNoonIso } from '@/lib/dates';
import { apiGet, apiPost } from '@/lib/api';

type Expense = {
  id: string;
  category: string;
  description: string;
  amount: number;
  spent_at: string;
  clinics: { name: string; slug: string } | null;
};

const categories = ['Rent', 'Supplies', 'Staff', 'Travel', 'Utilities', 'Equipment', 'Other'];

export default function ExpensesScreen() {
  const { width } = useWindowDimensions();
  const compact = width < 760;
  const [category, setCategory] = useState(categories[0]);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(goaDateInput());
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const requestSequence = useRef(0);

  const loadExpenses = useCallback(async (background = false) => {
    const requestId = ++requestSequence.current;
    if (!background) setLoading(true);
    setError(null);
    try {
      const { expenses: rows } = await apiGet<{ expenses: Expense[] }>('expenses');
      if (requestId === requestSequence.current) setExpenses(rows);
    } catch (loadError) {
      if (requestId === requestSequence.current) {
        setError(loadError instanceof Error ? loadError.message : 'Could not load expenses.');
      }
    } finally {
      if (requestId === requestSequence.current) setLoading(false);
    }
  }, []);

  useAutoRefresh(loadExpenses);

  const saveExpense = async () => {
    const value = Number(amount);
    const spentAt = goaNoonIso(date);
    if (!description.trim() || !Number.isFinite(value) || value <= 0 || !spentAt) {
      setError('Enter an expense description, positive amount, and valid date (DD/MM/YYYY).');
      return;
    }
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await apiPost('expenses', {
        category,
        description: description.trim(),
        amount: value,
        spent_at: spentAt,
      });
      setAmount('');
      setDescription('');
      setSuccess('Expense saved.');
      await loadExpenses(true);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save this expense.');
    } finally {
      setBusy(false);
    }
  };

  const total = expenses.reduce((sum, expense) => sum + Number(expense.amount), 0);

  return (
    <StaffArea active="Expenses" title="Practice expenses">
      <View style={styles.content}>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {success ? <Notice tone="success">{success}</Notice> : null}
        <Card style={styles.formCard}>
          <View style={styles.heading}>
            <View style={styles.icon}><ReceiptText size={18} color={theme.color.green} /></View>
            <View style={styles.headingCopy}>
              <Text style={styles.title}>Add an expense</Text>
              <Text style={styles.subtitle}>Record practice expenses without assigning them to a clinic.</Text>
            </View>
          </View>
          <Text style={styles.label}>Category</Text>
          <View style={styles.chips}>
            {categories.map((item) => (
              <Pressable key={item} onPress={() => setCategory(item)} style={[styles.chip, category === item && styles.chipActive]}>
                <Text style={[styles.chipText, category === item && styles.chipTextActive]}>{item}</Text>
              </Pressable>
            ))}
          </View>
          <Field label="Expense details" value={description} onChangeText={setDescription} placeholder="e.g. surgical supplies invoice 1048" maxLength={255} />
          <View style={[styles.row, compact && styles.rowCompact]}>
            <View style={styles.fieldColumn}><Field label="Amount (INR)" value={amount} onChangeText={setAmount} placeholder="0.00" keyboardType="decimal-pad" /></View>
            <View style={styles.fieldColumn}><DateTimeField label="Date" mode="date" value={date} onChangeText={setDate} placeholder="05/11/2026" /></View>
          </View>
          <AppButton onPress={() => void saveExpense()} disabled={busy} icon={<Save size={15} color={theme.color.white} />}>
            {busy ? 'Saving expense…' : 'Save expense'}
          </AppButton>
        </Card>

        <Card style={styles.listCard}>
          <View style={styles.listHeading}>
            <View>
              <Text style={styles.eyebrow}>PRACTICE SPENDING</Text>
              <Text style={styles.title}>Recent expenses ({expenses.length})</Text>
            </View>
            <Text style={styles.total}>₹{total.toLocaleString('en-IN')}</Text>
          </View>
          {loading ? <Text style={styles.empty}>Loading expenses…</Text> : null}
          {!loading && expenses.length === 0 ? <Text style={styles.empty}>No expenses have been recorded for this filter.</Text> : null}
          {expenses.map((expense, index) => (
            <View key={expense.id} style={styles.expenseRow}>
              <Text style={styles.serial}>{index + 1}</Text>
              <View style={styles.expenseIcon}><ReceiptText size={16} color={theme.color.coral} /></View>
              <View style={styles.expenseCopy}>
                <Text style={styles.expenseTitle}>{expense.description}</Text>
                <Text style={styles.expenseMeta}>{expense.category} · {formatDateTimeDisplay(expense.spent_at)}</Text>
              </View>
              <Text style={styles.expenseAmount}>−₹{Number(expense.amount).toLocaleString('en-IN')}</Text>
            </View>
          ))}
        </Card>
      </View>
    </StaffArea>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: 1050, alignSelf: 'center', gap: 14, paddingBottom: 32 },
  formCard: { padding: 20 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 18 },
  icon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.mint },
  headingCopy: { flex: 1, gap: 4 },
  title: { color: theme.color.ink, fontSize: 18, fontWeight: '700' },
  subtitle: { color: theme.color.muted, fontSize: 14, lineHeight: 21 },
  label: { color: theme.color.ink, fontSize: 14, fontWeight: '700', marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 14 },
  chip: { borderWidth: 1, borderColor: theme.color.line, borderRadius: 18, paddingHorizontal: 11, paddingVertical: 8, backgroundColor: theme.color.white },
  chipActive: { backgroundColor: theme.color.ink, borderColor: theme.color.ink },
  chipText: { color: theme.color.ink, fontSize: 13, fontWeight: '700' },
  chipTextActive: { color: theme.color.white },
  row: { flexDirection: 'row', gap: 12 },
  rowCompact: { flexDirection: 'column', gap: 0 },
  fieldColumn: { flex: 1, minWidth: 150 },
  listCard: { padding: 20 },
  listHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 15 },
  eyebrow: { color: theme.color.green, fontSize: 13, fontWeight: '800', letterSpacing: 1 },
  total: { color: theme.color.coral, fontSize: 19, fontWeight: '800' },
  empty: { color: theme.color.muted, fontSize: 14, paddingVertical: 15 },
  expenseRow: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: 11, borderTopWidth: 1, borderColor: theme.color.line, paddingVertical: 9 },
  serial: { width: 25, color: theme.color.muted, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  expenseIcon: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.coralSoft },
  expenseCopy: { flex: 1, gap: 4 },
  expenseTitle: { color: theme.color.ink, fontSize: 15, fontWeight: '700' },
  expenseMeta: { color: theme.color.muted, fontSize: 13, lineHeight: 19 },
  expenseAmount: { color: theme.color.coral, fontSize: 14, fontWeight: '800' },
});
