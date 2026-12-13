import { Pressable, StyleSheet, Text, View } from 'react-native';
import { DateTimeField } from '@/components/DateTimeField';
import { theme } from '@/constants/theme';
import type { ReportingPeriod } from '@/lib/reporting-period';

const periods: { value: ReportingPeriod; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'week', label: '7 days' },
  { value: 'month', label: 'Month' },
  { value: 'year', label: 'Year' },
  { value: 'custom', label: 'Custom' },
  { value: 'all', label: 'All time' },
];

type Props = {
  value: ReportingPeriod;
  onChange: (value: ReportingPeriod) => void;
  customFrom: string;
  customTo: string;
  onCustomFromChange: (value: string) => void;
  onCustomToChange: (value: string) => void;
};

export function ReportingPeriodFilter({
  value,
  onChange,
  customFrom,
  customTo,
  onCustomFromChange,
  onCustomToChange,
}: Props) {
  return (
    <View style={styles.container}>
      <View style={styles.choices}>
        {periods.map((period) => (
          <Pressable
            key={period.value}
            accessibilityRole="button"
            accessibilityState={{ selected: value === period.value }}
            onPress={() => onChange(period.value)}
            style={[styles.choice, value === period.value && styles.choiceActive]}
          >
            <Text style={[styles.choiceText, value === period.value && styles.choiceTextActive]}>{period.label}</Text>
          </Pressable>
        ))}
      </View>
      {value === 'custom' ? (
        <View style={styles.customDates}>
          <View style={styles.dateField}>
            <DateTimeField label="From" mode="date" value={customFrom} onChangeText={onCustomFromChange} />
          </View>
          <View style={styles.dateField}>
            <DateTimeField label="To" mode="date" value={customTo} onChangeText={onCustomToChange} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 4 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  choice: { borderWidth: 1, borderColor: theme.color.line, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 7, backgroundColor: theme.color.white },
  choiceActive: { backgroundColor: theme.color.ink, borderColor: theme.color.ink },
  choiceText: { color: theme.color.inkSoft, fontSize: 11, fontWeight: '700' },
  choiceTextActive: { color: theme.color.white },
  customDates: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  dateField: { flexGrow: 1, flexBasis: 170 },
});
