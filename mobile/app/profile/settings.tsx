import { useRouter } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { RADIUS, SPACING, TYPOGRAPHY } from '@/constants/theme';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useTheme } from '@/hooks/useTheme';
import { api } from '@/services/api';
import { scheduleDailyPracticeReminder } from '@/services/notifications';
import { useAuthStore } from '@/stores/authStore';
import { ThemeMode, useThemeStore } from '@/stores/themeStore';

export default function SettingsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { isOnline } = useNetworkStatus();
  const { mode, setThemeMode } = useThemeStore();
  const { user, updateUser } = useAuthStore();

  const [reminderEnabled, setReminderEnabled] = useState(user?.daily_reminder_enabled ?? true);
  const [reminderTime, setReminderTime] = useState(user?.daily_reminder_time ?? '20:00');
  const [dailyGoal, setDailyGoal] = useState(String(user?.daily_goal_minutes ?? 10));
  const [saving, setSaving] = useState(false);

  const handleSaveSettings = async () => {
    if (!isOnline) {
      Alert.alert('Offline', 'Appearance changes are saved locally. Connect to update server reminder preferences.');
      return;
    }
    setSaving(true);
    try {
      const updated = await api.updateMe({
        daily_reminder_enabled: reminderEnabled,
        daily_reminder_time: reminderTime,
        daily_goal_minutes: Math.max(5, Math.min(120, Number(dailyGoal) || 10)),
      });
      await updateUser(updated);
      if (reminderEnabled) {
        const [hr, min] = reminderTime.split(':').map((n) => parseInt(n, 10) || 0);
        await scheduleDailyPracticeReminder(hr, min).catch(() => {});
      }
      Alert.alert('Saved', 'Your settings have been updated.');
    } catch {
      Alert.alert('Error', 'Could not save server preferences.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen scroll>
      <View style={styles.topNav}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={[styles.navTitle, { color: colors.textPrimary }]}>Settings</Text>
        <View style={{ width: 28 }} />
      </View>

      <Card style={styles.card}>
        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Appearance</Text>
        <Text style={[styles.sub, { color: colors.textSecondary }]}>
          Works offline and saves locally on this device
        </Text>
        <View style={styles.themeRow}>
          {(['light', 'dark', 'system'] as ThemeMode[]).map((opt) => {
            const active = mode === opt;
            return (
              <Pressable
                key={opt}
                onPress={() => setThemeMode(opt)}
                style={[
                  styles.themePill,
                  {
                    backgroundColor: active ? colors.primary : colors.elevated,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: active ? '#FFF' : colors.textPrimary,
                    fontFamily: TYPOGRAPHY.fontFamily.semibold,
                    textTransform: 'capitalize',
                  }}
                >
                  {opt}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      <Card style={styles.card}>
        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
          Practice Goals & Daily Reminders
        </Text>
        <View style={styles.switchRow}>
          <Text style={[styles.switchLabel, { color: colors.textPrimary }]}>
            Daily Practice Reminder
          </Text>
          <Switch value={reminderEnabled} onValueChange={setReminderEnabled} />
        </View>
        <Input
          label="Reminder Time (HH:MM, 24h)"
          value={reminderTime}
          onChangeText={setReminderTime}
          placeholder="20:00"
        />
        <Input
          label="Daily Goal (Minutes)"
          value={dailyGoal}
          onChangeText={setDailyGoal}
          keyboardType="number-pad"
        />
        <Button title="Save Preferences" onPress={handleSaveSettings} loading={saving} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: SPACING.md },
  backBtn: { padding: 4 },
  navTitle: { fontSize: TYPOGRAPHY.size.lg, fontFamily: TYPOGRAPHY.fontFamily.bold },
  card: { marginBottom: SPACING.lg },
  sectionTitle: { fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.bold, marginBottom: 4 },
  sub: { fontSize: TYPOGRAPHY.size.xs, marginBottom: 12 },
  themeRow: { flexDirection: 'row', gap: 10 },
  themePill: { flex: 1, paddingVertical: 10, borderRadius: RADIUS.md, borderWidth: 1, alignItems: 'center' },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 12 },
  switchLabel: { fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.medium },
});
