import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '@/hooks/useTheme';

function Bar({ index, active }: { index: number; active: boolean }) {
  const { colors } = useTheme();
  const height = useSharedValue(10);

  useEffect(() => {
    if (active) {
      height.value = withDelay(
        index * 90,
        withRepeat(
          withSequence(withTiming(34, { duration: 360 }), withTiming(10, { duration: 360 })),
          -1,
          true
        )
      );
    } else {
      height.value = withTiming(8, { duration: 200 });
    }
  }, [active, index, height]);

  const animStyle = useAnimatedStyle(() => ({
    height: height.value,
  }));

  return (
    <Animated.View
      style={[
        styles.bar,
        { backgroundColor: active ? colors.accent : colors.textMuted },
        animStyle,
      ]}
    />
  );
}

export function WaveformIndicator({ active }: { active: boolean }) {
  return (
    <View style={styles.row}>
      {[0, 1, 2, 3, 4, 5, 6].map((idx) => (
        <Bar key={idx} index={idx} active={active} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  bar: {
    width: 5,
    borderRadius: 3,
  },
});
