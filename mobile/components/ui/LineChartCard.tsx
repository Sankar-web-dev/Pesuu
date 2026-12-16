import React from 'react';
import { Dimensions, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import { TYPOGRAPHY } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { Card } from './Card';

export interface ChartPoint {
  label: string;
  value: number;
}

export function LineChartCard({
  title,
  points,
  color,
  unit = '',
  maxVal,
}: {
  title: string;
  points: ChartPoint[];
  color?: string;
  unit?: string;
  maxVal?: number;
}) {
  const { colors } = useTheme();
  const stroke = color ?? colors.primary;
  const chartW = Math.min(Dimensions.get('window').width - 72, 340);
  const chartH = 120;
  const pad = 14;

  if (points.length === 0) {
    return (
      <Card style={styles.card}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>{title}</Text>
        <Text style={[styles.empty, { color: colors.textSecondary }]}>
          Complete a conversation to see this trend.
        </Text>
      </Card>
    );
  }

  const values = points.map((p) => p.value);
  const top = maxVal ?? Math.max(...values, 10);
  const min = 0;

  const coords = points.map((p, i) => {
    const x =
      points.length === 1
        ? chartW / 2
        : pad + (i / (points.length - 1)) * (chartW - pad * 2);
    const ratio = (p.value - min) / Math.max(1, top - min);
    const y = chartH - pad - ratio * (chartH - pad * 2);
    return { x, y, ...p };
  });

  const polylinePoints = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const latest = points[points.length - 1];

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>{title}</Text>
        <Text style={[styles.latest, { color: stroke }]}>
          {Math.round(latest.value * 10) / 10}
          {unit}
        </Text>
      </View>
      <Svg width={chartW} height={chartH}>
        <Line x1={pad} y1={chartH - pad} x2={chartW - pad} y2={chartH - pad} stroke={colors.border} strokeWidth={1} />
        <Line x1={pad} y1={chartH / 2} x2={chartW - pad} y2={chartH / 2} stroke={colors.border} strokeWidth={1} strokeDasharray="4 4" />
        {coords.length > 1 && (
          <Polyline
            fill="none"
            stroke={stroke}
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polylinePoints}
          />
        )}
        {coords.map((c, idx) => (
          <Circle key={idx} cx={c.x} cy={c.y} r={4} fill={stroke} />
        ))}
      </Svg>
      <View style={styles.xLabels}>
        <Text style={[styles.xText, { color: colors.textMuted }]}>{points[0].label}</Text>
        <Text style={[styles.xText, { color: colors.textMuted }]}>{latest.label}</Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: 14 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  title: { fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.semibold },
  latest: { fontSize: TYPOGRAPHY.size.md, fontFamily: TYPOGRAPHY.fontFamily.bold },
  empty: { fontSize: TYPOGRAPHY.size.sm, marginTop: 6 },
  xLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  xText: { fontSize: 11, fontFamily: TYPOGRAPHY.fontFamily.regular },
});
