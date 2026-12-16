import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { RADIUS, SPACING, TYPOGRAPHY } from '@/constants/theme';
import { REPORT_REASONS } from '@/constants/topics';
import { useTheme } from '@/hooks/useTheme';
import { api, ApiError } from '@/services/api';

export default function ReportUserScreen() {
  const { userId, sessionId } = useLocalSearchParams<{ userId: string; sessionId?: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const [reason, setReason] = useState<string>(REPORT_REASONS[0]);
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (!userId) return;
    setSubmitting(true);
    try {
      await api.reportUser({
        reported_user_id: userId,
        session_id: sessionId || undefined,
        reason,
        description: description.trim() || undefined,
      });
      Alert.alert(
        'Report Submitted',
        'Thank you for helping keep SpeakMate safe. Authorised moderators will review your report.',
        [{ text: 'OK', onPress: () => router.back() }]
      );
    } catch (err) {
      Alert.alert('Error', err instanceof ApiError ? err.message : 'Failed to submit report.');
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
        <Text style={[styles.navTitle, { color: colors.textPrimary }]}>Report User</Text>
        <View style={{ width: 28 }} />
      </View>

      <Text style={[styles.sub, { color: colors.textSecondary }]}>
        Select the reason for your report. You can also block this user from their conversation page.
      </Text>

      <View style={styles.list}>
        {REPORT_REASONS.map((r) => {
          const active = reason === r;
          return (
            <Pressable
              key={r}
              onPress={() => setReason(r)}
              style={[
                styles.reasonCard,
                {
                  backgroundColor: active ? colors.errorSoft : colors.card,
                  borderColor: active ? colors.error : colors.border,
                },
              ]}
            >
              <Text
                style={{
                  color: active ? colors.error : colors.textPrimary,
                  fontFamily: TYPOGRAPHY.fontFamily.semibold,
                }}
              >
                {r}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Input
        label="Additional Details (Optional)"
        placeholder="Describe what happened..."
        value={description}
        onChangeText={setDescription}
        multiline
        numberOfLines={4}
        style={{ minHeight: 96, textAlignVertical: 'top' }}
      />

      <Button title="Submit Report" variant="danger" onPress={handleSubmit} loading={submitting} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  topNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: SPACING.md },
  backBtn: { padding: 4 },
  navTitle: { fontSize: TYPOGRAPHY.size.lg, fontFamily: TYPOGRAPHY.fontFamily.bold },
  sub: { fontSize: TYPOGRAPHY.size.sm, lineHeight: 20, marginBottom: SPACING.lg },
  list: { gap: 10, marginBottom: SPACING.lg },
  reasonCard: { padding: 14, borderRadius: RADIUS.md, borderWidth: 1 },
});
