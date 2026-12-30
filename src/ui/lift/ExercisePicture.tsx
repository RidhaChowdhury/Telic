import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { exerciseImages } from '@/data/exercises/images';
import { Icon, LiftIcon } from '@/ui/kit';
import { radius, usePalette } from '@/ui/theme';
import { useReduceMotion } from '@/ui/useReduceMotion';

const POSE_MS = 1100;

/**
 * An exercise's picture. With `animate`, a lift with two poses alternates
 * between them, unless Reduce Motion is on. `pose` picks one of them. Custom exercises show an icon.
 */
export function ExercisePicture({
  exerciseId,
  size,
  animate,
  pose: fixed = 0,
}: {
  exerciseId: string | undefined;
  size: number;
  animate?: boolean;
  pose?: number;
}) {
  const p = usePalette();
  const still = useReduceMotion();
  const poses = exerciseImages(exerciseId);
  const moving = !!animate && !still && poses.length > 1;
  const [pose, setPose] = useState(0);
  useEffect(() => {
    if (!moving) return;
    const id = setInterval(() => setPose((n) => n + 1), POSE_MS);
    return () => clearInterval(id);
  }, [moving]);
  const source = poses.length ? poses[moving ? pose % poses.length : Math.min(fixed, poses.length - 1)] : null;
  return (
    <View
      testID={animate ? 'exercise-picture' : undefined}
      style={{
        width: size,
        height: size,
        borderRadius: radius.m,
        backgroundColor: source ? p.picture : p.lift,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {source ? (
        <Image source={source} style={{ width: size, height: size }} contentFit="contain" accessible={false} />
      ) : (
        <Icon icon={LiftIcon} color="muted" />
      )}
    </View>
  );
}
