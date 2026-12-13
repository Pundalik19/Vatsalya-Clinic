import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { clinicBrand } from '@/constants/clinic-brand';

const storageKey = (taskId: string) => `task-reminder:${taskId}`;

async function saveReminderId(taskId: string, reminderId: string) {
  if (Platform.OS === 'web') {
    globalThis.localStorage?.setItem(storageKey(taskId), reminderId);
  } else {
    await SecureStore.setItemAsync(storageKey(taskId), reminderId);
  }
}

async function readReminderId(taskId: string) {
  if (Platform.OS === 'web') return globalThis.localStorage?.getItem(storageKey(taskId)) ?? null;
  return SecureStore.getItemAsync(storageKey(taskId));
}

async function removeReminderId(taskId: string) {
  if (Platform.OS === 'web') {
    globalThis.localStorage?.removeItem(storageKey(taskId));
  } else {
    await SecureStore.deleteItemAsync(storageKey(taskId));
  }
}

export async function scheduleTaskReminder(taskId: string, title: string, reminderAt: Date) {
  if (reminderAt.getTime() <= Date.now()) {
    throw new Error('Choose a reminder time in the future.');
  }

  if (Platform.OS === 'web') {
    const NotificationApi = globalThis.Notification;
    if (!NotificationApi) return null;
    const permission = NotificationApi.permission === 'granted'
      ? 'granted'
      : await NotificationApi.requestPermission();
    if (permission !== 'granted') return null;

    const delay = reminderAt.getTime() - Date.now();
    if (delay > 2_147_000_000) return null;
    const reminderId = globalThis.setTimeout(() => {
      new NotificationApi(`${clinicBrand.appName} reminder`, { body: title });
    }, delay).toString();
    await saveReminderId(taskId, reminderId);
    return reminderId;
  }

  const Notifications = await import('expo-notifications');
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('task-reminders', {
      name: 'Task reminders',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  const currentPermission = await Notifications.getPermissionsAsync();
  const permission = currentPermission.granted
    ? currentPermission
    : await Notifications.requestPermissionsAsync();
  if (!permission.granted) return null;

  const reminderId = await Notifications.scheduleNotificationAsync({
    content: {
      title: `${clinicBrand.appName} reminder`,
      body: title,
      data: { taskId },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: reminderAt,
      channelId: 'task-reminders',
    },
  });
  await saveReminderId(taskId, reminderId);
  return reminderId;
}

export async function cancelTaskReminder(taskId: string) {
  const reminderId = await readReminderId(taskId);
  if (!reminderId) return;
  if (Platform.OS === 'web') {
    globalThis.clearTimeout(Number(reminderId));
  } else {
    const Notifications = await import('expo-notifications');
    await Notifications.cancelScheduledNotificationAsync(reminderId);
  }
  await removeReminderId(taskId);
}
