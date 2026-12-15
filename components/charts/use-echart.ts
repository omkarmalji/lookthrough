"use client";

import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import * as echarts from "echarts/core";
import { LineChart, SankeyChart, TreemapChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";

echarts.use([TreemapChart, SankeyChart, LineChart, GridComponent, TooltipComponent, SVGRenderer]);

export type ChartTheme = {
  palette: string[];
  card: string;
  ink: string;
  muted: string;
  border: string;
  isDark: boolean;
};

function readTheme(): ChartTheme {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  return {
    palette: ["--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5"].map(v),
    card: v("--card"), ink: v("--foreground"), muted: v("--muted-foreground"), border: v("--border"),
    isDark: document.documentElement.classList.contains("dark"),
  };
}

function subscribeToTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}

const themeMode = () => document.documentElement.classList.contains("dark") ? "dark" : "light";

/** Readable label colour for a tile, from its background luminance. */
export function labelOn(hex: string, theme: ChartTheme): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return theme.ink;
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // Pick whichever of dark ink (#1c1c1a, L 0.012) or near white (#fafaf7, L 0.955) contrasts more.
  return (lum + 0.05) / 0.062 >= 1.005 / (lum + 0.05) ? "#1c1c1a" : "#fafaf7";
}

/**
 * Mounts an ECharts instance that follows the light/dark theme, resizes with
 * its container and respects reduced motion. `build` turns the theme into options.
 */
export function useEChart(
  build: (theme: ChartTheme) => echarts.EChartsCoreOption, deps: unknown[],
  onClick?: (params: { name: string; data?: unknown; dataType?: string }) => void,
) {
  const ref = useRef<HTMLDivElement>(null);
  const clickRef = useRef(onClick);
  useEffect(() => { clickRef.current = onClick; });
  const mode = useSyncExternalStore(subscribeToTheme, themeMode, () => null);
  const theme = useMemo(() => mode ? readTheme() : null, [mode]);

  useEffect(() => {
    const el = ref.current;
    if (!el || !theme) return;
    const chart = echarts.init(el, null, { renderer: "svg" });
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    chart.setOption({ animation: !reduce, animationDuration: 150, animationDurationUpdate: 250, ...build(theme) });
    chart.on("click", (params) => clickRef.current?.(params as { name: string; data?: unknown; dataType?: string }));
    const resize = new ResizeObserver(() => chart.resize());
    resize.observe(el);
    return () => {
      resize.disconnect();
      chart.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, ...deps]);

  return ref;
}
