import { BarChart, HeatmapChart, ScatterChart } from "echarts/charts";
import {
  CalendarComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  TooltipComponent,
  VisualMapComponent,
} from "echarts/components";
import * as echarts from "echarts/core";
import { SVGRenderer } from "echarts/renderers";
import { useEffect, useRef } from "react";

echarts.use([
  BarChart,
  HeatmapChart,
  ScatterChart,
  CalendarComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  TooltipComponent,
  VisualMapComponent,
  SVGRenderer,
]);

/** Chart chrome: recessive grid and axes, text in ink colours, never in series colours. */
export const INK = {
  primary: "#1f2328",
  secondary: "#52514e",
  muted: "#898781",
  grid: "#e1e0d9",
  axis: "#c3c2b7",
  surface: "#ffffff",
};

/** Categorical slots, validated as a set (blue, orange, violet). */
export const SERIES = ["#2a78d6", "#eb6834", "#6250d6"];

export const axisStyle = {
  axisLine: { lineStyle: { color: INK.axis } },
  axisTick: { show: false },
  axisLabel: { color: INK.muted, fontSize: 11 },
  splitLine: { lineStyle: { color: INK.grid, width: 1 } },
};

export const tooltipStyle = {
  backgroundColor: INK.surface,
  borderColor: INK.axis,
  borderWidth: 1,
  textStyle: { color: INK.primary, fontSize: 12 },
  extraCssText: "box-shadow: 0 4px 12px rgba(0,0,0,0.10); border-radius: 6px;",
};

export function Chart({ option, height, label }: { option: echarts.EChartsCoreOption; height: number; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    const c = echarts.init(ref.current, undefined, { renderer: "svg" });
    chart.current = c;
    const ro = new ResizeObserver(() => c.resize());
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      c.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    chart.current?.setOption({ textStyle: { fontFamily: "inherit" }, animation: false, ...option }, true);
  }, [option]);

  return <div ref={ref} style={{ height }} role="img" aria-label={label} />;
}
