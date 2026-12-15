import { ChevronDown, Pill, Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AppButton, Card, Field, Notice } from '@/components/ui';
import { theme } from '@/constants/theme';
import { useCompactLayout } from '@/lib/use-compact-layout';

export type PrescriptionMedicine = {
  id: string;
  name: string;
  strength: string;
  dosage_form: string;
  doses: { id: string; label: string }[];
};

export type PrescriptionDraftItem = {
  medicine_id: string;
  dose_id: string;
  frequency: string;
  duration: string;
  instructions: string;
};

type Props = {
  catalog: PrescriptionMedicine[];
  items: PrescriptionDraftItem[];
  onItemsChange: (items: PrescriptionDraftItem[]) => void;
  notes: string;
  onNotesChange: (notes: string) => void;
  disabled?: boolean;
};

export function VisitPrescriptionComposer({
  catalog,
  items,
  onItemsChange,
  notes,
  onNotesChange,
  disabled = false,
}: Props) {
  const compact = useCompactLayout();
  const [medicineId, setMedicineId] = useState('');
  const [doseId, setDoseId] = useState('');
  const [frequency, setFrequency] = useState('');
  const [duration, setDuration] = useState('');
  const [instructions, setInstructions] = useState('');
  const [medicineOpen, setMedicineOpen] = useState(false);
  const [doseOpen, setDoseOpen] = useState(false);
  const medicine = catalog.find((item) => item.id === medicineId);
  const dose = medicine?.doses.find((item) => item.id === doseId);

  const addItem = () => {
    if (!medicine || !dose || !frequency.trim() || !duration.trim() || items.length >= 30) return;
    onItemsChange([...items, {
      medicine_id: medicine.id,
      dose_id: dose.id,
      frequency: frequency.trim(),
      duration: duration.trim(),
      instructions: instructions.trim(),
    }]);
    setDoseId('');
    setFrequency('');
    setDuration('');
    setInstructions('');
  };

  return (
    <Card style={styles.card}>
      <View style={styles.heading}>
        <View style={styles.icon}><Pill size={17} color={theme.color.green} /></View>
        <View style={styles.headingCopy}>
          <Text style={styles.title}>Prescription</Text>
          <Text style={styles.subtitle}>Add approved medicines and patient-specific directions to this visit.</Text>
        </View>
        {items.length > 0 ? <Text style={styles.count}>{items.length} added</Text> : null}
      </View>

      {catalog.length === 0 ? (
        <Notice>No approved medicines are available. Add medicines and dose options in the separate prescription master.</Notice>
      ) : (
        <>
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Medicine</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: medicineOpen, disabled }}
              disabled={disabled}
              onPress={() => setMedicineOpen((open) => !open)}
              style={[styles.select, disabled && styles.selectDisabled]}
            >
              <Text style={medicine ? styles.selectText : styles.placeholder}>
                {medicine
                  ? `${medicine.name}${medicine.strength ? ` · ${medicine.strength}` : ''}${medicine.dosage_form ? ` · ${medicine.dosage_form}` : ''}`
                  : 'Choose from the clinic medicine master'}
              </Text>
              <ChevronDown size={16} color={theme.color.muted} />
            </Pressable>
            {medicineOpen ? (
              <View style={styles.options}>
                {catalog.map((item) => (
                  <Pressable
                    accessibilityRole="button"
                    key={item.id}
                    onPress={() => {
                      setMedicineId(item.id);
                      setDoseId('');
                      setMedicineOpen(false);
                    }}
                    style={styles.option}
                  >
                    <Text style={styles.optionText}>{item.name}{item.strength ? ` · ${item.strength}` : ''}{item.dosage_form ? ` · ${item.dosage_form}` : ''}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Dose</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: doseOpen, disabled: disabled || !medicine || medicine.doses.length === 0 }}
              disabled={disabled || !medicine || medicine.doses.length === 0}
              onPress={() => setDoseOpen((open) => !open)}
              style={[styles.select, (!medicine || medicine.doses.length === 0 || disabled) && styles.selectDisabled]}
            >
              <Text style={dose ? styles.selectText : styles.placeholder}>
                {dose?.label ?? (medicine ? 'Choose an approved dose' : 'Choose a medicine first')}
              </Text>
              <ChevronDown size={16} color={theme.color.muted} />
            </Pressable>
            {doseOpen && medicine ? (
              <View style={styles.options}>
                {medicine.doses.map((item) => (
                  <Pressable
                    accessibilityRole="button"
                    key={item.id}
                    onPress={() => {
                      setDoseId(item.id);
                      setDoseOpen(false);
                    }}
                    style={styles.option}
                  >
                    <Text style={styles.optionText}>{item.label}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {medicine && medicine.doses.length === 0 ? (
              <Text style={styles.hint}>No dose is approved for this medicine yet.</Text>
            ) : null}
          </View>

          <View style={[styles.twoColumns, compact && styles.twoColumnsCompact]}>
            <Field label="Frequency · required" value={frequency} onChangeText={setFrequency} placeholder="Clinician-confirmed schedule" maxLength={100} editable={!disabled} />
            <Field label="Duration · required" value={duration} onChangeText={setDuration} placeholder="e.g. 5 days" maxLength={100} editable={!disabled} />
          </View>
          <Field label="Directions for this patient (optional)" value={instructions} onChangeText={setInstructions} placeholder="e.g. Take after food" maxLength={500} editable={!disabled} />
          <AppButton
            variant="outline"
            onPress={addItem}
            disabled={disabled || !medicine || !dose || !frequency.trim() || !duration.trim() || items.length >= 30}
            icon={<Plus size={16} color={theme.color.ink} />}
          >
            Add medicine
          </AppButton>
        </>
      )}

      {items.length > 0 ? (
        <View style={styles.items}>
          <Text style={styles.label}>Visit prescription · {items.length} medicine(s)</Text>
          {items.map((item, index) => {
            const selectedMedicine = catalog.find((entry) => entry.id === item.medicine_id);
            const selectedDose = selectedMedicine?.doses.find((entry) => entry.id === item.dose_id);
            return (
              <View key={`${item.medicine_id}-${item.dose_id}-${index}`} style={styles.item}>
                <View style={styles.itemCopy}>
                  <Text style={styles.itemTitle}>{selectedMedicine?.name ?? 'Medicine'}{selectedMedicine?.strength ? ` · ${selectedMedicine.strength}` : ''}</Text>
                  <Text style={styles.itemDetail}>{selectedDose?.label ?? 'Dose'} · {item.frequency} · {item.duration}</Text>
                  {item.instructions ? <Text style={styles.itemDetail}>{item.instructions}</Text> : null}
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove medicine ${index + 1}`}
                  disabled={disabled}
                  onPress={() => onItemsChange(items.filter((_, itemIndex) => itemIndex !== index))}
                  style={styles.remove}
                >
                  <Trash2 size={16} color={theme.color.danger} />
                </Pressable>
              </View>
            );
          })}
        </View>
      ) : null}
      <Field
        label="Prescription notes (optional)"
        value={notes}
        onChangeText={onNotesChange}
        placeholder="Follow-up or patient-specific instructions"
        maxLength={4000}
        multiline
        editable={!disabled}
        style={styles.notes}
      />
      <Text style={styles.disclaimer}>Medicine and dose options come from the separate clinic master. Confirm every direction for this patient before saving.</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12, padding: 16 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  icon: { width: 36, height: 36, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.mint },
  headingCopy: { flex: 1, gap: 3 },
  title: { color: theme.color.ink, fontSize: 16, fontWeight: '800' },
  subtitle: { color: theme.color.muted, fontSize: 12, lineHeight: 18 },
  count: { color: theme.color.green, fontSize: 11, fontWeight: '800' },
  fieldGroup: { gap: 6 },
  label: { color: theme.color.ink, fontSize: 12, fontWeight: '800' },
  select: { minHeight: 48, borderWidth: 1, borderColor: theme.color.line, borderRadius: 12, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, backgroundColor: theme.color.white },
  selectDisabled: { opacity: 0.6 },
  selectText: { flex: 1, color: theme.color.ink, fontSize: 13, fontWeight: '600' },
  placeholder: { flex: 1, color: theme.color.muted, fontSize: 13 },
  options: { borderWidth: 1, borderColor: theme.color.line, borderRadius: 12, overflow: 'hidden', backgroundColor: theme.color.white },
  option: { paddingHorizontal: 13, paddingVertical: 11, borderBottomWidth: 1, borderColor: theme.color.line },
  optionText: { color: theme.color.ink, fontSize: 13, lineHeight: 18 },
  hint: { color: theme.color.muted, fontSize: 11 },
  twoColumns: { flexDirection: 'row', gap: 12 },
  twoColumnsCompact: { flexDirection: 'column', gap: 0 },
  items: { gap: 8, paddingTop: 6 },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 11, borderRadius: 11, backgroundColor: theme.color.paper, borderWidth: 1, borderColor: theme.color.line },
  itemCopy: { flex: 1, gap: 3 },
  itemTitle: { color: theme.color.ink, fontSize: 13, fontWeight: '800' },
  itemDetail: { color: theme.color.inkSoft, fontSize: 11, lineHeight: 16 },
  remove: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: theme.color.coralSoft },
  notes: { minHeight: 76 },
  disclaimer: { color: theme.color.muted, fontSize: 10, lineHeight: 15 },
});
