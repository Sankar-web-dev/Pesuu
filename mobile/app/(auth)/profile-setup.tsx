import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { RADIUS, SPACING, TYPOGRAPHY } from '@/constants/theme';
import {
  AVATAR_PRESETS,
  COMMUNICATION_GOALS,
  CONVERSATION_TOPICS,
  PROFICIENCY_LEVELS,
} from '@/constants/topics';
import { useTheme } from '@/hooks/useTheme';
import { ProfileSetupFormValues, profileSetupSchema } from '@/schemas/validation';
import { api, ApiError } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';

export default function ProfileSetupScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { user, updateUser } = useAuthStore();
  const [serverError, setServerError] = useState<string | null>(null);

  const detectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  const {
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<ProfileSetupFormValues>({
    resolver: zodResolver(profileSetupSchema),
    defaultValues: {
      avatar_url: user?.avatar_url || 'avatar_1',
      proficiency_level: (user?.proficiency_level as any) || 'Beginner',
      native_language: user?.native_language || '',
      communication_goals: user?.communication_goals?.length
        ? user.communication_goals
        : ['Improve fluency'],
      preferred_topics: user?.preferred_topics?.length
        ? user.preferred_topics
        : ['General conversation'],
      timezone: user?.timezone || detectedTz,
    },
  });

  const selectedAvatar = watch('avatar_url');
  const selectedLevel = watch('proficiency_level');
  const selectedGoals = watch('communication_goals');
  const selectedTopics = watch('preferred_topics');

  const toggleItem = (field: 'communication_goals' | 'preferred_topics', item: string) => {
    const current = field === 'communication_goals' ? selectedGoals : selectedTopics;
    const next = current.includes(item)
      ? current.filter((x) => x !== item)
      : [...current, item];
    setValue(field, next, { shouldValidate: true });
  };

  const onSubmit = async (values: ProfileSetupFormValues) => {
    setServerError(null);
    try {
      const updated = await api.updateMe(values);
      await updateUser(updated);
      router.replace('/(tabs)');
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Failed to save profile.');
    }
  };

  return (
    <Screen scroll>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>Set up your profile</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Help us match you with the right speaking partners
        </Text>
      </View>

      {serverError && (
        <View style={[styles.errBox, { backgroundColor: colors.errorSoft }]}>
          <Text style={[styles.errText, { color: colors.error }]}>{serverError}</Text>
        </View>
      )}

      <Text style={[styles.sectionLabel, { color: colors.textPrimary }]}>Choose Avatar</Text>
      <View style={styles.avatarRow}>
        {AVATAR_PRESETS.map((preset) => {
          const active = selectedAvatar === preset.id;
          return (
            <Pressable
              key={preset.id}
              onPress={() => setValue('avatar_url', preset.id)}
              style={[
                styles.avatarOption,
                { borderColor: active ? colors.primary : 'transparent' },
              ]}
            >
              <Avatar name={user?.full_name || preset.label} avatarId={preset.id} size={48} />
            </Pressable>
          );
        })}
      </View>

      <Text style={[styles.sectionLabel, { color: colors.textPrimary }]}>
        English Proficiency Level
      </Text>
      <View style={styles.chipRow}>
        {PROFICIENCY_LEVELS.map((lvl) => {
          const active = selectedLevel === lvl;
          return (
            <Pressable
              key={lvl}
              onPress={() => setValue('proficiency_level', lvl)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? colors.primary : colors.card,
                  borderColor: active ? colors.primary : colors.border,
                },
              ]}
            >
              <Text style={{ color: active ? '#FFF' : colors.textPrimary, fontFamily: TYPOGRAPHY.fontFamily.medium }}>
                {lvl}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Controller
        control={control}
        name="native_language"
        render={({ field: { onChange, value } }) => (
          <Input
            label="Native Language (Optional)"
            placeholder="e.g. Hindi, Spanish, Tamil, Arabic"
            value={value}
            onChangeText={onChange}
          />
        )}
      />

      <Text style={[styles.sectionLabel, { color: colors.textPrimary }]}>Communication Goals</Text>
      <View style={styles.chipRow}>
        {COMMUNICATION_GOALS.map((goal) => {
          const active = selectedGoals.includes(goal);
          return (
            <Pressable
              key={goal}
              onPress={() => toggleItem('communication_goals', goal)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? colors.primarySoft : colors.card,
                  borderColor: active ? colors.primary : colors.border,
                },
              ]}
            >
              <Text
                style={{
                  color: active ? colors.primary : colors.textPrimary,
                  fontFamily: TYPOGRAPHY.fontFamily.medium,
                  fontSize: TYPOGRAPHY.size.sm,
                }}
              >
                {goal}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {errors.communication_goals && (
        <Text style={[styles.errText, { color: colors.error, marginBottom: 10 }]}>
          {errors.communication_goals.message}
        </Text>
      )}

      <Text style={[styles.sectionLabel, { color: colors.textPrimary }]}>
        Preferred Conversation Topics
      </Text>
      <View style={styles.chipRow}>
        {CONVERSATION_TOPICS.filter((t) => t !== 'Custom topic').map((topic) => {
          const active = selectedTopics.includes(topic);
          return (
            <Pressable
              key={topic}
              onPress={() => toggleItem('preferred_topics', topic)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? colors.accentSoft : colors.card,
                  borderColor: active ? colors.accent : colors.border,
                },
              ]}
            >
              <Text
                style={{
                  color: active ? colors.accent : colors.textPrimary,
                  fontFamily: TYPOGRAPHY.fontFamily.medium,
                  fontSize: TYPOGRAPHY.size.sm,
                }}
              >
                {topic}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {errors.preferred_topics && (
        <Text style={[styles.errText, { color: colors.error, marginBottom: 10 }]}>
          {errors.preferred_topics.message}
        </Text>
      )}

      <Controller
        control={control}
        name="timezone"
        render={({ field: { onChange, value } }) => (
          <Input
            label="Time Zone"
            placeholder="UTC"
            value={value}
            onChangeText={onChange}
            error={errors.timezone?.message}
          />
        )}
      />

      <Button
        title="Save & Start Practising"
        onPress={handleSubmit(onSubmit)}
        loading={isSubmitting}
        style={styles.submitBtn}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { marginTop: SPACING.lg, marginBottom: SPACING.lg },
  title: { fontSize: TYPOGRAPHY.size.xxl, fontFamily: TYPOGRAPHY.fontFamily.bold },
  subtitle: { fontSize: TYPOGRAPHY.size.md, marginTop: 4 },
  sectionLabel: {
    fontSize: TYPOGRAPHY.size.sm,
    fontFamily: TYPOGRAPHY.fontFamily.semibold,
    marginBottom: SPACING.sm,
    marginTop: SPACING.sm,
  },
  avatarRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: SPACING.md },
  avatarOption: { padding: 3, borderRadius: 999, borderWidth: 2 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: SPACING.md },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  errBox: { padding: 12, borderRadius: 10, marginBottom: SPACING.md },
  errText: { fontSize: TYPOGRAPHY.size.xs, fontFamily: TYPOGRAPHY.fontFamily.medium },
  submitBtn: { marginTop: SPACING.md, marginBottom: SPACING.xxxl },
});
