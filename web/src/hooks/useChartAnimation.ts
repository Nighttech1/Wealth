import { useEffect, useState } from "react";

/** Анимация графика один раз при открытии и при смене ключа (масштаб / resize), не при скролле */
export function useChartAnimation(...deps: (string | number)[]): {
  chartInstanceKey: string;
  isAnimationActive: boolean;
} {
  const depKey = deps.join("|");
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    setGeneration((g) => g + 1);
  }, [depKey]);

  return {
    chartInstanceKey: `gen-${generation}`,
    isAnimationActive: generation > 0,
  };
}
