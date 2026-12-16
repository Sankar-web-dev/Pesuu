import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AVATAR_PRESETS } from '@/constants/topics';
import { TYPOGRAPHY } from '@/constants/theme';

interface AvatarProps {
  name?: string | null;
  avatarId?: string | null;
  size?: number;
}

export function Avatar({ name, avatarId, size = 44 }: AvatarProps) {
  const preset = AVATAR_PRESETS.find((a) => a.id === avatarId) ?? AVATAR_PRESETS[0];
  const initials = name
    ? name
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0].toUpperCase())
        .join('')
    : preset.initials;

  return (
    <View
      style={[
        styles.circle,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: preset.color,
        },
      ]}
    >
      <Text style={[styles.initials, { fontSize: Math.round(size * 0.38) }]}>{initials}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    color: '#FFFFFF',
    fontFamily: TYPOGRAPHY.fontFamily.bold,
  },
});
