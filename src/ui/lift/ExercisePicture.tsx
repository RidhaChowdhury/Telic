import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';

import { exerciseImages } from '@/data/exercises/images';
import { Icon, LiftIcon } from '@/ui/kit';
import { radius, usePalette } from '@/ui/theme';

const POSE_MS = 1100;

function useReduceMotion(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setOn);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setOn);
    return () => sub.remove();
  }, []);
  return on;
}

/**
 * An exercise's picture. With `animate`, a lift with two poses alternates
 * between them, unless Reduce Motion is on. Custom exercises show an icon.
 */
export function ExercisePicture({ exerciseId, size, animate }: { exerciseId: string | undefined; size: number; animate?: boolean }) {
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
  const source = poses.length ? poses[moving ? pose % poses.length : 0] : null;
  return (
    <View
      testID={animate ? 'exercise-picture' : undefined}
      style={{
        width: size,
        height: size,
        borderRadius: radius.m,
        backgroundColor: source ? p.picture : p.track,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {source ? <Image source={source} style={{ width: size, height: size }} contentFit="contain" accessible={false} /> : <Icon icon={LiftIcon} color="muted" />}
    </View>
  );
}
