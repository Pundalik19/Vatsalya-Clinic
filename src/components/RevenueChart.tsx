import Svg, { Circle, Path, Text as SvgText } from 'react-native-svg';
import { theme } from '@/constants/theme';

export type RevenueSlice = { name: string; amount: number; color: string };

function pointAt(center: number, radius: number, angle: number) {
  const radians = (angle * Math.PI) / 180;
  return {
    x: center + radius * Math.cos(radians),
    y: center + radius * Math.sin(radians),
  };
}

export function RevenueChart({ slices }: { slices: RevenueSlice[] }) {
  const total = slices.reduce((sum, slice) => sum + slice.amount, 0);
  const visible = slices.filter((slice) => slice.amount > 0);
  let angle = -90;

  return (
    <Svg width={190} height={190} viewBox="0 0 120 120">
      {visible.length === 0 || total === 0 ? (
        <Circle cx="60" cy="60" r="44" fill="none" stroke={theme.color.line} strokeWidth="17" />
      ) : visible.length === 1 ? (
        <Circle
          cx="60"
          cy="60"
          r="44"
          fill="none"
          stroke={visible[0].color}
          strokeWidth="17"
        />
      ) : visible.map((slice) => {
        const sweep = (slice.amount / total) * 360;
        const start = pointAt(60, 44, angle);
        const end = pointAt(60, 44, angle + sweep);
        const largeArc = sweep > 180 ? 1 : 0;
        const path = `M 60 60 L ${start.x} ${start.y} A 44 44 0 ${largeArc} 1 ${end.x} ${end.y} Z`;
        angle += sweep;
        return <Path key={slice.name} d={path} fill={slice.color} stroke={theme.color.white} strokeWidth="1.5" />;
      })}
      <Circle cx="60" cy="60" r="29" fill={theme.color.white} />
      <SvgText x="60" y="58" fill={theme.color.ink} fontSize="10" fontWeight="700" textAnchor="middle">
        ₹{total > 99999 ? `${(total / 100000).toFixed(1)}L` : total.toLocaleString('en-IN')}
      </SvgText>
      <SvgText x="60" y="69" fill={theme.color.muted} fontSize="5.5" fontWeight="600" textAnchor="middle">
        TOTAL REVENUE
      </SvgText>
    </Svg>
  );
}
