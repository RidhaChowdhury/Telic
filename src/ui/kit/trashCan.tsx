import Svg, { G, Path } from 'react-native-svg';
import { useTheme } from 'tamagui';

import { size } from '../tokens';

/** The delete icon with a lid that opens, for dropping something into it. Same drawing as DeleteIcon. */
export function TrashCan({ open, color = 'ink' }: { open: boolean; color?: 'ink' | 'onInk' }) {
  const t = useTheme();
  return (
    <Svg
      width={size.icon}
      height={size.icon}
      viewBox="0 0 24 24"
      fill="none"
      stroke={t[color]?.val as string}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M10 11v6M14 11v6" />
      <G transform={open ? 'rotate(-22 3 6) translate(0 -1)' : undefined}>
        <Path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      </G>
    </Svg>
  );
}
