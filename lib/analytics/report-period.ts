export type ReportDay = {
  date: string;
  closed: boolean;
  booked: number | null;
  supply: number | null;
  roomAccrual: number | null;
  actualOccupancy: number | null;
  collections: number;
  refunds: number;
};

export const roundMoney = (value: number) => Math.round(value * 100) / 100;

// Use the same denominators for one night, a partial week and the whole period.
export function roomRates(booked: number | null, capacity: number | null, accrual: number | null) {
  return {
    bookedOccupancy: capacity && booked !== null ? booked / capacity * 100 : null,
    adr: booked && accrual !== null ? roundMoney(accrual / booked) : null,
    revpar: capacity && accrual !== null ? roundMoney(accrual / capacity) : null,
  };
}

export function summarizePeriod(days: ReportDay[]) {
  const total = (key: "booked" | "supply" | "roomAccrual" | "actualOccupancy") =>
    days.length && days.every(day => day[key] !== null) ? days.reduce((sum, day) => sum + day[key]!, 0) : null;
  const booked = total("booked");
  const capacity = total("supply");
  const raw = total("roomAccrual");
  const accrual = raw === null ? null : roundMoney(raw);
  const occupied = total("actualOccupancy");
  return {
    closedDays: days.filter(day => day.closed).length, expected: days.length,
    booked, capacity, accrual, ...roomRates(booked, capacity, accrual),
    actualDays: days.filter(day => day.actualOccupancy !== null).length,
    actual: occupied === null ? null : occupied / days.length,
    collections: roundMoney(days.reduce((sum, day) => sum + day.collections, 0)),
    refunds: roundMoney(days.reduce((sum, day) => sum + day.refunds, 0)),
  };
}

export function reportIntervals(days: ReportDay[], size: 1 | 7) {
  const result = [];
  for (let start = 0; start < days.length; start += size) {
    const group = days.slice(start, start + size);
    result.push({ from: group[0].date, through: group[group.length - 1].date, ...summarizePeriod(group) });
  }
  return result;
}
