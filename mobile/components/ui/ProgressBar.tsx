import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { RADIUS, TYPOGRAPHY } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';

export function ProgressBar({
  label,
  value,
  max = 100,
  color,
  suffix = '%',
}: {
  label: string;
  value: number;
  max?: number;
  color?: string;
  suffix?: string;
}) {
  const { colors } = useTheme();
  const pct = Math.max(0, Math.min(100, (value / max) * 100));

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Text style={[styles.label, { color: colors.textPrimary }]}>{label}</Text>
        <Text style={[styles.val, { color: colors.textSecondary }]}>
          {Math.round(value)}
          {suffix}
        </Text>
      </View>
      <View style={[styles.track, { backgroundColor: colors.elevated }]}>
        <View
          style={[
            styles.fill,
            { width: `${pct}%`, backgroundColor: color ?? colors.primary },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 12 },
  header: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  label: { fontSize: TYPOGRAPHY.size.sm, fontFamily: TYPOGRAPHY.fontFamily.medium },
  val: { fontSize: TYPOGRAPHY.size.sm, fontFamily: TYPOGRAPHY.fontFamily.semibold },
  track: { height: 8, borderRadius: RADIUS.full, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: RADIUS.full },
});
