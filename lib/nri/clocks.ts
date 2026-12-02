import { addDays, addMonths, differenceInCalendarDays, format, parseISO } from "date-fns";

export function holdingClock(acquiredOn: string, asOf: string, months: number) {
  const acquired = parseISO(acquiredOn);
  const asOfDate = parseISO(asOf);
  const longTermFrom = format(addDays(addMonths(acquired, months), 1), "yyyy-MM-dd");
  return {
    daysHeld: Math.max(0, differenceInCalendarDays(asOfDate, acquired)),
    longTermFrom,
    isLongTerm: asOf >= longTermFrom,
  };
}
