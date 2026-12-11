import { Pressable, StyleSheet, Text, View } from 'react-native';
import { DateTimeField } from '@/components/DateTimeField';
import { theme } from '@/constants/theme';
import { formatDateDisplay, goaDateInput, goaDateIso } from '@/lib/dates';

export type ReportRangePreset = 'today' | 'yesterday' | 'this_week' | 'this_month' | 'last_month' | 'this_year' | 'custom';

export type ReportDateRange = {
  preset: ReportRangePreset;
  startDate: string;
  endDate: string;
};

const presets: { value: ReportRangePreset; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'this_week', label: 'This week' },
  { value: 'this_month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'this_year', label: 'This year' },
  { value: 'custom', label: 'Custom dates' },
];

function isoDate(year: number, month: number, day: number) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function shiftDate(value: string, days: number) {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days, 12));
  return isoDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

export function reportDateRange(preset: ReportRangePreset): ReportDateRange {
  const today = goaDateIso(goaDateInput()) ?? new Date().toISOString().slice(0, 10);
  const [year, month] = today.split('-').map(Number);
  const monthStart = isoDate(year, month, 1);
  const monthEndDate = new Date(Date.UTC(year, month, 0, 12));
  const monthEnd = isoDate(monthEndDate.getUTCFullYear(), monthEndDate.getUTCMonth() + 1, monthEndDate.getUTCDate());

  if (preset === 'today') return { preset, startDate: today, endDate: today };
  if (preset === 'yesterday') {
    const yesterday = shiftDate(today, -1);
    return { preset, startDate: yesterday, endDate: yesterday };
  }
  if (preset === 'this_week') {
    const [dayYear, dayMonth, dayNumber] = today.split('-').map(Number);
    const weekday = new Date(Date.UTC(dayYear, dayMonth - 1, dayNumber, 12)).getUTCDay();
    const startDate = shiftDate(today, -((weekday + 6) % 7));
    return { preset, startDate, endDate: shiftDate(startDate, 6) };
  }
  if (preset === 'this_month') return { preset, startDate: monthStart, endDate: monthEnd };
  if (preset === 'last_month') {
    const lastMonthDate = new Date(Date.UTC(year, month - 2, 1, 12));
    return {
      preset,
      startDate: isoDate(lastMonthDate.getUTCFullYear(), lastMonthDate.getUTCMonth() + 1, 1),
      endDate: shiftDate(monthStart, -1),
    };
  }
  if (preset === 'this_year') return { preset, startDate: `${year}-01-01`, endDate: `${year}-12-31` };
  return { preset, startDate: monthStart, endDate: monthEnd };
}

export function initialReportDateRange() {
  return reportDateRange('this_month');
}

export function isValidReportDateRange(range: ReportDateRange) {
  return Boolean(goaDateIso(range.startDate) && goaDateIso(range.endDate) && range.startDate <= range.endDate);
}

export function reportRangeLabel(range: ReportDateRange) {
  if (range.preset === 'custom') {
    return `${formatDateDisplay(range.startDate)} – ${formatDateDisplay(range.endDate)}`;
  }
  return presets.find((preset) => preset.value === range.preset)?.label ?? 'Selected dates';
}

export function ReportDateFilter({
  value,
  onChange,
}: {
  value: ReportDateRange;
  onChange: (range: ReportDateRange) => void;
}) {
  const isValid = isValidReportDateRange(value);
  const setPreset = (preset: ReportRangePreset) => {
    if (preset !== 'custom') onChange(reportDateRange(preset));
    else onChange({ ...value, preset });
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Date range</Text>
      <View style={styles.presets}>
        {presets.map((preset) => (
          <Pressable
            key={preset.value}
            accessibilityRole="button"
            accessibilityState={{ selected: preset.value === value.preset }}
            onPress={() => setPreset(preset.value)}
            style={({ pressed }) => [
              styles.preset,
              value.preset === preset.value && styles.presetActive,
              pressed && styles.presetPressed,
            ]}
          >
            <Text style={[styles.presetText, value.preset === preset.value && styles.presetTextActive]}>
              {preset.label}
            </Text>
          </Pressable>
        ))}
      </View>
      {value.preset === 'custom' ? (
        <View style={styles.customDates}>
          <DateTimeField
            label="From"
            mode="date"
            value={formatDateDisplay(value.startDate)}
            onChangeText={(date) => onChange({ ...value, startDate: goaDateIso(date) ?? date })}
          />
          <DateTimeField
            label="To"
            mode="date"
            value={formatDateDisplay(value.endDate)}
            onChangeText={(date) => onChange({ ...value, endDate: goaDateIso(date) ?? date })}
          />
        </View>
      ) : null}
      {!isValid ? <Text style={styles.error}>Choose valid dates and make sure “From” is not after “To”.</Text> : null}
      <Text style={styles.caption}>All dates use Goa local time · {reportRangeLabel(value)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 9, padding: 15, borderRadius: 16, backgroundColor: theme.color.paper, borderWidth: 1, borderColor: theme.color.line },
  title: { color: theme.color.ink, fontSize: 13, fontWeight: '800' },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  preset: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 12, borderRadius: theme.radius.pill, backgroundColor: theme.color.white, borderWidth: 1, borderColor: theme.color.line },
  presetActive: { backgroundColor: theme.color.ink, borderColor: theme.color.ink },
  presetPressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
  presetText: { color: theme.color.inkSoft, fontSize: 12, fontWeight: '700' },
  presetTextActive: { color: theme.color.white },
  customDates: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  caption: { color: theme.color.muted, fontSize: 11 },
  error: { color: theme.color.danger, fontSize: 12, lineHeight: 17 },
});
