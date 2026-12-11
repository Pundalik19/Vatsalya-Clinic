import Svg, { G, Rect, Text as SvgText } from 'react-native-svg';
import { theme } from '@/constants/theme';

export type IncomeClinic = { name: string; revenue: number; expenses: number };

export function IncomeBarChart({ clinics }: { clinics: IncomeClinic[] }) {
  const max = Math.max(1, ...clinics.flatMap((clinic) => [clinic.revenue, clinic.expenses]));
  const groupWidth = 136;
  const chartWidth = Math.max(340, clinics.length * groupWidth);
  const chartHeight = 210;
  const top = 14;
  const chartAreaHeight = 145;
  const baseline = top + chartAreaHeight;
  return (
    <Svg width={chartWidth} height={chartHeight} viewBox={`0 0 ${chartWidth} ${chartHeight}`}>
      {clinics.map((clinic, index) => {
        const x = index * groupWidth + 32;
        const revenueHeight = (clinic.revenue / max) * chartAreaHeight;
        const expenseHeight = (clinic.expenses / max) * chartAreaHeight;
        return (
          <G key={clinic.name}>
            <Rect x={x} y={baseline - revenueHeight} width={30} height={revenueHeight} rx={6} fill={theme.color.green} />
            <Rect x={x + 38} y={baseline - expenseHeight} width={30} height={expenseHeight} rx={6} fill={theme.color.coral} />
            <SvgText x={x + 34} y={baseline + 22} fill={theme.color.muted} fontSize={9} textAnchor="middle">
              {clinic.name.length > 17 ? `${clinic.name.slice(0, 15)}…` : clinic.name}
            </SvgText>
          </G>
        );
      })}
      <Rect x="0" y={baseline + 1} width={chartWidth} height={1} fill={theme.color.line} />
    </Svg>
  );
}
