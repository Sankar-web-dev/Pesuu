import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  FileText,
  Sparkles,
  Target,
} from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CircularProgress } from '@/components/ui/CircularProgress';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Screen } from '@/components/ui/Screen';
import { Skeleton } from '@/components/ui/Skeleton';
import { RADIUS, SPACING, TYPOGRAPHY } from '@/constants/theme';
import { cacheFeedbackReports, getCachedFeedbackReportById } from '@/database/sqlite';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useTheme } from '@/hooks/useTheme';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { formatTimerMMSS } from '@/utils/date';

export default function DetailedFeedbackScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const { isOnline } = useNetworkStatus();
  const user = useAuthStore((s) => s.user);

  const reportQuery = useQuery({
    queryKey: ['feedback-report', id, user?.id],
    queryFn: async () => {
      if (!isOnline && user) {
        const cached = await getCachedFeedbackReportById(id!, user.id);
        if (cached) return cached;
      }
      try {
        const fresh = await api.getFeedbackById(id!);
        await cacheFeedbackReports([fresh]);
        return fresh;
      } catch (err) {
        if (user) {
          const cached = await getCachedFeedbackReportById(id!, user.id);
          if (cached) return cached;
        }
        throw err;
      }
    },
    enabled: Boolean(id && user),
  });

  const rep = reportQuery.data;

  return (
    <Screen scroll>
      <View style={styles.topNav}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={[styles.navTitle, { color: colors.textPrimary }]}>Communication Report</Text>
        <View style={{ width: 28 }} />
      </View>

      {reportQuery.isLoading || !rep ? (
        <Skeleton height={280} />
      ) : (
        <>
          {/* Header & Score Ring */}
          <Card style={styles.scoreCard}>
            <Badge label={rep.topic} tone="accent" />
            <Text style={[styles.convTitle, { color: colors.textPrimary }]}>
              {rep.conversation_title}
            </Text>

            {rep.overall_score != null ? (
              <View style={styles.ringWrap}>
                <CircularProgress
                  size={140}
                  strokeWidth={11}
                  progress={rep.overall_score / 100}
                  label={`${rep.overall_score}`}
                  sublabel={rep.feedback?.performance_level || 'Estimated / 100'}
                />
              </View>
            ) : (
              <View style={[styles.noticeBox, { backgroundColor: colors.warningSoft }]}>
                <AlertCircle size={18} color={colors.warning} />
                <Text style={[styles.noticeText, { color: colors.textPrimary }]}>
                  {rep.metrics.insufficient_audio_reason ||
                    rep.ai_unavailable_reason ||
                    'AI score unavailable—locally calculated speech metrics are shown below.'}
                </Text>
              </View>
            )}

            {rep.feedback?.summary && (
              <Text style={[styles.summary, { color: colors.textSecondary }]}>
                {rep.feedback.summary}
              </Text>
            )}
            <Text style={[styles.disclaimer, { color: colors.textMuted }]}>
              Scores are estimated learning indicators, not official language proficiency certifications.
            </Text>
          </Card>

          {/* Speech & Audio Metrics */}
          <Card style={styles.card}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
              Speaking Metrics
            </Text>
            <View style={styles.metricsGrid}>
              <MetricBox label="Session Time" value={formatTimerMMSS(rep.metrics.session_duration_seconds)} />
              <MetricBox label="Speaking Time" value={formatTimerMMSS(rep.metrics.speaking_duration_seconds)} />
              <MetricBox label="Total Words" value={String(rep.metrics.total_words)} />
              <MetricBox label="Speaking Speed" value={`${rep.metrics.words_per_minute} wpm`} />
              <MetricBox label="Unique Words" value={String(rep.metrics.unique_words)} />
              <MetricBox label="Filler Words (Est.)" value={String(rep.metrics.filler_word_count)} />
              <MetricBox label="English Usage (Est.)" value={`${rep.metrics.english_usage_estimate_pct}%`} />
              <MetricBox label="Long Pauses" value={String(rep.metrics.long_pauses_count)} />
            </View>
          </Card>

          {/* Skill Breakdown */}
          {Object.keys(rep.scores).length > 0 && (
            <Card style={styles.card}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                Skill Breakdown
              </Text>
              <ProgressBar label="Grammar" value={rep.scores.grammar ?? 0} color={colors.primary} />
              <ProgressBar label="Vocabulary" value={rep.scores.vocabulary ?? 0} color={colors.accent} />
              <ProgressBar label="Fluency" value={rep.scores.fluency ?? 0} color={colors.secondary} />
              <ProgressBar
                label="Sentence Formation"
                value={rep.scores.sentence_formation ?? 0}
                color={colors.success}
              />
              <ProgressBar
                label="English Usage (Est.)"
                value={rep.scores.english_usage ?? rep.metrics.english_usage_estimate_pct}
                color={colors.primaryDark}
              />
            </Card>
          )}

          {/* Strengths */}
          {rep.feedback?.strengths && rep.feedback.strengths.length > 0 && (
            <Card style={styles.card}>
              <View style={styles.iconHeader}>
                <CheckCircle2 size={18} color={colors.success} />
                <Text style={[styles.sectionTitle, { color: colors.textPrimary, marginBottom: 0 }]}>
                  Your Strengths
                </Text>
              </View>
              {rep.feedback.strengths.map((s, idx) => (
                <Text key={idx} style={[styles.bullet, { color: colors.textSecondary }]}>
                  • {s}
                </Text>
              ))}
            </Card>
          )}

          {/* Grammar Corrections */}
          {rep.feedback?.grammar_corrections && rep.feedback.grammar_corrections.length > 0 && (
            <View style={{ marginBottom: SPACING.md }}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                Grammar Corrections
              </Text>
              {rep.feedback.grammar_corrections.map((gc, idx) => (
                <Card key={idx} style={{ marginBottom: 10 }}>
                  <Text style={[styles.labelSmall, { color: colors.error }]}>What you said:</Text>
                  <Text style={[styles.quote, { color: colors.textPrimary }]}>{gc.original}</Text>
                  <Text style={[styles.labelSmall, { color: colors.success, marginTop: 8 }]}>
                    Better sentence:
                  </Text>
                  <Text style={[styles.quote, { color: colors.textPrimary }]}>{gc.corrected}</Text>
                  <Text style={[styles.explanation, { color: colors.textSecondary }]}>
                    {gc.explanation}
                  </Text>
                </Card>
              ))}
            </View>
          )}

          {/* Vocabulary Suggestions */}
          {rep.feedback?.vocabulary_suggestions && rep.feedback.vocabulary_suggestions.length > 0 && (
            <Card style={styles.card}>
              <View style={styles.iconHeader}>
                <BookOpen size={18} color={colors.accent} />
                <Text style={[styles.sectionTitle, { color: colors.textPrimary, marginBottom: 0 }]}>
                  Vocabulary Suggestions
                </Text>
              </View>
              {rep.feedback.vocabulary_suggestions.map((vs, idx) => (
                <View key={idx} style={[styles.vocabItem, { borderBottomColor: colors.border }]}>
                  <Text style={[styles.vocabPair, { color: colors.textPrimary }]}>
                    &quot;{vs.original_word}&quot; →{' '}
                    <Text style={{ color: colors.accent }}>{vs.suggested_word}</Text>
                  </Text>
                  <Text style={[styles.explanation, { color: colors.textSecondary }]}>
                    {vs.example}
                  </Text>
                </View>
              ))}
            </Card>
          )}

          {/* Areas to Improve & Exercises */}
          {rep.feedback?.areas_to_improve && rep.feedback.areas_to_improve.length > 0 && (
            <Card style={styles.card}>
              <View style={styles.iconHeader}>
                <Target size={18} color={colors.warning} />
                <Text style={[styles.sectionTitle, { color: colors.textPrimary, marginBottom: 0 }]}>
                  Areas to Improve
                </Text>
              </View>
              {rep.feedback.areas_to_improve.map((a, idx) => (
                <Text key={idx} style={[styles.bullet, { color: colors.textSecondary }]}>
                  • {a}
                </Text>
              ))}
            </Card>
          )}

          {rep.feedback?.practice_exercises && rep.feedback.practice_exercises.length > 0 && (
            <Card style={styles.card}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                Personalised Practice Exercises
              </Text>
              {rep.feedback.practice_exercises.map((ex, idx) => (
                <View key={idx} style={[styles.exCard, { backgroundColor: colors.elevated }]}>
                  <Text style={[styles.exTitle, { color: colors.textPrimary }]}>{ex.title}</Text>
                  <Text style={[styles.exDesc, { color: colors.textSecondary }]}>
                    {ex.description}
                  </Text>
                </View>
              ))}
            </Card>
          )}

          {rep.feedback?.encouragement && (
            <Card style={[styles.card, { backgroundColor: colors.primarySoft, borderColor: 'transparent' }]}>
              <View style={styles.iconHeader}>
                <Sparkles size={18} color={colors.primary} />
                <Text style={[styles.sectionTitle, { color: colors.primary, marginBottom: 0 }]}>
                  Coach&apos;s Note
                </Text>
              </View>
              <Text style={[styles.bullet, { color: colors.textPrimary, marginTop: 8 }]}>
                {rep.feedback.encouragement}
              </Text>
              {rep.feedback.next_session_focus && (
                <Text style={[styles.nextFocus, { color: colors.primaryDark }]}>
                  Next session focus: {rep.feedback.next_session_focus}
                </Text>
              )}
            </Card>
          )}

          <Button
            title="View Full Conversation Transcript"
            variant="outline"
            icon={<FileText size={18} color={colors.primary} />}
            onPress={() => router.push(`/feedback/transcript/${rep.id}`)}
            style={{ marginBottom: SPACING.xxxl }}
          />
        </>
      )}
    </Screen>
  );
}

function MetricBox({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.metricBox, { backgroundColor: colors.elevated }]}>
      <Text style={[styles.metricVal, { color: colors.textPrimary }]}>{value}</Text>
      <Text style={[styles.metricLbl, { color: colors.textSecondary }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  topNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: SPACING.md },
  backBtn: { padding: 4 },
  navTitle: { fontSize: TYPOGRAPHY.size.lg, fontFamily: TYPOGRAPHY.fontFamily.bold },
  scoreCard: { alignItems: 'center', marginBottom: SPACING.lg },
  convTitle: { fontSize: TYPOGRAPHY.size.lg, fontFamily: TYPOGRAPHY.fontFamily.bold, marginTop: 8, textAlign: 'center' },
  ringWrap: { marginVertical: SPACING.lg },
  noticeBox: { flexDirection: 'row', gap: 10, padding: 12, borderRadius: RADIUS.md, marginVertical: SPACING.md, alignItems: 'center' },
  noticeText: { flex: 1, fontSize: TYPOGRAPHY.size.xs, lineHeight: 18 },
  summary: { fontSize: TYPOGRAPHY.size.sm, lineHeight: 21, textAlign: 'center', marginBottom: 8 },
  disclaimer: { fontSize: 11, textAlign: 'center' },
  card: { marginBottom: SPACING.md },
  sectionTitle: { fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.bold, marginBottom: 12 },
  iconHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metricBox: { width: '48.5%', padding: 12, borderRadius: RADIUS.md },
  metricVal: { fontSize: TYPOGRAPHY.size.lg, fontFamily: TYPOGRAPHY.fontFamily.bold },
  metricLbl: { fontSize: TYPOGRAPHY.size.xs, marginTop: 2 },
  bullet: { fontSize: TYPOGRAPHY.size.sm, lineHeight: 21, marginBottom: 4 },
  labelSmall: { fontSize: 11, fontFamily: TYPOGRAPHY.fontFamily.bold, textTransform: 'uppercase' },
  quote: { fontSize: TYPOGRAPHY.size.sm, fontFamily: TYPOGRAPHY.fontFamily.medium, marginTop: 2 },
  explanation: { fontSize: TYPOGRAPHY.size.xs, lineHeight: 18, marginTop: 6 },
  vocabItem: { paddingVertical: 8, borderBottomWidth: 1 },
  vocabPair: { fontSize: TYPOGRAPHY.size.sm, fontFamily: TYPOGRAPHY.fontFamily.semibold },
  exCard: { padding: 12, borderRadius: RADIUS.md, marginBottom: 8 },
  exTitle: { fontSize: TYPOGRAPHY.size.sm, fontFamily: TYPOGRAPHY.fontFamily.bold },
  exDesc: { fontSize: TYPOGRAPHY.size.xs, lineHeight: 18, marginTop: 4 },
  nextFocus: { fontSize: TYPOGRAPHY.size.xs, fontFamily: TYPOGRAPHY.fontFamily.semibold, marginTop: 8 },
});
