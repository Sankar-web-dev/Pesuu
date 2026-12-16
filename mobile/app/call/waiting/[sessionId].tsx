import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, CheckCircle2, Clock, ShieldCheck } from 'lucide-react-native';
import React, { useEffect } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { Skeleton } from '@/components/ui/Skeleton';
import { SPACING, TYPOGRAPHY } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { api } from '@/services/api';
import { wsClient } from '@/services/wsClient';
import { useAuthStore } from '@/stores/authStore';

export default function WaitingRoomScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);

  const sessionQuery = useQuery({
    queryKey: ['session', sessionId],
    queryFn: () => api.getSession(sessionId!),
    enabled: Boolean(sessionId),
    refetchInterval: 4000,
  });

  useEffect(() => {
    if (!sessionId) return;
    wsClient.joinSessionRoom(sessionId);

    const unsubs = [
      wsClient.on('participant_joined', () => sessionQuery.refetch()),
      wsClient.on('consent_updated', () => sessionQuery.refetch()),
      wsClient.on('call_ready', (d) => {
        if (d.session_id === sessionId) {
          sessionQuery.refetch();
        }
      }),
      wsClient.on('conversation_cancelled', () => {
        Alert.alert('Cancelled', 'This conversation was cancelled.');
        router.replace('/(tabs)/schedule');
      }),
    ];

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [sessionId, router, sessionQuery]);

  const s = sessionQuery.data;
  const isA = s?.participant_a.id === user?.id;
  const meConsented = isA ? s?.participant_a_consented : s?.participant_b_consented;
  const partnerJoined = isA ? s?.participant_b_joined : s?.participant_a_joined;
  const partnerConsented = isA ? s?.participant_b_consented : s?.participant_a_consented;
  const bothReady =
    Boolean(s?.participant_a_joined && s?.participant_b_joined && s?.participant_a_consented && s?.participant_b_consented);

  return (
    <Screen scroll>
      <View style={styles.topNav}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={[styles.navTitle, { color: colors.textPrimary }]}>Waiting Room</Text>
        <View style={{ width: 28 }} />
      </View>

      {!s ? (
        <Skeleton height={240} />
      ) : (
        <>
          <Card style={styles.card}>
            <Badge label={s.topic} tone="accent" />
            <Text style={[styles.title, { color: colors.textPrimary }]}>{s.title}</Text>
            <Text style={[styles.sub, { color: colors.textSecondary }]}>
              Your microphone stays off until you grant recording consent and tap Start Voice Call.
            </Text>
          </Card>

          <Card style={styles.card}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
              Participant Readiness
            </Text>

            {[
              {
                person: s.participant_a,
                joined: s.participant_a_joined,
                consented: s.participant_a_consented,
                isYou: s.participant_a.id === user?.id,
              },
              {
                person: s.participant_b,
                joined: s.participant_b_joined,
                consented: s.participant_b_consented,
                isYou: s.participant_b.id === user?.id,
              },
            ].map((row) => (
              <View key={row.person.id} style={styles.personRow}>
                <Avatar name={row.person.full_name} avatarId={row.person.avatar_url} size={42} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.personName, { color: colors.textPrimary }]}>
                    {row.person.full_name} {row.isYou ? '(You)' : ''}
                  </Text>
                  <Text style={[styles.personSub, { color: colors.textSecondary }]}>
                    {row.joined ? 'In waiting room' : 'Not joined yet'} •{' '}
                    {row.consented ? 'Consent given' : 'Consent pending'}
                  </Text>
                </View>
                {row.joined && row.consented ? (
                  <CheckCircle2 size={20} color={colors.success} />
                ) : (
                  <Clock size={20} color={colors.warning} />
                )}
              </View>
            ))}
          </Card>

          <View style={styles.actions}>
            {!meConsented ? (
              <Button
                title="Review Recording Consent"
                icon={<ShieldCheck size={18} color="#FFF" />}
                onPress={() => router.push(`/call/consent/${sessionId}`)}
              />
            ) : (
              <Button
                title={
                  bothReady
                    ? 'Enter Voice Call Now'
                    : partnerJoined && !partnerConsented
                    ? 'Waiting for Partner Consent...'
                    : 'Waiting for Partner to Join...'
                }
                disabled={!bothReady}
                onPress={() => router.replace(`/call/active/${sessionId}`)}
              />
            )}

            {meConsented && (
              <Button
                title="Withdraw Consent & Leave"
                variant="outline"
                onPress={async () => {
                  await api.withdrawConsent(sessionId!);
                  router.replace('/(tabs)/schedule');
                }}
              />
            )}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: SPACING.md },
  backBtn: { padding: 4 },
  navTitle: { fontSize: TYPOGRAPHY.size.lg, fontFamily: TYPOGRAPHY.fontFamily.bold },
  card: { marginBottom: SPACING.lg },
  title: { fontSize: TYPOGRAPHY.size.xl, fontFamily: TYPOGRAPHY.fontFamily.bold, marginTop: 10 },
  sub: { fontSize: TYPOGRAPHY.size.sm, lineHeight: 20, marginTop: 6 },
  sectionTitle: { fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.bold, marginBottom: 12 },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  personName: { fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.semibold },
  personSub: { fontSize: TYPOGRAPHY.size.xs, marginTop: 2 },
  actions: { gap: 12 },
});
