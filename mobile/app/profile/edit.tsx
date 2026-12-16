import { useRouter } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { RADIUS, SPACING, TYPOGRAPHY } from '@/constants/theme';
import { AVATAR_PRESETS, COMMUNICATION_GOALS, PROFICIENCY_LEVELS } from '@/constants/topics';
import { useTheme } from '@/hooks/useTheme';
import { api, ApiError } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';

export default function EditProfileScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { user, updateUser } = useAuthStore();

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [username, setUsername] = useState(user?.username || '');
  const [avatar, setAvatar] = useState(user?.avatar_url || 'avatar_1');
  const [level, setLevel] = useState(user?.proficiency_level || 'Beginner');
  const [nativeLang, setNativeLang] = useState(user?.native_language || '');
  const [goals, setGoals] = useState<string[]>(user?.communication_goals || ['Improve fluency']);
  const [timezone, setTimezone] = useState(user?.timezone || 'UTC');
  const [saving, setSaving] = useState(false);

  const toggleGoal = (goal: string) => {
    setGoals((prev) => (prev.includes(goal) ? prev.filter((g) => g !== goal) : [...prev, goal]));
  };

  const handleSave = async () => {
    if (goals.length === 0) {
      Alert.alert('Select a Goal', 'Please select at least one communication goal.');
      return;
    }
    setSaving(true);
    try {
      const updated = await api.updateMe({
        full_name: fullName.trim(),
        username: username.trim(),
        avatar_url: avatar,
        proficiency_level: level,
        native_language: nativeLang.trim(),
        communication_goals: goals,
        timezone: timezone.trim() || 'UTC',
      });
      await updateUser(updated);
      router.back();
    } catch (err) {
      Alert.alert('Update Failed', err instanceof ApiError ? err.message : 'Please try again.');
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
        <Text style={[styles.navTitle, { color: colors.textPrimary }]}>Edit Profile</Text>
        <View style={{ width: 28 }} />
      </View>

      <View style={styles.avatarRow}>
        {AVATAR_PRESETS.map((p) => (
          <Pressable
            key={p.id}
            onPress={() => setAvatar(p.id)}
            style={[styles.avatarOpt, { borderColor: avatar === p.id ? colors.primary : 'transparent' }]}
          >
            <Avatar name={fullName || p.label} avatarId={p.id} size={46} />
          </Pressable>
        ))}
      </View>

      <Input label="Full Name" value={fullName} onChangeText={setFullName} />
      <Input label="Username" value={username} onChangeText={setUsername} autoCapitalize="none" />
      <Input label="Native Language" value={nativeLang} onChangeText={setNativeLang} />
      <Input label="Time Zone" value={timezone} onChangeText={setTimezone} />

      <Text style={[styles.label, { color: colors.textPrimary }]}>Proficiency Level</Text>
      <View style={styles.chipRow}>
        {PROFICIENCY_LEVELS.map((l) => {
          const active = level === l;
          return (
            <Pressable
              key={l}
              onPress={() => setLevel(l)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? colors.primary : colors.card,
                  borderColor: active ? colors.primary : colors.border,
                },
              ]}
            >
              <Text style={{ color: active ? '#FFF' : colors.textPrimary, fontSize: 13 }}>{l}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={[styles.label, { color: colors.textPrimary }]}>Communication Goals</Text>
      <View style={styles.chipRow}>
        {COMMUNICATION_GOALS.map((g) => {
          const active = goals.includes(g);
          return (
            <Pressable
              key={g}
              onPress={() => toggleGoal(g)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? colors.primarySoft : colors.card,
                  borderColor: active ? colors.primary : colors.border,
                },
              ]}
            >
              <Text style={{ color: active ? colors.primary : colors.textPrimary, fontSize: 12 }}>{g}</Text>
            </Pressable>
          );
        })}
      </View>

      <Button title="Save Profile" onPress={handleSave} loading={saving} style={{ marginBottom: 32 }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  topNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: SPACING.md },
  backBtn: { padding: 4 },
  navTitle: { fontSize: TYPOGRAPHY.size.lg, fontFamily: TYPOGRAPHY.fontFamily.bold },
  avatarRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: SPACING.md },
  avatarOpt: { padding: 3, borderRadius: 999, borderWidth: 2 },
  label: { fontSize: TYPOGRAPHY.size.sm, fontFamily: TYPOGRAPHY.fontFamily.semibold, marginBottom: 8 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: SPACING.md },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: RADIUS.full, borderWidth: 1 },
});
