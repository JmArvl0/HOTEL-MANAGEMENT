import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {demoStore} from '@/lib/demo-store';
import {getDashboard} from '@/lib/data';
import type {Resource} from '@/lib/types';

// Exercise the real supported demo-data aggregation and role projection.
// SQL/HTTP/browser acceptance covers the database-backed path separately.
vi.mock('@/lib/supabase', () => ({supabase: null}));
const resources: Resource[] = ['reservations', 'rooms', 'housekeeping_tasks', 'invoices', 'payments', 'guest_requests', 'maintenance_orders'];
const originals = new Map(resources.map(resource => [resource, demoStore[resource]]));
beforeEach(() => {
  for (const resource of resources) demoStore[resource] = [];
  demoStore.rooms = [
    {id:'R1',number:'101',status:'maintenance',housekeeping:'clean'},
    {id:'R2',number:'102',status:'maintenance',housekeeping:'clean'},
    {id:'R3',number:'103',status:'dirty',housekeeping:'dirty'},
    {id:'R4',number:'104',status:'dirty',housekeeping:'cleaning'},
    {id:'R5',number:'105',status:'dirty',housekeeping:'inspection'},
  ];
  demoStore.maintenance_orders = [
    {id:'M1',room_id:'R1',room_number:'101',status:'in_progress',serviceability_impact:'blocked',priority:'critical'},
    {id:'M2',room_id:'R1',room_number:'101',status:'in_progress',serviceability_impact:'blocked',priority:'urgent'},
    {id:'M3',room_id:'R2',room_number:'102',status:'assigned',serviceability_impact:'out_of_service',priority:'normal'},
    {id:'M4',room_id:'R3',room_number:'103',status:'resolved',serviceability_impact:'blocked',priority:'critical'},
  ];
  demoStore.guest_requests = [
    {id:'G1',department:'housekeeping',approval_status:'approved',status:'open'},
    {id:'G2',department:'maintenance',approval_status:'approved',status:'in_progress'},
    {id:'G3',department:'maintenance',approval_status:'pending',status:'open'},
  ];
  demoStore.invoices = [{id:'I1',paid:500,balance:100}];
});
afterEach(() => {for (const resource of resources) demoStore[resource] = originals.get(resource)!;});

describe('department dashboard preserves actionable operational metrics', () => {
  it('projects recent stays without guest contact or private fields', async () => {
    demoStore.reservations = [{
      id: 'R-PRIVATE', guest_name: 'Fixture guest', guest_email: 'guest@example.invalid',
      guest_phone: 'Fixture phone', special_requests: 'Fixture notes', status: 'confirmed',
    }];
    for (const role of ['front_desk', 'manager', 'accounting'] as const) {
      const { recentReservations } = await getDashboard(role);
      expect(recentReservations[0]).toMatchObject({ id: 'R-PRIVATE', guest_name: 'Fixture guest' });
      expect(recentReservations[0]).not.toHaveProperty('guest_email');
      expect(recentReservations[0]).not.toHaveProperty('guest_phone');
      expect(recentReservations[0]).not.toHaveProperty('special_requests');
    }
    for (const role of ['housekeeping', 'maintenance'] as const) {
      expect((await getDashboard(role)).recentReservations).toEqual([]);
    }
  });
  it('shows Maintenance its active/urgent work and unique blocked rooms', async () => {
    const {metrics} = await getDashboard('maintenance');
    expect(metrics).toMatchObject({openMaintenance:3,criticalMaintenance:2,outOfServiceRooms:2,departmentRequests:1});
    expect(metrics).toMatchObject({revenue:0,collectionsToday:0,outstandingBalances:0,occupancy:0});
  });

  it('shows Housekeeping cleaning, inspection and technical coordination without financial access', async () => {
    const {metrics} = await getDashboard('housekeeping');
    expect(metrics).toMatchObject({dirtyRooms:1,roomsCleaning:1,roomsAwaitingInspection:1,outOfServiceRooms:2,departmentRequests:1});
    expect(metrics).toMatchObject({revenue:0,collectionsToday:0,outstandingBalances:0,openMaintenance:0});
  });
});

describe('department dashboard item lists stay within each role', () => {
  it('lists only the rows Housekeeping works on: room numbers, its tasks and requests, no repair detail', async () => {
    demoStore.housekeeping_tasks = [{id:'HKT-1',room_number:'201',task:'Checkout clean',status:'pending',created_at:'2020-01-01T00:00:00Z'}];
    demoStore.guest_requests = [{id:'G1',department:'housekeeping',approval_status:'approved',status:'open',request:'Extra towels'}];
    demoStore.maintenance_orders = [{id:'M1',room_id:'R2',room_number:'102',status:'in_progress',serviceability_impact:'out_of_service',priority:'urgent',issue:'Boiler fault'}];
    const {workItems, metrics} = await getDashboard('housekeeping');
    expect(metrics.overdueHousekeeping).toBe(1);
    expect(workItems?.dirtyRooms).toEqual([{id:'R3',label:'Room 103'}]);
    expect(workItems?.cleaningRooms).toEqual([{id:'R4',label:'Room 104'}]);
    expect(workItems?.awaitingInspection).toEqual([{id:'R5',label:'Room 105'}]);
    expect(workItems?.overdueTasks).toEqual([{id:'HKT-1',label:'Checkout clean (Room 201)'}]);
    expect(workItems?.approvedRequests).toEqual([{id:'G1',label:'Extra towels'}]);
    expect(workItems?.blockedRooms).toEqual([{id:'R2',label:'Room 102'}]);
    expect(workItems).not.toHaveProperty('urgentOrders');
    expect(workItems).not.toHaveProperty('otherOrders');
    expect(JSON.stringify(workItems)).not.toContain('Boiler fault');
  });

  it('lists only the orders and requests Maintenance owns, urgent first, resolved work excluded', async () => {
    demoStore.maintenance_orders = [
      {id:'M1',room_id:'R1',room_number:'101',status:'in_progress',serviceability_impact:'blocked',priority:'urgent',issue:'Leaking tap'},
      {id:'M2',room_id:'R1',room_number:'101',status:'in_progress',serviceability_impact:'blocked',priority:'critical',issue:'Boiler fault'},
      {id:'M3',room_id:'R2',room_number:'102',status:'assigned',serviceability_impact:'out_of_service',priority:'normal',issue:'Door closer loose'},
      {id:'M4',room_id:'R3',room_number:'103',status:'resolved',serviceability_impact:'blocked',priority:'critical',issue:'Old fault'},
    ];
    demoStore.guest_requests = [{id:'G2',department:'maintenance',approval_status:'approved',status:'in_progress',request:'Repair bedside lamp'}];
    const {workItems} = await getDashboard('maintenance');
    expect(workItems?.urgentOrders).toEqual([{id:'M2',label:'Boiler fault (Room 101)'},{id:'M1',label:'Leaking tap (Room 101)'}]);
    expect(workItems?.otherOrders).toEqual([{id:'M3',label:'Door closer loose (Room 102)'}]);
    expect(workItems?.approvedRequests).toEqual([{id:'G2',label:'Repair bedside lamp'}]);
    expect(workItems?.blockedRooms).toEqual([{id:'R1',label:'Room 101'},{id:'R2',label:'Room 102'}]);
    expect(workItems).not.toHaveProperty('dirtyRooms');
    expect(workItems).not.toHaveProperty('overdueTasks');
    expect(JSON.stringify(workItems)).not.toContain('Old fault');
  });

  it('builds no item lists for any other role', async () => {
    for (const role of ['owner', 'admin', 'manager', 'front_desk', 'accounting', 'guest'] as const) {
      expect((await getDashboard(role)).workItems).toBeUndefined();
    }
  });

  it('caps each list so the payload stays small', async () => {
    demoStore.rooms = Array.from({length: 12}, (_, index) => ({id:`D${index}`, number:String(200 + index), status:'dirty', housekeeping:'dirty'}));
    const {workItems, metrics} = await getDashboard('housekeeping');
    expect(metrics.dirtyRooms).toBe(12);
    expect(workItems?.dirtyRooms).toHaveLength(8);
  });
});
