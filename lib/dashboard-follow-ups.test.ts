import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDashboard } from '@/lib/data';

// A fake PostgREST client: filters are ignored and each table returns its fixture rows after a short
// delay. The event log records when each read starts and finishes, so the tests can see which reads overlap.
const fake = vi.hoisted(() => ({
  tables: {} as Record<string, unknown[]>,
  events: [] as string[],
}));

vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    let range: [number, number] | null = null;
    let single = false;
    const builder: Record<string, unknown> = {};
    const self = () => builder;
    for (const name of ['select', 'or', 'in', 'eq', 'neq', 'order', 'limit', 'returns']) builder[name] = self;
    builder.range = (start: number, end: number) => { range = [start, end]; return builder; };
    builder.maybeSingle = () => { single = true; return builder; };
    builder.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => {
      fake.events.push(`start:${table}`);
      return new Promise((done) => setTimeout(done, 5))
        .then(() => {
          fake.events.push(`end:${table}`);
          const rows = fake.tables[table] ?? [];
          const page = range ? rows.slice(range[0], range[1] + 1) : rows;
          return { data: single ? (page[0] ?? null) : page, error: null };
        })
        .then(resolve, reject);
    };
    return builder;
  };
  return { supabase: { from } };
});

beforeEach(() => {
  fake.tables = {};
  fake.events = [];
});

describe('dashboard follow-up reads', () => {
  it('shows a Manager pending approvals, the report awaiting review, and transport requests', async () => {
    fake.tables = {
      manager_approval_requests: [{ id: 'A1', request_type: 'rate_change', reason: 'Late checkout', status: 'pending', requested_at: '2026-12-08T01:00:00Z' }],
      front_desk_reports: [{ id: 'FDR1', report_date: '2026-12-07', submitted_at: '2026-12-08T00:00:00Z', review_note: null }],
      transportation_requests: [{ id: 'T1', service_type: 'airport_transfer', pickup_location: 'NAIA', dropoff_location: 'Hotel', pickup_date: '2026-12-09', created_at: '2026-12-08T02:00:00Z' }],
    };
    const { metrics, notifications } = await getDashboard('manager');
    expect(metrics.pendingApprovals).toBe(1);
    expect(metrics.transportationRequested).toBe(1);
    expect(notifications.map((item) => item.title)).toEqual(expect.arrayContaining([
      'Manager approval requested',
      'Daily operations report awaiting review',
      'New transportation request',
    ]));
  });

  it('gives Front Desk the open shift float and the cash collected in it', async () => {
    fake.tables = {
      cash_shifts: [{ id: 'S1', opening_amount: 1000 }],
      payments: [{ amount: 250 }, { amount: 100.5 }],
    };
    const { metrics } = await getDashboard('front_desk', 'user-1');
    expect(metrics).toMatchObject({ shiftOpen: true, shiftFloat: 1000, cashThisShift: 350.5 });
  });

  it('counts pending and failed refunds for Accounting', async () => {
    fake.tables = {
      refund_requests: [
        { id: 'R1', reservation_id: 'RSV-1', eligible_amount: 300, status: 'pending' },
        { id: 'R2', reservation_id: 'RSV-2', eligible_amount: 120, status: 'failed' },
      ],
    };
    const { metrics } = await getDashboard('accounting');
    expect(metrics.pendingRefundCount).toBe(2);
  });

  it('applies the saved overdue threshold to Manager alerts', async () => {
    fake.tables = {
      hotel_operational_policies: [{ manager_arrival_risk_minutes: 120, guest_request_overdue_minutes: 60, housekeeping_turnover_overdue_minutes: 30 }],
      housekeeping_tasks: [{ id: 'HKT-1', room_number: '201', task: 'Checkout clean', status: 'pending', created_at: new Date(Date.now() - 60 * 60000).toISOString() }],
    };
    const { metrics } = await getDashboard('manager');
    expect(metrics.overdueHousekeeping).toBe(1);
  });

  it('starts the follow-up reads with the main reads instead of after them', async () => {
    fake.tables = { rooms: [{ id: 'R1', number: '101', status: 'available', housekeeping: 'clean' }] };
    await getDashboard('manager');
    const followUpStart = fake.events.indexOf('start:manager_approval_requests');
    const firstMainFinish = fake.events.indexOf('end:rooms');
    expect(followUpStart).toBeGreaterThan(-1);
    expect(followUpStart).toBeLessThan(firstMainFinish);
  });
});
