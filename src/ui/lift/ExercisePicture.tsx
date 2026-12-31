import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { exerciseImages } from '@/state/exerciseImages';
import { Icon, LiftIcon } from '@/ui/kit';
import { radius, usePalette } from '@/ui/theme';
import { useReduceMotion } from '@/ui/useReduceMotion';

const POSE_MS = 1100;

interface Props {
  readonly exerciseId: string | undefined;
  readonly size: number;
}

/**
 * An exercise's picture. With `animate`, a lift with two poses alternates
 * between them, unless Reduce Motion is on. `pose` picks one of them.
 */
export function ExercisePicture({ animate, pose = 0, ...rest }: Props & { animate?: boolean; pose?: number }) {
  return animate ? <Moving {...rest} /> : <Still {...rest} pose={pose} />;
}

/** On its own, so a list of 601 lifts does not listen for Reduce Motion once for every row. */
function Moving({ exerciseId, size }: Props) {
  const still = useReduceMotion();
  const poses = exerciseImages(exerciseId).length;
  const moving = !still && poses > 1;
  const [pose, setPose] = useState(0);
  useEffect(() => {
    if (!moving) return;
    const id = setInterval(() => setPose((n) => n + 1), POSE_MS);
    return () => clearInterval(id);
  }, [moving]);
  return <Still exerciseId={exerciseId} size={size} pose={moving ? pose % poses : 0} testID="exercise-picture" />;
}

function Still({ exerciseId, size, pose, testID }: Props & { pose: number; testID?: string }) {
  const p = usePalette();
  const poses = exerciseImages(exerciseId);
  const source = poses.length ? poses[Math.min(pose, poses.length - 1)]! : null;
  const [broken, setBroken] = useState<number | null>(null);
  // An own lift, a lift with no picture we may show, or a file that does not open: a quiet tile, never a torn picture.
  const shown = source !== null && source !== broken;
  return (
    <View
      testID={testID}
      style={{
        width: size,
        height: size,
        borderRadius: radius.m,
        backgroundColor: shown ? p.picture : p.tone,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {shown ? (
        <Image
          source={source}
          style={{ width: size, height: size }}
          contentFit="contain"
          accessible={false}
          onError={() => setBroken(source)}
        />
      ) : (
        <Icon icon={LiftIcon} color="muted" />
      )}
    </View>
  );
}
