import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { api } from '@/services/api';
import { Conversation } from '@/types/api';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function configureNotificationsAndRegisterDevice(): Promise<string | null> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('speakmate_calls', {
      name: 'Conversation Reminders & Calls',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#6366F1',
    });
    await Notifications.setNotificationChannelAsync('speakmate_feedback', {
      name: 'AI Communication Feedback',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;
  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== 'granted') {
    return null;
  }

  if (!Device.isDevice) {
    return null;
  }

  try {
    const projectId =
      Constants?.expoConfig?.extra?.eas?.projectId ?? Constants?.easConfig?.projectId;
    const tokenRes = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined
    );
    const expoPushToken = tokenRes.data;
    if (expoPushToken) {
      await api.registerDevice(
        expoPushToken,
        Platform.OS === 'ios' ? 'ios' : 'android'
      );
      return expoPushToken;
    }
  } catch {
    // Push token registration requires EAS/FCM config on Android
  }
  return null;
}

export async function scheduleLocalConversationReminders(conv: Conversation): Promise<void> {
  const startMs = new Date(conv.scheduled_at).getTime();
  const now = Date.now();

  const offsets: { msBefore: number; label: string }[] = [
    { msBefore: 15 * 60 * 1000, label: '15 minutes' },
    { msBefore: 5 * 60 * 1000, label: '5 minutes' },
  ];

  for (const { msBefore, label } of offsets) {
    const triggerMs = startMs - msBefore;
    if (triggerMs > now + 5000) {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: `Upcoming Session in ${label}`,
          body: `"${conv.title}" starts in ${label}.`,
          data: { type: 'conversation_reminder', reference_id: conv.id },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(triggerMs),
        },
      });
    }
  }
}

export async function scheduleDailyPracticeReminder(hour: number, minute: number): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Time for English Practice!',
      body: 'A quick 10-minute conversation builds lasting speaking confidence.',
      data: { type: 'daily_reminder' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour,
      minute,
    },
  });
}
