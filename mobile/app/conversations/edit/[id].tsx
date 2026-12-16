import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { Skeleton } from '@/components/ui/Skeleton';
import { RADIUS, SPACING, TYPOGRAPHY } from '@/constants/theme';
import { CONVERSATION_TOPICS, PROFICIENCY_LEVELS } from '@/constants/topics';
import { useTheme } from '@/hooks/useTheme';
import { api, ApiError } from '@/services/api';

export default function EditConversationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const queryClient = useQueryClient();

  const convQuery = useQuery({
    queryKey: ['conversation', id],
    queryFn: () => api.getConversation(id!),
    enabled: Boolean(id),
  });

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [topic, setTopic] = useState('');
  const [level, setLevel] = useState('Beginner');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (convQuery.data) {
      setTitle(convQuery.data.title);
      setDescription(convQuery.data.description || '');
      setTopic(convQuery.data.topic);
      setLevel(convQuery.data.preferred_level);
    }
  }, [convQuery.data]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.updateConversation(id!, {
        title: title.trim(),
        description: description.trim(),
        topic,
        preferred_level: level,
      });
      queryClient.invalidateQueries({ queryKey: ['conversation', id] });
      queryClient.invalidateQueries({ queryKey: ['upcoming-conversations'] });
      router.back();
    } catch (err) {
      Alert.alert('Error', err instanceof ApiError ? err.message : 'Failed to update.');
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
        <Text style={[styles.navTitle, { color: colors.textPrimary }]}>Edit Conversation</Text>
        <View style={{ width: 28 }} />
      </View>

      {convQuery.isLoading ? (
        <Skeleton height={220} />
      ) : (
        <>
          <Input label="Title" value={title} onChangeText={setTitle} />
          <Input
            label="Description"
            value={description}
            onChangeText={setDescription}
            multiline
            numberOfLines={3}
          />
          <Text style={[styles.label, { color: colors.textPrimary }]}>Level</Text>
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
                  <Text style={{ color: active ? '#FFF' : colors.textPrimary, fontSize: 13 }}>{lvl}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={[styles.label, { color: colors.textPrimary }]}>Topic</Text>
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
                  <Text style={{ color: active ? colors.accent : colors.textPrimary, fontSize: 12 }}>{t}</Text>
                </Pressable>
              );
            })}
          </View>
          <Button title="Save Changes" onPress={handleSave} loading={saving} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: SPACING.md },
  backBtn: { padding: 4 },
  navTitle: { fontSize: TYPOGRAPHY.size.lg, fontFamily: TYPOGRAPHY.fontFamily.bold },
  label: { fontSize: TYPOGRAPHY.size.sm, fontFamily: TYPOGRAPHY.fontFamily.semibold, marginBottom: 8 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: SPACING.md },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: RADIUS.full, borderWidth: 1 },
});
