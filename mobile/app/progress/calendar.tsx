import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { RADIUS, SPACING, TYPOGRAPHY } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { api } from '@/services/api';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function PracticeCalendarScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);

  const calQuery = useQuery({
    queryKey: ['practice-calendar', year, month],
    queryFn: () => api.getPracticeCalendar(year, month),
  });

  const dayMap = new Map(
    (calQuery.data?.days ?? []).map((d) => [d.date, d])
  );

  const firstWeekday = new Date(year, month - 1, 1).getDay();
  const daysInMonth = new Date(year, month, 0).getDate();
  const cells: (number | null)[] = [
    ...Array(firstWeekday).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const prevMonth = () => {
    if (month === 1) {
      setMonth(12);
      setYear((y) => y - 1);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (month === 12) {
      setMonth(1);
      setYear((y) => y + 1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  const monthLabel = new Date(year, month - 1, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });

  return (
    <Screen scroll>
      <View style={styles.topNav}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={[styles.navTitle, { color: colors.textPrimary }]}>Practice Calendar</Text>
        <View style={{ width: 28 }} />
      </View>

      <Card style={styles.card}>
        <View style={styles.monthBar}>
          <Pressable onPress={prevMonth} style={styles.arrowBtn}>
            <ChevronLeft size={20} color={colors.textPrimary} />
          </Pressable>
          <Text style={[styles.monthTitle, { color: colors.textPrimary }]}>{monthLabel}</Text>
          <Pressable onPress={nextMonth} style={styles.arrowBtn}>
            <ChevronRight size={20} color={colors.textPrimary} />
          </Pressable>
        </View>

        <View style={styles.weekRow}>
          {WEEKDAYS.map((w) => (
            <Text key={w} style={[styles.weekCell, { color: colors.textMuted }]}>
              {w}
            </Text>
          ))}
        </View>

        <View style={styles.grid}>
          {cells.map((dayNum, idx) => {
            if (dayNum === null) {
              return <View key={`empty-${idx}`} style={styles.dayCell} />;
            }
            const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
            const entry = dayMap.get(dateStr);
            const practiced = Boolean(entry && entry.sessions_count > 0);
            return (
              <View
                key={dateStr}
                style={[
                  styles.dayCell,
                  {
                    backgroundColor: practiced ? colors.primarySoft : 'transparent',
                    borderColor: practiced ? colors.primary : 'transparent',
                    borderWidth: practiced ? 1 : 0,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.dayText,
                    {
                      color: practiced ? colors.primary : colors.textPrimary,
                      fontFamily: practiced
                        ? TYPOGRAPHY.fontFamily.bold
                        : TYPOGRAPHY.fontFamily.regular,
                    },
                  ]}
                >
                  {dayNum}
                </Text>
                {practiced && (
                  <View style={[styles.dot, { backgroundColor: colors.accent }]} />
                )}
              </View>
            );
          })}
        </View>
      </Card>

      {(calQuery.data?.days ?? []).length > 0 && (
        <Card>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
            Active Days This Month
          </Text>
          {calQuery.data?.days.map((d) => (
            <View key={d.date} style={[styles.dayRow, { borderBottomColor: colors.border }]}>
              <Text style={[styles.dayRowDate, { color: colors.textPrimary }]}>{d.date}</Text>
              <Text style={[styles.dayRowMeta, { color: colors.textSecondary }]}>
                {d.sessions_count} session(s) • {d.practice_minutes}m
                {d.average_score != null ? ` • Avg ${d.average_score}` : ''}
              </Text>
            </View>
          ))}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: SPACING.md },
  backBtn: { padding: 4 },
  navTitle: { fontSize: TYPOGRAPHY.size.lg, fontFamily: TYPOGRAPHY.fontFamily.bold },
  card: { marginBottom: SPACING.lg },
  monthBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: SPACING.md },
  arrowBtn: { padding: 6 },
  monthTitle: { fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.bold },
  weekRow: { flexDirection: 'row', marginBottom: 8 },
  weekCell: { flex: 1, textAlign: 'center', fontSize: 11, fontFamily: TYPOGRAPHY.fontFamily.semibold },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: {
    width: '14.28%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADIUS.sm,
  },
  dayText: { fontSize: 13 },
  dot: { width: 5, height: 5, borderRadius: 2.5, marginTop: 2 },
  sectionTitle: { fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.bold, marginBottom: 10 },
  dayRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1 },
  dayRowDate: { fontSize: TYPOGRAPHY.size.sm, fontFamily: TYPOGRAPHY.fontFamily.semibold },
  dayRowMeta: { fontSize: TYPOGRAPHY.size.xs },
});
