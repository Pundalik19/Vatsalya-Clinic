import { createElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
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

function toInputValue(value: string, mode: Props['mode']) {
  if (mode === 'date') {
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
    return match ? `${match[3]}-${match[2]}-${match[1]}` : '';
  }
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(value.trim());
  if (!match) return '';
  let hours = Number(match[1]) % 12;
  if (match[3].toUpperCase() === 'PM') hours += 12;
  return `${String(hours).padStart(2, '0')}:${match[2]}`;
}

function fromTimeInput(value: string) {
  const [hourText, minute] = value.split(':');
  const hours = Number(hourText);
  return `${hours % 12 || 12}:${minute} ${hours >= 12 ? 'PM' : 'AM'}`;
}

export function DateTimeField({ label, mode, value, onChangeText, placeholder, minimumDate }: Props) {
  const Icon = mode === 'date' ? CalendarDays : Clock3;
  const minimum = minimumDate
    ? `${minimumDate.getFullYear()}-${String(minimumDate.getMonth() + 1).padStart(2, '0')}-${String(minimumDate.getDate()).padStart(2, '0')}`
    : undefined;
  return (
    <View style={styles.wrapper}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputWrap}>
        <Icon size={17} color={theme.color.green} />
        {createElement('input', {
          type: mode,
          value: toInputValue(value, mode),
          lang: mode === 'date' ? 'en-GB' : undefined,
          placeholder,
          min: mode === 'date' ? minimum : undefined,
          onChange: (event: { currentTarget: { value: string } }) => {
            const next = event.currentTarget.value;
            if (!next) return;
            if (mode === 'date') {
              const [year, month, day] = next.split('-');
              onChangeText(`${day}/${month}/${year}`);
            } else {
              onChangeText(fromTimeInput(next));
            }
          },
          'aria-label': label,
          style: {
            border: 0,
            outline: 'none',
            background: 'transparent',
            color: theme.color.ink,
            fontSize: 16,
            width: '100%',
            minHeight: 46,
            fontFamily: 'inherit',
          },
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: 8, marginBottom: 16 },
  label: { color: theme.color.ink, fontSize: 15, fontWeight: '700' },
  inputWrap: {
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
});
