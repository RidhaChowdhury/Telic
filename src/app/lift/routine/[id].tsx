import { useLocalSearchParams } from 'expo-router';

import { RoutineEditor } from '@/ui/lift/routine/RoutineEditor';

export default function RoutineScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <RoutineEditor id={id} />;
}
