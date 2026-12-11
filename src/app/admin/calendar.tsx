import { CalendarDays, Check, ChevronLeft, ChevronRight, Plus } from 'lucide-react-native';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '@/auth/AuthProvider';
import { StaffArea } from '@/components/StaffArea';
import { AppButton, Card, Field, Notice } from '@/components/ui';
import { DateTimeField } from '@/components/DateTimeField';
import { getAppointmentServiceLabel } from '@/constants/appointment-services';
import { theme } from '@/constants/theme';
import { formatDateDisplay, formatDateTimeDisplay, formatTimeDisplay, goaAppointmentIso, goaDateInput } from '@/lib/dates';
import { apiGet, apiPatch, apiPost } from '@/lib/api';
import { cancelTaskReminder, scheduleTaskReminder } from '@/lib/task-reminders';

type CalendarAppointment = {
  id: string;
  appointment_at: string;
  service_type?: string | null;
  status: string;
  patients: { id: string; full_name: string; patient_code: string } | null;
  clinics: { name: string } | null;
};

type DoctorTask = {
  id: string;
  title: string;
  notes: string;
  due_at: string;
  reminder_at: string | null;
  is_complete: boolean;
};

function mondayOf(date: Date) {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = result.getDay();
  result.setDate(result.getDate() - ((day + 6) % 7));
  return result;
}

export default function CalendarScreen() {
  const { profile } = useAuth();
  const [weekOffset, setWeekOffset] = useState(0);
  const [appointments, setAppointments] = useState<CalendarAppointment[]>([]);
  const [tasks, setTasks] = useState<DoctorTask[]>([]);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskNotes, setTaskNotes] = useState('');
  const [taskDate, setTaskDate] = useState(goaDateInput());
  const [taskTime, setTaskTime] = useState('3:00 PM');
  const [reminderLead, setReminderLead] = useState(30);
  const [savingTask, setSavingTask] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const weekStart = useMemo(() => {
    const start = mondayOf(new Date());
    start.setDate(start.getDate() + weekOffset * 7);
    return start;
  }, [weekOffset]);
  const weekEnd = useMemo(() => new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 7), [weekStart]);

  const loadCalendar = useCallback(async () => {
    if (profile?.role !== 'doctor' && profile?.role !== 'admin') {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { appointments: appointmentRows, tasks: taskRows } = await apiGet<{
        appointments: CalendarAppointment[];
        tasks: DoctorTask[];
      }>('calendar', { from: weekStart.toISOString(), to: weekEnd.toISOString() });
      setAppointments(appointmentRows);
      setTasks(taskRows);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load the clinic calendar.');
    } finally {
      setLoading(false);
    }
  }, [profile?.role, weekEnd, weekStart]);

  useEffect(() => {
    const timer = setTimeout(() => { void loadCalendar(); }, 0);
    return () => clearTimeout(timer);
  }, [loadCalendar]);

  const addTask = async () => {
    if (profile?.role !== 'doctor' && profile?.role !== 'admin') return;
    const dueAt = goaAppointmentIso(taskDate, taskTime);
    if (taskTitle.trim().length < 2 || !dueAt || new Date(dueAt).getTime() <= Date.now()) {
      setError('Enter a task title and choose a valid future date and time.');
      return;
    }

    const reminderAt = new Date(Math.max(Date.now() + 5000, new Date(dueAt).getTime() - reminderLead * 60_000));
    setSavingTask(true);
    setError(null);
    setSuccess(null);
    let task: DoctorTask;
    try {
      ({ task } = await apiPost<{ task: DoctorTask }>('tasks', {
        title: taskTitle.trim(),
        notes: taskNotes.trim(),
        due_at: dueAt,
        reminder_at: reminderAt.toISOString(),
      }));
    } catch (taskError) {
      setSavingTask(false);
      setError(`Could not save this task: ${taskError instanceof Error ? taskError.message : 'server error'}`);
      return;
    }
    setSavingTask(false);

    let reminderMessage = 'Task saved.';
    try {
      const reminderId = await scheduleTaskReminder(task.id, task.title, reminderAt);
      if (!reminderId) {
        reminderMessage = 'Task saved. Device notifications were not enabled, so no local reminder was scheduled.';
      } else if (Platform.OS === 'web') {
        reminderMessage = 'Task saved. Browser reminder is scheduled while this tab remains open.';
      } else {
        reminderMessage = 'Task saved with a device reminder.';
      }
    } catch (reminderError) {
      reminderMessage = `Task saved, but its device reminder could not be scheduled: ${reminderError instanceof Error ? reminderError.message : 'unknown notification error'}`;
    }

    setTaskTitle('');
    setTaskNotes('');
    setSuccess(reminderMessage);
    await loadCalendar();
  };

  const toggleTask = async (task: DoctorTask) => {
    setError(null);
    setSuccess(null);
    const isComplete = !task.is_complete;
    try {
      await apiPatch('task', { is_complete: isComplete }, { id: task.id });
    } catch (updateError) {
      setError(`Could not update task: ${updateError instanceof Error ? updateError.message : 'server error'}`);
      return;
    }
    if (isComplete) {
      try {
        await cancelTaskReminder(task.id);
      } catch (reminderError) {
        setError(`Task marked complete, but its local reminder could not be cancelled: ${reminderError instanceof Error ? reminderError.message : 'unknown notification error'}`);
      }
    }
    await loadCalendar();
  };

  const groupedAppointments = useMemo(() => {
    const days: { date: Date; rows: CalendarAppointment[] }[] = [];
    for (let index = 0; index < 7; index += 1) {
      const date = new Date(weekStart);
      date.setDate(weekStart.getDate() + index);
      days.push({
        date,
        rows: appointments.filter((item) => {
          const itemDate = new Date(item.appointment_at);
          return itemDate.getFullYear() === date.getFullYear()
            && itemDate.getMonth() === date.getMonth()
            && itemDate.getDate() === date.getDate();
        }),
      });
    }
    return days;
  }, [appointments, weekStart]);

  return (
    <StaffArea active="Calendar" title="One calendar, every clinic">
      <View style={styles.content}>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {success ? <Notice tone="success">{success}</Notice> : null}
        <Card style={styles.weekBar}>
          <Pressable onPress={() => setWeekOffset((offset) => offset - 1)} style={styles.weekArrow}>
            <ChevronLeft size={17} color={theme.color.ink} />
          </Pressable>
          <View style={styles.weekLabel}>
            <CalendarDays size={17} color={theme.color.green} />
            <Text style={styles.weekText}>
              {formatDateDisplay(weekStart)} – {formatDateDisplay(new Date(weekEnd.getTime() - 86400000))}
            </Text>
          </View>
          <Pressable onPress={() => setWeekOffset((offset) => offset + 1)} style={styles.weekArrow}>
            <ChevronRight size={17} color={theme.color.ink} />
          </Pressable>
          <Text style={styles.weekCount}>{appointments.length} visits</Text>
        </Card>
        {loading ? <Text style={styles.loading}>Loading clinic schedules…</Text> : null}
        <View style={styles.days}>
          {groupedAppointments.map(({ date, rows }) => (
            <Card key={date.toISOString()} style={[styles.dayCard, rows.length > 0 && styles.dayCardActive]}>
              <View style={styles.dayHeading}>
                <View>
                  <Text style={styles.dayName}>{date.toLocaleDateString('en-IN', { weekday: 'long' })}</Text>
                  <Text style={styles.dayDate}>{formatDateDisplay(date)}</Text>
                </View>
                <View style={styles.dayCount}><Text style={styles.dayCountText}>{rows.length}</Text></View>
              </View>
              {rows.length === 0 ? <Text style={styles.noVisits}>No appointments scheduled</Text> : null}
              {rows.map((item) => (
                <View key={item.id} style={styles.visitRow}>
                  <View style={styles.timeMark} />
                  <View style={styles.visitCopy}>
                    <Text style={styles.visitTime}>{formatTimeDisplay(item.appointment_at)}</Text>
                    {item.patients?.id ? (
                      <Pressable onPress={() => router.push({ pathname: '/admin/patient/[id]', params: { id: item.patients!.id } })}>
                        <Text style={styles.visitName}>{item.patients.full_name}</Text>
                      </Pressable>
                    ) : <Text style={styles.visitName}>{item.patients?.full_name ?? 'Patient'}</Text>}
                    <Text style={styles.visitClinic}>{getAppointmentServiceLabel(item.service_type)}</Text>
                    <Text style={styles.visitClinic}>{item.clinics?.name ?? 'Clinic'}</Text>
                    {item.patients?.id ? (
                      <Pressable onPress={() => router.push({ pathname: '/admin/patient/[id]', params: { id: item.patients!.id } })}>
                        <Text style={styles.patientCodeLink}>{item.patients.patient_code}</Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              ))}
              {tasks.filter((task) => {
                const taskDate = new Date(task.due_at);
                return taskDate.getFullYear() === date.getFullYear()
                  && taskDate.getMonth() === date.getMonth()
                  && taskDate.getDate() === date.getDate();
              }).map((task) => (
                <Pressable key={task.id} onPress={() => void toggleTask(task)} style={styles.taskRow}>
                  <View style={[styles.taskCheck, task.is_complete && styles.taskCheckDone]}>
                    {task.is_complete ? <Check size={11} color={theme.color.white} /> : null}
                  </View>
                  <View style={styles.taskCopy}>
                    <Text style={[styles.taskTitle, task.is_complete && styles.taskTitleDone]}>{task.title}</Text>
                    <Text style={styles.taskTime}>{formatTimeDisplay(task.due_at)} · Task</Text>
                  </View>
                </Pressable>
              ))}
            </Card>
          ))}
        </View>

        <Card style={styles.taskCard}>
          <Text style={styles.capacityTitle}>Practice tasks & reminders</Text>
          <Text style={styles.capacityDescription}>Add a follow-up, call or clinic task to your calendar. Reminders are scheduled on this device.</Text>
          <Field label="Task" value={taskTitle} onChangeText={setTaskTitle} placeholder="e.g. Call patient about follow-up" />
          <Field label="Notes (optional)" value={taskNotes} onChangeText={setTaskNotes} placeholder="A short reminder for yourself" />
          <View style={styles.taskFields}>
            <View style={styles.taskField}>
              <DateTimeField label="Due date (Goa time)" mode="date" value={taskDate} onChangeText={setTaskDate} placeholder="05/11/2026" />
            </View>
            <View style={styles.taskField}>
              <DateTimeField label="Time" mode="time" value={taskTime} onChangeText={setTaskTime} placeholder="3:00 PM" />
            </View>
          </View>
          <Text style={styles.fieldLabel}>Remind me</Text>
          <View style={styles.reminderChoices}>
            {[
              { value: 15, label: '15 min before' },
              { value: 30, label: '30 min before' },
              { value: 1440, label: '1 day before' },
            ].map((choice) => (
              <Pressable key={choice.value} onPress={() => setReminderLead(choice.value)} style={[styles.reminderChoice, reminderLead === choice.value && styles.reminderChoiceActive]}>
                <Text style={[styles.reminderText, reminderLead === choice.value && styles.reminderTextActive]}>{choice.label}</Text>
              </Pressable>
            ))}
          </View>
          <AppButton compact onPress={() => void addTask()} disabled={savingTask} icon={<Plus size={14} color={theme.color.white} />}>
            {savingTask ? 'Saving task…' : 'Add to calendar'}
          </AppButton>
          {tasks.length > 0 ? (
            <View style={styles.tasksList}>
              <Text style={styles.fieldLabel}>This week’s tasks</Text>
              {tasks.map((task) => (
                <Pressable key={task.id} onPress={() => void toggleTask(task)} style={styles.taskListRow}>
                  <View style={[styles.taskCheck, task.is_complete && styles.taskCheckDone]}>
                    {task.is_complete ? <Check size={11} color={theme.color.white} /> : null}
                  </View>
                  <View style={styles.taskCopy}>
                    <Text style={[styles.taskTitle, task.is_complete && styles.taskTitleDone]}>{task.title}</Text>
                    <Text style={styles.taskTime}>{formatDateTimeDisplay(task.due_at)}</Text>
                  </View>
                </Pressable>
              ))}
            </View>
          ) : null}
        </Card>

        <Card style={styles.capacityCard}>
          <Text style={styles.capacityTitle}>Appointment slot capacity</Text>
          <Text style={styles.capacityDescription}>Each 30-minute clinic slot accepts up to two appointments. Available days and hours come from the clinic schedule.</Text>
        </Card>
      </View>
    </StaffArea>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingBottom: 30 },
  weekBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 11 },
  weekArrow: { height: 34, width: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: theme.color.mint },
  weekLabel: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  weekText: { color: theme.color.ink, fontSize: 15, fontWeight: '700' },
  weekCount: { color: theme.color.muted, fontSize: 13, paddingHorizontal: 7 },
  loading: { color: theme.color.muted, fontSize: 14 },
  days: { gap: 9 },
  dayCard: { padding: 15 },
  dayCardActive: { borderColor: theme.color.mintDark },
  dayHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dayName: { color: theme.color.ink, fontSize: 15, fontWeight: '700' },
  dayDate: { color: theme.color.muted, fontSize: 13, marginTop: 3 },
  dayCount: { minWidth: 24, height: 24, paddingHorizontal: 6, borderRadius: 12, backgroundColor: theme.color.mint, alignItems: 'center', justifyContent: 'center' },
  dayCountText: { color: theme.color.green, fontSize: 13, fontWeight: '800' },
  noVisits: { color: theme.color.muted, fontSize: 14, paddingTop: 12 },
  visitRow: { flexDirection: 'row', alignItems: 'stretch', gap: 10, marginTop: 12, paddingLeft: 2 },
  timeMark: { width: 3, borderRadius: 2, backgroundColor: theme.color.coral },
  visitCopy: { gap: 3 },
  visitTime: { color: theme.color.green, fontSize: 13, fontWeight: '800' },
  visitName: { color: theme.color.ink, fontSize: 15, fontWeight: '700' },
  visitClinic: { color: theme.color.muted, fontSize: 13 },
  patientCodeLink: { color: theme.color.green, fontSize: 13, fontWeight: '700', textDecorationLine: 'underline' },
  capacityCard: { padding: 19, marginTop: 7 },
  taskCard: { padding: 19, marginTop: 7, gap: 5 },
  taskFields: { flexDirection: 'row', gap: 12 },
  taskField: { flex: 1 },
  fieldLabel: { color: theme.color.ink, fontSize: 14, fontWeight: '700', marginBottom: 8, marginTop: 2 },
  reminderChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  reminderChoice: { borderWidth: 1, borderColor: theme.color.line, borderRadius: 18, paddingHorizontal: 11, paddingVertical: 8 },
  reminderChoiceActive: { backgroundColor: theme.color.ink, borderColor: theme.color.ink },
  reminderText: { color: theme.color.ink, fontSize: 13, fontWeight: '700' },
  reminderTextActive: { color: theme.color.white },
  tasksList: { gap: 9, borderTopWidth: 1, borderColor: theme.color.line, paddingTop: 14, marginTop: 9 },
  taskListRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  taskRow: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 12, paddingLeft: 2 },
  taskCheck: { width: 18, height: 18, borderRadius: 7, borderWidth: 1.5, borderColor: theme.color.green, alignItems: 'center', justifyContent: 'center' },
  taskCheckDone: { backgroundColor: theme.color.green, borderColor: theme.color.green },
  taskCopy: { flex: 1, gap: 3 },
  taskTitle: { color: theme.color.ink, fontSize: 14, fontWeight: '700' },
  taskTitleDone: { color: theme.color.muted, textDecorationLine: 'line-through' },
  taskTime: { color: theme.color.muted, fontSize: 13 },
  capacityTitle: { color: theme.color.ink, fontSize: 14, fontWeight: '700' },
  capacityDescription: { color: theme.color.muted, fontSize: 14, lineHeight: 20, marginTop: 5, marginBottom: 12 },
});
