import { z } from "zod";
import { holdingClock } from "./clocks";

export const capitalGainRule = z.object({
  months: z.number().int().positive(),
  longTermRatePct: z.number().min(0).max(100).optional(),
});
export type CapitalGainRule = z.infer<typeof capitalGainRule>;

export function estimateUnlisted(input: {
  salePrice: number; qty: number; avgCost: number; acquiredOn: string; asOf: string; rule: CapitalGainRule; shortTermRate?: number;
}) {
  const clock = holdingClock(input.acquiredOn, input.asOf, input.rule.months);
  const gain = (input.salePrice - input.avgCost) * input.qty;
  const rate = clock.isLongTerm ? input.rule.longTermRatePct : input.shortTermRate;
  return { ...clock, gain, tax: gain <= 0 ? 0 : rate === undefined ? null : gain * rate / 100, rate };
}
