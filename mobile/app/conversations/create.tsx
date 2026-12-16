import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ArrowLeft, Calendar, Clock } from 'lucide-react-native';
import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { RADIUS, SPACING, TYPOGRAPHY } from '@/constants/theme';
import { CONVERSATION_TOPICS, PROFICIENCY_LEVELS } from '@/constants/topics';
import { useTheme } from '@/hooks/useTheme';
import { api, ApiError } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';

export default function CreateConversationScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [topic, setTopic] = useState<string>(CONVERSATION_TOPICS[0]);
  const [level, setLevel] = useState<string>(user?.proficiency_level || 'Beginner');
  const [minutesFromNow, setMinutesFromNow] = useState<number>(30);
  const [customDateTime, setCustomDateTime] = useState<string>(() => {
    const d = new Date(Date.now() + 30 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });
  const [submitting, setSubmitting] = useState(false);

  const selectQuickOffset = (mins: number) => {
    setMinutesFromNow(mins);
    const d = new Date(Date.now() + mins * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    setCustomDateTime(
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
    );
  };

  const handleSubmit = async () => {
    if (title.trim().length < 3) {
      Alert.alert('Invalid Title', 'Please enter a title of at least 3 characters.');
      return;
    }
    const isoCandidate = customDateTime.trim().replace(' ', 'T');
    const parsed = new Date(isoCandidate);
    if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now() + 30_000) {
      Alert.alert('Invalid Schedule Time', 'Use YYYY-MM-DD HH:MM in the future (local time).');
      return;
    }

    setSubmitting(true);
    try {
      const created = await api.createConversation({
        title: title.trim(),
        description: description.trim() || undefined,
        topic,
        preferred_level: level,
        scheduled_at: parsed.toISOString(),
        duration_seconds: 600,
      });
      queryClient.invalidateQueries({ queryKey: ['upcoming-conversations'] });
      queryClient.invalidateQueries({ queryKey: ['explore-conversations'] });
      router.replace(`/conversations/${created.id}`);
    } catch (err) {
      Alert.alert('Could Not Schedule', err instanceof ApiError ? err.message : 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen scroll>
      <View style={styles.topNav}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={[styles.navTitle, { color: colors.textPrimary }]}>Schedule a Call</Text>
        <View style={{ width: 28 }} />
      </View>

      <Input
        label="Conversation Title"
        placeholder="e.g. Let's practise interview communication"
        value={title}
        onChangeText={setTitle}
      />

      <Input
        label="Short Description (Optional)"
        placeholder="What would you like to talk about?"
        value={description}
        onChangeText={setDescription}
        multiline
        numberOfLines={3}
        style={{ minHeight: 72, textAlignVertical: 'top' }}
      />

      <Text style={[styles.label, { color: colors.textPrimary }]}>Quick Start Time (Local)</Text>
      <View style={styles.chipRow}>
        {[
          { mins: 10, label: 'In 10 min' },
          { mins: 30, label: 'In 30 min' },
          { mins: 60, label: 'In 1 hr' },
          { mins: 180, label: 'In 3 hrs' },
          { mins: 1440, label: 'Tomorrow' },
        ].map((opt) => {
          const active = minutesFromNow === opt.mins;
          return (
            <Pressable
              key={opt.mins}
              onPress={() => selectQuickOffset(opt.mins)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? colors.primarySoft : colors.card,
                  borderColor: active ? colors.primary : colors.border,
                },
              ]}
            >
              <Text style={{ color: active ? colors.primary : colors.textPrimary, fontSize: 12, fontFamily: TYPOGRAPHY.fontFamily.medium }}>
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Input
        label="Exact Date & Time (YYYY-MM-DD HH:MM, Local Time)"
        placeholder="2026-12-20 17:00"
        value={customDateTime}
        onChangeText={(txt) => {
          setMinutesFromNow(-1);
          setCustomDateTime(txt);
        }}
      />

      <View style={[styles.durationNote, { backgroundColor: colors.elevated }]}>
        <Clock size={16} color={colors.primary} />
        <Text style={[styles.durationText, { color: colors.textSecondary }]}>
          Duration is fixed at a maximum of 10 minutes per session.
        </Text>
      </View>

      <Text style={[styles.label, { color: colors.textPrimary }]}>Preferred Proficiency Level</Text>
      <View style={styles.chipRow}>
        {PROFICIENCY_LEVELS.map((lvl) => {
          const active = level === lvl;
          return (
            <Pressable
              key={lvl}
              onPress={() => setLevel(lvl)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? colors.primary : colors.card,
                  borderColor: active ? colors.primary : colors.border,
                },
              ]}
            >
              <Text style={{ color: active ? '#FFF' : colors.textPrimary, fontSize: 13, fontFamily: TYPOGRAPHY.fontFamily.medium }}>
                {lvl}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={[styles.label, { color: colors.textPrimary }]}>Conversation Topic</Text>
      <View style={styles.chipRow}>
        {CONVERSATION_TOPICS.map((t) => {
          const active = topic === t;
          return (
            <Pressable
              key={t}
              onPress={() => setTopic(t)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? colors.accentSoft : colors.card,
                  borderColor: active ? colors.accent : colors.border,
                },
              ]}
            >
              <Text style={{ color: active ? colors.accent : colors.textPrimary, fontSize: 12, fontFamily: TYPOGRAPHY.fontFamily.medium }}>
                {t}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Button
        title="Publish Conversation Request"
        icon={<Calendar size={18} color="#FFF" />}
        onPress={handleSubmit}
        loading={submitting}
        style={{ marginTop: SPACING.md, marginBottom: SPACING.xxxl }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  topNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: SPACING.md },
  backBtn: { padding: 4 },
  navTitle: { fontSize: TYPOGRAPHY.size.lg, fontFamily: TYPOGRAPHY.fontFamily.bold },
  label: { fontSize: TYPOGRAPHY.size.sm, fontFamily: TYPOGRAPHY.fontFamily.semibold, marginBottom: 8, marginTop: 4 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: SPACING.md },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: RADIUS.full, borderWidth: 1 },
  durationNote: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: RADIUS.md, marginBottom: SPACING.md },
  durationText: { fontSize: TYPOGRAPHY.size.xs, fontFamily: TYPOGRAPHY.fontFamily.medium, flex: 1 },
});
