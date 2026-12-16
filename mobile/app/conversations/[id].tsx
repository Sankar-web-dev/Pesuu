import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, Calendar, Clock, Edit3, Flag, ShieldBan } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { Skeleton } from '@/components/ui/Skeleton';
import { SPACING, TYPOGRAPHY } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { api, ApiError } from '@/services/api';
import { scheduleLocalConversationReminders } from '@/services/notifications';
import { useAuthStore } from '@/stores/authStore';
import { formatCountdown, formatLocalDateTime } from '@/utils/date';

export default function ConversationDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const convQuery = useQuery({
    queryKey: ['conversation', id],
    queryFn: () => api.getConversation(id!),
    enabled: Boolean(id),
  });

  const acceptMut = useMutation({
    mutationFn: () => api.acceptConversation(id!),
    onSuccess: async (res) => {
      await scheduleLocalConversationReminders(res.conversation).catch(() => {});
      queryClient.invalidateQueries({ queryKey: ['conversation', id] });
      queryClient.invalidateQueries({ queryKey: ['explore-conversations'] });
      queryClient.invalidateQueries({ queryKey: ['upcoming-conversations'] });
      Alert.alert('Accepted', 'This conversation is now confirmed in your schedule.');
    },
    onError: (e) => Alert.alert('Error', e instanceof ApiError ? e.message : 'Failed to accept.'),
  });

  const cancelMut = useMutation({
    mutationFn: () => api.cancelConversation(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['conversation', id] });
      queryClient.invalidateQueries({ queryKey: ['upcoming-conversations'] });
      Alert.alert('Cancelled', 'The conversation has been cancelled.');
    },
    onError: (e) => Alert.alert('Error', e instanceof ApiError ? e.message : 'Failed to cancel.'),
  });

  const joinMut = useMutation({
    mutationFn: () => api.joinConversation(id!),
    onSuccess: (res) => {
      router.push(`/call/waiting/${res.session_id}`);
    },
    onError: (e) => Alert.alert('Cannot Join Yet', e instanceof ApiError ? e.message : 'Try again shortly.'),
  });

  const conv = convQuery.data;
  const isCreator = conv?.creator_id === user?.id;
  const isParticipant = isCreator || conv?.accepted_by_id === user?.id;
  const partner = conv ? (isCreator ? conv.accepted_by : conv.creator) : null;

  const canJoin =
    conv &&
    isParticipant &&
    ['CONFIRMED', 'WAITING', 'IN_PROGRESS'].includes(conv.status) &&
    new Date(conv.scheduled_at).getTime() - nowMs <= 10 * 60 * 1000;

  const confirmCancel = () => {
    Alert.alert('Cancel Conversation', 'Are you sure you want to cancel this session?', [
      { text: 'Keep', style: 'cancel' },
      { text: 'Cancel Session', style: 'destructive', onPress: () => cancelMut.mutate() },
    ]);
  };

  const handleBlockPartner = () => {
    if (!partner) return;
    Alert.alert(
      `Block ${partner.full_name}?`,
      'Blocked users cannot see or accept your conversation requests.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Block User',
          style: 'destructive',
          onPress: async () => {
            await api.blockUser(partner.id);
            Alert.alert('User Blocked');
            router.back();
          },
        },
      ]
    );
  };

  return (
    <Screen scroll>
      <View style={styles.topNav}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={[styles.navTitle, { color: colors.textPrimary }]}>Conversation Details</Text>
        <View style={{ width: 32 }} />
      </View>

      {convQuery.isLoading || !conv ? (
        <Skeleton height={220} />
      ) : (
        <>
          <Card style={styles.card}>
            <View style={styles.rowBetween}>
              <Badge label={conv.status.replace('_', ' ')} tone="primary" />
              <View style={styles.countdownRow}>
                <Clock size={14} color={colors.primary} />
                <Text style={[styles.countdown, { color: colors.primary }]}>
                  {formatCountdown(conv.scheduled_at, nowMs)}
                </Text>
              </View>
            </View>
            <Text style={[styles.title, { color: colors.textPrimary }]}>{conv.title}</Text>
            <Text style={[styles.desc, { color: colors.textSecondary }]}>
              {conv.description || 'No extra notes added. Focus on natural, friendly conversation.'}
            </Text>

            <View style={styles.metaGrid}>
              <View style={styles.metaItem}>
                <Calendar size={16} color={colors.textSecondary} />
                <Text style={[styles.metaText, { color: colors.textPrimary }]}>
                  {formatLocalDateTime(conv.scheduled_at)}
                </Text>
              </View>
              <Text style={[styles.metaText, { color: colors.textSecondary }]}>
                Topic: {conv.topic} • Level: {conv.preferred_level} • Max {Math.round(conv.duration_seconds / 60)} min
              </Text>
            </View>
          </Card>

          <Card style={styles.card}>
            <Text style={[styles.sectionHeader, { color: colors.textPrimary }]}>Participants</Text>
            <View style={styles.partRow}>
              <Avatar name={conv.creator.full_name} avatarId={conv.creator.avatar_url} size={42} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.partName, { color: colors.textPrimary }]}>
                  {conv.creator.full_name} {conv.creator_id === user?.id ? '(You)' : ''}
                </Text>
                <Text style={[styles.partSub, { color: colors.textSecondary }]}>
                  Host • {conv.creator.proficiency_level || 'Learner'}
                </Text>
              </View>
            </View>
            <View style={[styles.partRow, { marginTop: 12 }]}>
              {conv.accepted_by ? (
                <>
                  <Avatar name={conv.accepted_by.full_name} avatarId={conv.accepted_by.avatar_url} size={42} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.partName, { color: colors.textPrimary }]}>
                      {conv.accepted_by.full_name} {conv.accepted_by_id === user?.id ? '(You)' : ''}
                    </Text>
                    <Text style={[styles.partSub, { color: colors.textSecondary }]}>
                      Partner • {conv.accepted_by.proficiency_level || 'Learner'}
                    </Text>
                  </View>
                </>
              ) : (
                <Text style={[styles.partSub, { color: colors.textMuted }]}>
                  Open slot — waiting for a speaking partner to accept.
                </Text>
              )}
            </View>
          </Card>

          {/* Primary Actions */}
          <View style={styles.actions}>
            {conv.status === 'OPEN' && !isCreator && (
              <Button
                title="Accept Conversation Request"
                onPress={() => acceptMut.mutate()}
                loading={acceptMut.isPending}
              />
            )}

            {canJoin && (
              <Button
                title="Join Call Waiting Room"
                onPress={() => joinMut.mutate()}
                loading={joinMut.isPending}
              />
            )}

            {isCreator && conv.status === 'OPEN' && (
              <Button
                title="Edit Request"
                variant="outline"
                icon={<Edit3 size={16} color={colors.primary} />}
                onPress={() => router.push(`/conversations/edit/${conv.id}`)}
              />
            )}

            {isParticipant && ['OPEN', 'CONFIRMED', 'WAITING'].includes(conv.status) && (
              <Button
                title="Cancel Conversation"
                variant="danger"
                onPress={confirmCancel}
                loading={cancelMut.isPending}
              />
            )}

            {conv.session_id && ['COMPLETED', 'ENDED_EARLY'].includes(conv.status) && (
              <Button
                title="View AI Feedback Report"
                onPress={() => router.push(`/call/processing/${conv.session_id}`)}
              />
            )}
          </View>

          {partner && (
            <View style={styles.safetyRow}>
              <Button
                title="Block User"
                variant="ghost"
                icon={<ShieldBan size={16} color={colors.error} />}
                textStyle={{ color: colors.error, fontSize: 13 }}
                onPress={handleBlockPartner}
              />
              <Button
                title="Report User"
                variant="ghost"
                icon={<Flag size={16} color={colors.warning} />}
                textStyle={{ color: colors.warning, fontSize: 13 }}
                onPress={() =>
                  router.push({
                    pathname: '/safety/report',
                    params: { userId: partner.id, sessionId: conv.session_id || '' },
                  })
                }
              />
            </View>
          )}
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
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  countdownRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  countdown: { fontSize: TYPOGRAPHY.size.sm, fontFamily: TYPOGRAPHY.fontFamily.semibold },
  title: { fontSize: TYPOGRAPHY.size.xl, fontFamily: TYPOGRAPHY.fontFamily.bold, marginBottom: 6 },
  desc: { fontSize: TYPOGRAPHY.size.sm, lineHeight: 21, marginBottom: 12 },
  metaGrid: { gap: 6 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText: { fontSize: TYPOGRAPHY.size.sm, fontFamily: TYPOGRAPHY.fontFamily.medium },
  sectionHeader: { fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.bold, marginBottom: 12 },
  partRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  partName: { fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.semibold },
  partSub: { fontSize: TYPOGRAPHY.size.xs },
  actions: { gap: 10, marginBottom: SPACING.lg },
  safetyRow: { flexDirection: 'row', justifyContent: 'space-around', marginTop: 4 },
});
