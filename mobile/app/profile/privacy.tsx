import { useRouter } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { SPACING, TYPOGRAPHY } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';

const SECTIONS = [
  {
    title: 'Community Guidelines',
    body: 'Treat every speaking partner with patience and respect. SpeakMate is a supportive English learning environment—harassment, hate speech, spam, or inappropriate conduct will result in account action.',
  },
  {
    title: 'Recording & Consent Policy',
    body: 'Calls are never recorded without explicit consent from both participants. Each user’s microphone stream is recorded separately so your partner never receives access to your audio, transcript, or AI feedback report.',
  },
  {
    title: 'AI Feedback & Privacy',
    body: 'Your isolated recording is transcribed on the SpeakMate server using Faster Whisper. Obvious emails, phone numbers, and URLs are redacted from your transcript before sending text and metrics to OpenRouter for coaching.',
  },
  {
    title: 'Data Retention & Deletion',
    body: 'Temporary audio files are automatically deleted after analysis completes and never kept longer than 24 hours. You can export your personal data or permanently delete your account anytime from Profile.',
  },
];

export default function PrivacyAndGuidelinesScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  return (
    <Screen scroll>
      <View style={styles.topNav}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={[styles.navTitle, { color: colors.textPrimary }]}>Privacy & Guidelines</Text>
        <View style={{ width: 28 }} />
      </View>

      {SECTIONS.map((sec) => (
        <Card key={sec.title} style={{ marginBottom: SPACING.md }}>
          <Text style={[styles.title, { color: colors.textPrimary }]}>{sec.title}</Text>
          <Text style={[styles.body, { color: colors.textSecondary }]}>{sec.body}</Text>
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: SPACING.md },
  backBtn: { padding: 4 },
  navTitle: { fontSize: TYPOGRAPHY.size.lg, fontFamily: TYPOGRAPHY.fontFamily.bold },
  title: { fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.bold, marginBottom: 6 },
  body: { fontSize: TYPOGRAPHY.size.sm, lineHeight: 21 },
});
