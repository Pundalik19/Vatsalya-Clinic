import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { CalendarDays, Clock3 } from 'lucide-react-native';
import { theme } from '@/constants/theme';

type Props = {
  label: string;
  mode: 'date' | 'time';
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  minimumDate?: Date;
};

function parseValue(value: string, mode: Props['mode']) {
  if (mode === 'date') {
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
    if (match) return new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]), 12);
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? new Date() : date;
  }
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(value.trim());
  if (match) {
    let hours = Number(match[1]) % 12;
    if (match[3].toUpperCase() === 'PM') hours += 12;
    const date = new Date();
    date.setHours(hours, Number(match[2]), 0, 0);
    return date;
  }
  return new Date();
}

function fromDate(date: Date, mode: Props['mode']) {
  if (mode === 'date') {
    return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;
  }
  const hours = date.getHours();
  return `${hours % 12 || 12}:${String(date.getMinutes()).padStart(2, '0')} ${hours >= 12 ? 'PM' : 'AM'}`;
}

export function DateTimeField({ label, mode, value, onChangeText, placeholder, minimumDate }: Props) {
  const [pickerVisible, setPickerVisible] = useState(false);
  const Icon = mode === 'date' ? CalendarDays : Clock3;

  return (
    <View style={styles.wrapper}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Choose ${label.toLowerCase()}`}
        onPress={() => setPickerVisible(true)}
        style={styles.nativeInput}
      >
        <Icon size={17} color={theme.color.green} />
        <Text style={[styles.value, !value && styles.placeholder]}>{value || placeholder || `Select ${mode}`}</Text>
      </Pressable>
      {pickerVisible ? (
        <DateTimePicker
          value={parseValue(value, mode)}
          mode={mode}
          display={Platform.OS === 'ios' ? 'compact' : 'default'}
          minimumDate={mode === 'date' ? minimumDate : undefined}
          onChange={(_event, selectedDate) => {
            setPickerVisible(false);
            if (selectedDate) onChangeText(fromDate(selectedDate, mode));
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: 8, marginBottom: 16 },
  label: { color: theme.color.ink, fontSize: 15, fontWeight: '700' },
  nativeInput: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 15,
    borderWidth: 1,
    borderColor: theme.color.line,
    borderRadius: 13,
    backgroundColor: theme.color.white,
  },
  value: { color: theme.color.ink, fontSize: 16, flex: 1 },
  placeholder: { color: theme.color.muted },
});
