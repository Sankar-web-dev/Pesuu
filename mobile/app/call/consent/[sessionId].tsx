import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, Lock, Mic, ShieldCheck, Trash2 } from 'lucide-react-native';
import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { SPACING, TYPOGRAPHY } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { api, ApiError } from '@/services/api';

export default function RecordingConsentScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const [loading, setLoading] = useState(false);

  const handleAccept = async () => {
    setLoading(true);
    try {
      const res = await api.submitConsent(sessionId!, true);
      if (res.both_consented) {
        const session = await api.getSession(sessionId!);
        if (session.participant_a_joined && session.participant_b_joined) {
          router.replace(`/call/active/${sessionId}`);
          return;
        }
      }
      router.replace(`/call/waiting/${sessionId}`);
    } catch (err) {
      Alert.alert('Error', err instanceof ApiError ? err.message : 'Failed to submit consent.');
    } finally {
      setLoading(false);
    }
  };

  const handleDecline = () => {
    Alert.alert(
      'Decline Recording?',
      'SpeakMate requires recording consent from both participants to provide speech analysis. Declining will end this session.',
      [
        { text: 'Go Back', style: 'cancel' },
        {
          text: 'Decline & End Session',
          style: 'destructive',
          onPress: async () => {
            setLoading(true);
            try {
              await api.withdrawConsent(sessionId!);
            } finally {
              setLoading(false);
              router.replace('/(tabs)/schedule');
            }
          },
        },
      ]
    );
  };

  const disclosures = [
    {
      icon: Mic,
      title: 'Why this call is recorded',
      body: 'To transcribe your spoken English and calculate speaking speed, pauses, vocabulary, and grammar feedback.',
    },
    {
      icon: ShieldCheck,
      title: 'Isolated audio & AI processing',
      body: 'Your microphone audio is recorded separately from your partner. Only your redacted text transcript and metrics may be sent to OpenRouter for personalised coaching.',
    },
    {
      icon: Lock,
      title: 'Strictly private feedback',
      body: 'Your partner can never download your raw audio recording or view your transcript or feedback report.',
    },
    {
      icon: Trash2,
      title: 'Automatic deletion',
      body: 'Temporary audio recordings are deleted automatically after analysis completes (and within 24 hours maximum).',
    },
  ];

  return (
    <Screen scroll>
      <View style={styles.topNav}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={[styles.navTitle, { color: colors.textPrimary }]}>Recording Consent</Text>
        <View style={{ width: 28 }} />
      </View>

      <Text style={[styles.heading, { color: colors.textPrimary }]}>
        Before your voice call begins
      </Text>
      <Text style={[styles.subheading, { color: colors.textSecondary }]}>
        Both participants must explicitly agree before audio streaming and analysis start.
      </Text>

      {disclosures.map((item) => {
        const Icon = item.icon;
        return (
          <Card key={item.title} style={styles.card}>
            <View style={styles.row}>
              <View style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}>
                <Icon size={18} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>{item.title}</Text>
                <Text style={[styles.cardBody, { color: colors.textSecondary }]}>{item.body}</Text>
              </View>
            </View>
          </Card>
        );
      })}

      <View style={styles.actions}>
        <Button
          title="I Agree & Continue to Call"
          onPress={handleAccept}
          loading={loading}
        />
        <Button
          title="Decline & Cancel Session"
          variant="outline"
          onPress={handleDecline}
          disabled={loading}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: SPACING.md },
  backBtn: { padding: 4 },
  navTitle: { fontSize: TYPOGRAPHY.size.lg, fontFamily: TYPOGRAPHY.fontFamily.bold },
  heading: { fontSize: TYPOGRAPHY.size.xxl, fontFamily: TYPOGRAPHY.fontFamily.bold, marginBottom: 6 },
  subheading: { fontSize: TYPOGRAPHY.size.sm, lineHeight: 20, marginBottom: SPACING.lg },
  card: { marginBottom: SPACING.md },
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  iconBox: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.semibold, marginBottom: 4 },
  cardBody: { fontSize: TYPOGRAPHY.size.sm, lineHeight: 20 },
  actions: { gap: 10, marginTop: SPACING.md, marginBottom: SPACING.xxxl },
});
