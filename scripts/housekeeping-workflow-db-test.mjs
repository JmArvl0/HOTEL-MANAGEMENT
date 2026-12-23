import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {hotelFixture,hotelTestDatabase,rpc} from './hotel-db-test-helpers.mjs';
const testDb = await hotelTestDatabase();
const checklist = {bed_and_linen:true,bathroom:true,trash:true,amenities:true,damage_found:false};
const {db} = testDb;
let checks=0;
const check=(name,condition)=>{assert.ok(condition,name);checks++;console.log('PASS '+name);};
const q=async(sql,args=[]) => (await db.query(sql,args)).rows;
const call=async(name,args)=>q(`select public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) as result`,args);
const rejected=async(name,args,code)=>{await q('savepoint rejected_action');let message='';try{await call(name,args);}catch(e){message=e.message;}finally{await q('rollback to savepoint rejected_action');}check(name+' rejects '+code,message.includes(code));};
(async()=>{
 await q('begin');
 try{
  const roleIds={};const tag=randomUUID().slice(0,8);
  for(const role of ['owner','front_desk','housekeeping','manager','guest']){const id=randomUUID();roleIds[role]=id;await q("insert into user_accounts(id,email,name,role,password_hash,active,account_status) values($1,$2,$3,$4,'offline-test-placeholder',true,'active')",[id,tag+role+'@example.invalid','Housekeeping test '+role,role]);}
  const other=randomUUID();await q("insert into user_accounts(id,email,name,role,password_hash,active,account_status) values($1,$2,'Other cleaner','housekeeping','offline-test-placeholder',true,'active')",[other,tag+'other@example.invalid']);
  const guest=(await q("insert into guests(name,email,user_account_id) values('Test guest',$1,$2) returning id",[tag+'@example.invalid',roleIds.guest]))[0].id;
  const type='HK-test-'+tag;await q("insert into room_types(name,description,max_guests,beds,base_rate) values($1,'Isolated test',2,'Twin',100)",[type]);
  const room=(await q("insert into rooms(number,floor,type,rate,status,housekeeping) values($1,1,$2,100,'occupied','clean') returning id",['HK-'+tag,type]))[0].id;
  const res=(await q("insert into reservations(guest_id,user_id,guest_name,room_id,room_number,room_type,check_in,check_out,status,total) values($1,$2,'Test guest',$3,$4,$5,hotel_today()-1,hotel_today()+1,'checked_in',0) returning id",[guest,roleIds.guest,room,'HK-'+tag,type]))[0].id;
  await q("insert into invoices(reservation_id,guest_name,amount,paid,balance,status) values($1,'Test guest',0,0,0,'paid')",[res]);
  await q("insert into reservation_room_assignments(reservation_id,room_id,check_in,check_out,status) values($1,$2,hotel_today()-1,hotel_today()+1,'active')",[res,room]);
  await q("update hotel_operational_policies set housekeeping_inspection_required=true where key='default'");
  await q("update hotel_automation_settings set automatic_checkout_folio_enabled=true where key='default'");
  const preliminary=(await call('accounting_generate_document',['folio',res,null,randomUUID(),roleIds.front_desk]))[0].result;
  await call('front_desk_checkout',[res,roleIds.front_desk]);
  let state=(await q('select status,housekeeping from rooms where id=$1',[room]))[0];
  check('checkout marks physical room dirty',state.status==='dirty'&&state.housekeeping==='dirty');
  const task=(await q("select * from housekeeping_tasks where source_type='checkout' and source_id=$1",[res]))[0];
  check('checkout creates one linked pending turnover',task?.status==='pending'&&task.reservation_id===res);
  const checkoutKey=randomUUID();
  const checkout=(await call('front_desk_checkout_result',[res,roleIds.front_desk,checkoutKey]))[0].result;
  check('legacy checkout recovers the committed turnover and settled folio',
    checkout.housekeepingTaskId===task.id&&checkout.folioState==='settled');
  check('checkout issues a new checkout folio even when an identical in-stay statement exists',
    Boolean(checkout.checkoutFolioNumber)&&checkout.checkoutFolioNumber!==preliminary.documentNumber);
  const checkoutReplay=(await call('front_desk_checkout_result',[res,roleIds.front_desk,checkoutKey]))[0].result;
  assert.deepEqual(checkoutReplay,checkout);
  const manualAfterCheckout=(await call('accounting_generate_document',['folio',res,null,randomUUID(),roleIds.front_desk]))[0].result;
  check('a manual issue after checkout and lost acknowledgement reuse the same checkout document',
    manualAfterCheckout.documentNumber===checkout.checkoutFolioNumber
    && Number((await q("select count(*) n from financial_documents where reservation_id=$1 and snapshot->>'folioStage'='checkout'",[res]))[0].n)===1);
  await q('savepoint folio_gate_off');
  await q("update hotel_automation_settings set automatic_checkout_folio_enabled=false where key='default'");
  const gatedFolio=(await call('hotel_issue_settled_checkout_folio',[res,roleIds.front_desk]))[0].result;
  await q('rollback to savepoint folio_gate_off');
  check('automatic checkout folio issuance waits for the policy gate (default off)', gatedFolio===null);
  await rejected('front_desk_checkout_result',[res,roleIds.housekeeping,checkoutKey],'CHECKOUT_FORBIDDEN');
  await rejected('front_desk_checkout_result',['another-stay',roleIds.front_desk,checkoutKey],'IDEMPOTENCY_CONFLICT');
  await call('housekeeping_assign_task',[task.id,roleIds.housekeeping,'Isolated owner assignment',roleIds.owner]);
  check('Owner assignment records the chosen housekeeper on the task',
    (await q('select assigned_user_id from housekeeping_tasks where id=$1',[task.id]))[0].assigned_user_id===roleIds.housekeeping);
  await q('update user_accounts set active=false where id=$1',[other]);
  await rejected('housekeeping_assign_task',[task.id,other,'Inactive target',roleIds.owner],'INVALID_HOUSEKEEPING_ASSIGNEE');
  await q('update user_accounts set active=true where id=$1',[other]);
  await rejected('housekeeping_start_task',[task.id,other],'TASK_ASSIGNED_TO_ANOTHER_WORKER');
  // The room came back from a serious repair, so its next cleaning ends in a Manager inspection.
  await q('update rooms set manager_inspection_required=true where id=$1',[room]);
  await call('housekeeping_start_task',[task.id,roleIds.housekeeping]);
  state=(await q('select housekeeping from rooms where id=$1',[room]))[0];check('start updates room to cleaning',state.housekeeping==='cleaning');
  await rejected('housekeeping_inspect_task',[task.id,'passed',null,randomUUID(),roleIds.manager],'INSPECTION_ALREADY_RECORDED');
  await call('housekeeping_complete_task',[task.id,JSON.stringify(checklist),'Isolated completion',roleIds.housekeeping]);
  state=(await q('select housekeeping,public.room_is_sellable(id,hotel_today(),null) as sellable from rooms where id=$1',[room]))[0];
  // Same-day sale no longer waits for housekeeping (20261209050000); assignment and check-in still do.
  check('completed cleaning waits for inspection but stays sellable for same-day booking',state.housekeeping==='inspection'&&state.sellable===true);
  await rejected('housekeeping_inspect_task',[task.id,'passed',null,randomUUID(),roleIds.front_desk],'HOUSEKEEPING_INSPECTION_FORBIDDEN');
  await call('housekeeping_inspect_task',[task.id,'failed','Bathroom needs another clean',randomUUID(),roleIds.manager]);
  const reclean=(await q('select * from housekeeping_tasks where parent_task_id=$1',[task.id]))[0];
  check('failed inspection creates a pending child reclean',reclean?.status==='pending'&&reclean.task_type==='reclean');
  await call('housekeeping_start_task',[reclean.id,roleIds.housekeeping]);
  await call('housekeeping_complete_task',[reclean.id,JSON.stringify(checklist),'Reclean complete',roleIds.housekeeping]);
  await call('housekeeping_inspect_task',[reclean.id,'passed',null,randomUUID(),roleIds.manager]);
  state=(await q('select status,housekeeping,public.room_is_sellable(id,hotel_today(),null) as sellable from rooms where id=$1',[room]))[0];
  check('passed inspection makes room available clean and sellable',state.status==='available'&&state.housekeeping==='clean'&&state.sellable===true);
  const original=(await q('select inspection_status from housekeeping_tasks where id=$1',[task.id]))[0];check('reclean preserves original failed inspection history',original.inspection_status==='failed');
  await q("update rooms set status='occupied' where id=$1",[room]);
  const stayover=(await q("insert into housekeeping_tasks(room_id,room_number,task,task_type,status) values($1,$2,'Stayover test','stayover_cleaning','pending') returning id",[room,'HK-'+tag]))[0].id;
  await call('housekeeping_start_task',[stayover,roleIds.housekeeping]);
  await call('housekeeping_defer_task',[stayover,'Guest requested DND',roleIds.housekeeping]);
  const deferred=(await q('select status,deferred_reason from housekeeping_tasks where id=$1',[stayover]))[0];
  check('stayover DND deferral records reason',deferred.status==='deferred'&&deferred.deferred_reason==='Guest requested DND');
  // The clone is disposable, so commit these fixtures to make them visible to
  // a second real connection. Neither connection can reach the hosted database.
  await q('commit');
  const peer = await testDb.connect();
  try {
   const f = await hotelFixture(db,1);
   const target=f.rooms[0];
   await q("update rooms set status='dirty',housekeeping='dirty' where id=$1",[target.id]);
   await q('update rooms set manager_inspection_required=true where id=$1',[target.id]);
   const pending=[];
   for(let i=0;i<2;i++)pending.push((await q("insert into housekeeping_tasks(room_id,room_number,task,task_type,status) values($1,$2,'Race turnover','checkout_cleaning','pending') returning id",[target.id,target.number]))[0].id);
   const starts=await Promise.allSettled(pending.map((id,i)=>rpc(i?peer:db,'housekeeping_start_task',{p_task_id:id,p_staff_user_id:i?other:f.users.housekeeping})));
   check('competing room starts have exactly one winner',starts.filter(r=>r.status==='fulfilled').length===1);
   check('competing start fails explicitly',starts.some(r=>r.status==='rejected'&&r.reason.message.includes('TASK_ALREADY_STARTED')));
   const winner=(await q("select id,started_by from housekeeping_tasks where room_id=$1 and status='in_progress'",[target.id]))[0];
   const completeArgs={p_task_id:winner.id,p_checklist:checklist,p_notes:'Retry test',p_staff_user_id:winner.started_by};
   const finishes=await Promise.allSettled([rpc(db,'housekeeping_complete_task',completeArgs),rpc(peer,'housekeeping_complete_task',completeArgs)]);
   check('concurrent completion has one business effect',finishes.filter(r=>r.status==='fulfilled').length===1);
   await assert.rejects(rpc(db,'housekeeping_complete_task',completeArgs),/TASK_NOT_COMPLETABLE/);
   const inspectArgs={p_task_id:winner.id,p_result:'failed',p_reason:'Retry inspection',p_idempotency_key:randomUUID(),p_staff_user_id:f.users.manager};
   const inspections=await Promise.allSettled([rpc(db,'housekeeping_inspect_task',inspectArgs),rpc(peer,'housekeeping_inspect_task',inspectArgs)]);
   check('concurrent inspection replays the result and creates one reclean child',
     inspections.every(r=>r.status==='fulfilled')&&Number((await q('select count(*) n from housekeeping_tasks where parent_task_id=$1',[winner.id]))[0].n)===1);
   assert.deepEqual(inspections[0].value,inspections[1].value);
   assert.deepEqual(await rpc(db,'housekeeping_inspect_task',inspectArgs),inspections[0].value);

   const party=await hotelFixture(db,1);
   const booking=(await q("insert into reservations(guest_id,user_id,guest_name,room_type,check_in,check_out,status,total) values($1,$2,'Request test',$3,hotel_today()+60,hotel_today()+62,'confirmed',0) returning id",[party.guest,party.users.guest,party.type]))[0].id;
   const item=(await q("insert into inventory(name,category,unit,quantity) values('Isolated towel','Linen','piece',2) returning id"))[0].id;
   const request=(await q("insert into guest_requests(reservation_id,guest_id,request,department,request_type,approval_status,inventory_item_id) values($1,$2,'Extra towel','housekeeping','extra_towels','approved',$3) returning id",[booking,party.guest,item]))[0].id;
   check('unassigned guest request creates no invalid room task',(await q('select id from housekeeping_tasks where guest_request_id=$1',[request])).length===0);
   await rpc(db,'front_desk_assign_room',{p_reservation_id:booking,p_room_id:party.rooms[0].id,p_reason:'Isolated assignment',p_staff_user_id:party.users.front_desk});
   await q('select ensure_housekeeping_task_for_guest_request($1)',[request]);
   const tasks=await q('select id,room_id from housekeeping_tasks where guest_request_id=$1',[request]);
   check('later assignment and ensure retry create exactly one linked task',tasks.length===1&&tasks[0].room_id===party.rooms[0].id);
   await q("update rooms set housekeeping='inspection' where id=$1",[party.rooms[0].id]);
   await rpc(db,'housekeeping_start_task',{p_task_id:tasks[0].id,p_staff_user_id:party.users.housekeeping});
   check('starting a guest delivery leaves cleaning evidence alone',
     (await q('select housekeeping from rooms where id=$1',[party.rooms[0].id]))[0].housekeeping==='inspection');
   const fulfill={p_task_id:tasks[0].id,p_checklist:{},p_notes:'Stock race',p_staff_user_id:party.users.housekeeping};
   const fulfillment=await Promise.allSettled([rpc(db,'housekeeping_complete_task',fulfill),rpc(peer,'housekeeping_complete_task',fulfill)]);
   check('concurrent request completion succeeds once',fulfillment.filter(r=>r.status==='fulfilled').length===1);
   check('completion fulfills request and deducts once',(await q('select status from guest_requests where id=$1',[request]))[0].status==='completed'&&Number((await q('select quantity from inventory where id=$1',[item]))[0].quantity)===1);
   check('completion writes one attributed stock movement',(await q("select recorded_by from inventory_movements where source_type='guest_request' and source_id=$1",[request]))[0]?.recorded_by===party.users.housekeeping&&Number((await q("select count(*) n from inventory_movements where source_type='guest_request' and source_id=$1",[request]))[0].n)===1);
   check('delivering supplies leaves the room awaiting its real inspection',
     (await q('select housekeeping from rooms where id=$1',[party.rooms[0].id]))[0].housekeeping==='inspection'
     && (await q('select inspection_status from housekeeping_tasks where id=$1',[tasks[0].id]))[0].inspection_status==='not_required');
   await q('update inventory set quantity=0 where id=$1',[item]);
   const shortage=(await q("insert into guest_requests(reservation_id,guest_id,request,department,request_type,approval_status,inventory_item_id) values($1,$2,'Out of stock towel','housekeeping','extra_towels','approved',$3) returning id",[booking,party.guest,item]))[0].id;
   const shortageTasks=await q('select id,room_id from housekeeping_tasks where guest_request_id=$1',[shortage]);
   check('assigned-room requests create one linked task immediately',shortageTasks.length===1&&shortageTasks[0].room_id===party.rooms[0].id);
   await rpc(db,'housekeeping_start_task',{p_task_id:shortageTasks[0].id,p_staff_user_id:party.users.housekeeping});
   await assert.rejects(rpc(db,'housekeeping_complete_task',{...fulfill,p_task_id:shortageTasks[0].id}),/STOCK_INSUFFICIENT/);
   check('stock failure rolls back task, request and movement together',(await q('select status from housekeeping_tasks where id=$1',[shortageTasks[0].id]))[0].status==='in_progress'&&(await q('select status from guest_requests where id=$1',[shortage]))[0].status==='open'&&(await q('select id from inventory_movements where source_id=$1',[shortage])).length===0);

   const blocked=await hotelFixture(db,1);
   const blockedRoom=blocked.rooms[0];
   await q("update rooms set status='maintenance',housekeeping='dirty',manager_inspection_required=true where id=$1",[blockedRoom.id]);
   await q("insert into maintenance_orders(room_id,room_number,issue,priority,status,serviceability_impact) values($1,$2,'Blocked plumbing','normal','waiting_parts','blocked')",[blockedRoom.id,blockedRoom.number]);
   const blockedTask=(await q("insert into housekeeping_tasks(room_id,room_number,task,task_type,status) values($1,$2,'Cleanup test','maintenance_cleanup','pending') returning id",[blockedRoom.id,blockedRoom.number]))[0].id;
   await rpc(db,'housekeeping_start_task',{p_task_id:blockedTask,p_staff_user_id:blocked.users.housekeeping});
   await rpc(db,'housekeeping_complete_task',{p_task_id:blockedTask,p_checklist:checklist,p_notes:'Blocked test',p_staff_user_id:blocked.users.housekeeping});
   await assert.rejects(rpc(db,'housekeeping_inspect_task',{p_task_id:blockedTask,p_result:'passed',p_reason:null,p_idempotency_key:randomUUID(),p_staff_user_id:blocked.users.manager}),/ROOM_UNDER_MAINTENANCE/);
   check('inspection cannot release a Maintenance-blocked room',!(await q('select room_is_sellable($1,hotel_today(),null) sellable',[blockedRoom.id]))[0].sellable);
   check('waiting-parts restriction keeps the physical status under maintenance',
     (await q('select status from rooms where id=$1',[blockedRoom.id]))[0].status==='maintenance');

   const exception=await hotelFixture(db,1);
   const exceptionRoom=exception.rooms[0];
   await q("update rooms set status='occupied' where id=$1",[exceptionRoom.id]);
   const exceptionStay=(await q(`insert into reservations(guest_id,user_id,guest_name,room_id,room_number,room_type,check_in,check_out,status,total)
     values($1,$2,'Exception guest',$3,$4,$5,hotel_today()-1,hotel_today()+1,'checked_in',100) returning id`,
     [exception.guest,exception.users.guest,exceptionRoom.id,exceptionRoom.number,exception.type]))[0].id;
   await q("insert into invoices(reservation_id,guest_name,amount,paid,balance,status) values($1,'Exception guest',100,0,100,'unpaid')",[exceptionStay]);
   await q("insert into reservation_room_assignments(reservation_id,room_id,check_in,check_out,status) values($1,$2,hotel_today()-1,hotel_today()+1,'active')",[exceptionStay,exceptionRoom.id]);
   await q("insert into maintenance_orders(room_id,room_number,issue,priority,status,serviceability_impact) values($1,$2,'First restriction','normal','assigned','blocked'),($1,$2,'Second restriction','normal','deferred','out_of_service')",[exceptionRoom.id,exceptionRoom.number]);
   const unrelated=(await q("insert into housekeeping_tasks(room_id,room_number,task,task_type,status) values($1,$2,'Separate room task','room_preparation','pending') returning id",[exceptionRoom.id,exceptionRoom.number]))[0].id;
   const exceptionSnapshot=async()=>JSON.stringify({
     stay:(await q('select status from reservations where id=$1',[exceptionStay]))[0],
     assignments:await q('select id,status,room_id from reservation_room_assignments where reservation_id=$1 order by id',[exceptionStay]),
     room:(await q('select status,housekeeping,readiness_task_id from rooms where id=$1',[exceptionRoom.id]))[0],
     tasks:await q('select id,status from housekeeping_tasks where reservation_id=$1 order by id',[exceptionStay]),
     folio:(await q('select balance from invoices where reservation_id=$1',[exceptionStay]))[0],
     audits:(await q('select count(*)::int n from audit_logs where entity_id=$1',[exceptionStay]))[0].n,
   });
   const beforeRejection=await exceptionSnapshot();
   await assert.rejects(call('front_desk_checkout_result',[exceptionStay,exception.users.front_desk,randomUUID()]),/FOLIO_BALANCE_REQUIRED/);
   check('a rejected departure changes no stay, assignment, room, task, folio or audit record',
     await exceptionSnapshot()===beforeRejection);

   // Ordinary departure (no balance, no approval) with an active Maintenance restriction.
   const ordinary=await hotelFixture(db,1);
   const ordinaryRoom=ordinary.rooms[0];
   await q("update rooms set status='occupied' where id=$1",[ordinaryRoom.id]);
   const ordinaryStay=(await q(`insert into reservations(guest_id,user_id,guest_name,room_id,room_number,room_type,check_in,check_out,status,total)
     values($1,$2,'Ordinary restricted guest',$3,$4,$5,hotel_today()-1,hotel_today()+1,'checked_in',100) returning id`,
     [ordinary.guest,ordinary.users.guest,ordinaryRoom.id,ordinaryRoom.number,ordinary.type]))[0].id;
   await q("insert into invoices(reservation_id,guest_name,amount,paid,balance,status) values($1,'Ordinary restricted guest',100,100,0,'paid')",[ordinaryStay]);
   await q("insert into reservation_room_assignments(reservation_id,room_id,check_in,check_out,status) values($1,$2,hotel_today()-1,hotel_today()+1,'active')",[ordinaryStay,ordinaryRoom.id]);
   await q("insert into maintenance_orders(room_id,room_number,issue,priority,status,serviceability_impact) values($1,$2,'Ordinary restriction','normal','assigned','blocked')",[ordinaryRoom.id,ordinaryRoom.number]);
   const ordinaryDeparture=(await call('front_desk_checkout_result',[ordinaryStay,ordinary.users.front_desk,randomUUID()]))[0].result;
   check('an ordinary departure with an active restriction puts the room in maintenance and links one turnover that shows it',
     (await q('select status from rooms where id=$1',[ordinaryRoom.id]))[0].status==='maintenance'
     && ordinaryDeparture.maintenanceBlocked===true
     && (await q("select id from housekeeping_tasks where source_type='checkout' and source_id=$1 and status<>'cancelled'",[ordinaryStay])).length===1);

   // A stale approval (no recorded arrangement) is refused and leaves the stay, room, task, folio and audit unchanged.
   const stale=await hotelFixture(db,1);
   const staleRoom=stale.rooms[0];
   await q("update rooms set status='occupied' where id=$1",[staleRoom.id]);
   const staleStay=(await q(`insert into reservations(guest_id,user_id,guest_name,room_id,room_number,room_type,check_in,check_out,status,total)
     values($1,$2,'Stale approval guest',$3,$4,$5,hotel_today()-1,hotel_today()+1,'checked_in',100) returning id`,
     [stale.guest,stale.users.guest,staleRoom.id,staleRoom.number,stale.type]))[0].id;
   await q("insert into invoices(reservation_id,guest_name,amount,paid,balance,status) values($1,'Stale approval guest',100,0,100,'unpaid')",[staleStay]);
   await q("insert into reservation_room_assignments(reservation_id,room_id,check_in,check_out,status) values($1,$2,hotel_today()-1,hotel_today()+1,'active')",[staleStay,staleRoom.id]);
   const staleApproval=(await q(`insert into manager_approval_requests(
     request_type,related_entity_type,related_entity_id,reservation_id,department,severity,reason,requested_action,
     status,execution_status,requested_by,reviewed_by,reviewed_at)
     values('checkout_exception','reservation',$1,$1,'front_desk','normal','Stale arrangement test',
       '{"arrangement":"  "}','approved','awaiting_execution',$2,$3,now()) returning id`,
     [staleStay,stale.users.front_desk,stale.users.manager]))[0].id;
   const staleSnapshot=async()=>JSON.stringify({
     stay:(await q('select status from reservations where id=$1',[staleStay]))[0],
     assignments:await q('select id,status from reservation_room_assignments where reservation_id=$1 order by id',[staleStay]),
     room:(await q('select status,housekeeping,readiness_task_id from rooms where id=$1',[staleRoom.id]))[0],
     tasks:await q('select id,status from housekeeping_tasks where reservation_id=$1 order by id',[staleStay]),
     folio:(await q('select balance from invoices where reservation_id=$1',[staleStay]))[0],
     approval:(await q('select status,execution_status from manager_approval_requests where id=$1',[staleApproval]))[0],
     audits:(await q('select count(*)::int n from audit_logs where entity_id=$1',[staleStay]))[0].n,
   });
   const beforeStale=await staleSnapshot();
   await assert.rejects(rpc(db,'front_desk_execute_manager_approval',{p_approval_id:staleApproval,p_room_id:null,p_staff_user_id:stale.users.front_desk}),/APPROVAL_STALE/);
   check('a stale departure approval is refused and changes no stay, assignment, room, task, folio, approval or audit record',
     await staleSnapshot()===beforeStale);

   // Two simultaneous ordinary departures with different keys: one departure, one turnover, one audit entry.
   const twin=await hotelFixture(db,1);
   const twinRoom=twin.rooms[0];
   await q("update rooms set status='occupied' where id=$1",[twinRoom.id]);
   const twinStay=(await q(`insert into reservations(guest_id,user_id,guest_name,room_id,room_number,room_type,check_in,check_out,status,total)
     values($1,$2,'Concurrent departure guest',$3,$4,$5,hotel_today()-1,hotel_today()+1,'checked_in',100) returning id`,
     [twin.guest,twin.users.guest,twinRoom.id,twinRoom.number,twin.type]))[0].id;
   await q("insert into invoices(reservation_id,guest_name,amount,paid,balance,status) values($1,'Concurrent departure guest',100,100,0,'paid')",[twinStay]);
   await q("insert into reservation_room_assignments(reservation_id,room_id,check_in,check_out,status) values($1,$2,hotel_today()-1,hotel_today()+1,'active')",[twinStay,twinRoom.id]);
   const twinDepartures=await Promise.allSettled([db,peer].map(client=>rpc(client,'front_desk_checkout_result',
     {p_reservation_id:twinStay,p_staff_user_id:twin.users.front_desk,p_key:randomUUID()})));
   const twinTurnovers=await q("select id from housekeeping_tasks where source_type='checkout' and source_id=$1 and status<>'cancelled'",[twinStay]);
   const twinAudits=(await q("select count(*)::int n from audit_logs where entity_type='reservation' and entity_id=$1 and action='reservation_checkout'",[twinStay]))[0].n;
   check('two simultaneous ordinary departures with different keys leave one departure, one turnover and one audit entry',
     twinDepartures.every(r=>r.status==='fulfilled')
     && new Set(twinDepartures.map(r=>r.value[0].front_desk_checkout_result.housekeepingTaskId)).size===1
     && twinTurnovers.length===1 && twinAudits===1);
   const approval=(await q(`insert into manager_approval_requests(
     request_type,related_entity_type,related_entity_id,reservation_id,department,severity,reason,requested_action,
     status,execution_status,requested_by,reviewed_by,reviewed_at)
     values('checkout_exception','reservation',$1,$1,'front_desk','normal','Test balance arrangement',
       '{"arrangement":"Balance payable tomorrow"}','approved','awaiting_execution',$2,$3,now()) returning id`,
     [exceptionStay,exception.users.front_desk,exception.users.manager]))[0].id;
   const executeArgs={p_approval_id:approval,p_room_id:null,p_staff_user_id:exception.users.front_desk};
   const executions=await Promise.all([
     rpc(db,'front_desk_execute_manager_approval',executeArgs),
     rpc(peer,'front_desk_execute_manager_approval',executeArgs),
   ]);
   assert.deepEqual(executions[0],executions[1]);
   const departure=executions[0][0].front_desk_execute_manager_approval.departure;
   const turnovers=await q("select id from housekeeping_tasks where task_type='checkout_cleaning' and reservation_id=$1",[exceptionStay]);
   check('concurrent exception checkout returns one linked turnover and the outstanding folio',
     turnovers.length===1&&turnovers[0].id===departure.housekeepingTaskId&&departure.folioState==='outstanding'&&Number(departure.balance)===100);
   check('an outstanding departure does not issue the final folio',
     departure.checkoutFolioNumber===null && (await q("select id from financial_documents where reservation_id=$1",[exceptionStay])).length===0);
   check('the turnover records the manager approval that authorized the departure',
     (await q('select checkout_approval_id from housekeeping_tasks where id=$1',[departure.housekeepingTaskId]))[0].checkout_approval_id===approval);
   check('exception checkout keeps the unrelated work, balance, and maintenance restriction',
     (await q('select status from housekeeping_tasks where id=$1',[unrelated]))[0].status==='pending'
     && Number((await q('select balance from invoices where reservation_id=$1',[exceptionStay]))[0].balance)===100
     && (await q('select status from rooms where id=$1',[exceptionRoom.id]))[0].status==='maintenance');
   await q("update maintenance_orders set status='resolved' where room_id=$1 and issue='First restriction'",[exceptionRoom.id]);
   await q('select maintenance_restore_room_state($1)',[exceptionRoom.id]);
   check('resolving one work order keeps the other restriction active',
     (await q('select status from rooms where id=$1',[exceptionRoom.id]))[0].status==='maintenance');
   const cleaner=exception.users.housekeeping, manager=exception.users.manager;
   await q('update rooms set manager_inspection_required=true where id=$1',[exceptionRoom.id]);
   await call('housekeeping_start_task',[departure.housekeepingTaskId,cleaner]);
   await call('housekeeping_complete_task',[departure.housekeepingTaskId,JSON.stringify(checklist),null,cleaner]);
   await call('housekeeping_start_task',[unrelated,cleaner]);
   await call('housekeeping_complete_task',[unrelated,JSON.stringify(checklist),null,cleaner]);
   await assert.rejects(call('housekeeping_inspect_task',[departure.housekeepingTaskId,'passed',null,randomUUID(),manager]),/INSPECTION_ALREADY_RECORDED/);
   await assert.rejects(call('housekeeping_inspect_task',[unrelated,'passed',null,randomUUID(),manager]),/ROOM_UNDER_MAINTENANCE/);
   check('neither old cleaning nor a blocked room can pass inspection',
     (await q('select status from rooms where id=$1',[exceptionRoom.id]))[0].status==='maintenance');
   const tender={p_reservation_id:exceptionStay,p_amount:100,p_method:'card',
     p_reference:'CHECKOUT-'+exception.tag,p_idempotency_key:randomUUID(),
     p_staff_user_id:exception.users.front_desk,p_allow_overpayment:false};
   await assert.rejects(rpc(db,'hms_collect_payment',{
     ...tender,p_amount:101,p_staff_user_id:exception.users.owner,p_allow_overpayment:true,
   }),/PAYMENT_EXCEEDS_BALANCE/);
   const partial=(await rpc(db,'hms_collect_payment',{...tender,p_amount:40,p_reference:tender.p_reference+'-PART'}))[0].hms_collect_payment;
   check('a partial post-departure payment issues a receipt and leaves the final folio pending',
     Number(partial.balance)===60 && Boolean(partial.receipt.documentNumber) && !partial.checkoutFolioNumber);
   const outstanding=(await call('accounting_generate_document',['folio',exceptionStay,null,randomUUID(),exception.users.front_desk]))[0].result;
   check('a manually issued unpaid statement is identified as outstanding rather than a final checkout folio',
     outstanding.snapshot.folioStage==='outstanding' && Number(outstanding.snapshot.balance)===60);
   const finalTender={...tender,p_amount:60,p_idempotency_key:randomUUID()};
   const [settlement]=await Promise.all([
     rpc(db,'hms_collect_payment',finalTender),
     rpc(peer,'accounting_generate_document',{
       p_document_type:'folio',p_reservation_id:exceptionStay,p_payment_id:null,
       p_idempotency_key:randomUUID(),p_staff_user_id:exception.users.front_desk,
     }),
   ]);
   assert.deepEqual(await rpc(db,'hms_collect_payment',finalTender),settlement);
   check('approved departure balance issues one checkout folio upon final settlement',
     Number(settlement[0].hms_collect_payment.balance)===0
     && Boolean(settlement[0].hms_collect_payment.checkoutFolioNumber)
     && Number((await q("select count(*) n from payments where reservation_id=$1",[exceptionStay]))[0].n)===2
     && Number((await q("select count(*) n from financial_documents where reservation_id=$1 and document_type='receipt'",[exceptionStay]))[0].n)===2
     && Number((await q("select count(*) n from financial_documents where reservation_id=$1 and snapshot->>'folioStage'='checkout'",[exceptionStay]))[0].n)===1);
   await assert.rejects(rpc(db,'hms_collect_payment',{...tender,p_idempotency_key:randomUUID()}),/RESERVATION_NOT_PAYMENT_READY/);
   await assert.rejects(rpc(db,'hms_collect_payment',{
     ...tender,p_reservation_id:res,p_staff_user_id:roleIds.front_desk,p_idempotency_key:randomUUID(),
   }),/RESERVATION_NOT_PAYMENT_READY/);

   const retryFixture=await hotelFixture(db,1);
   const retryRoom=retryFixture.rooms[0];
   await q("update rooms set status='occupied' where id=$1",[retryRoom.id]);
   const retryStay=(await q(`insert into reservations(guest_id,user_id,guest_name,room_id,room_number,room_type,check_in,check_out,status,total)
     values($1,$2,'Retry guest',$3,$4,$5,hotel_today()-1,hotel_today()+1,'checked_in',0) returning id`,
     [retryFixture.guest,retryFixture.users.guest,retryRoom.id,retryRoom.number,retryFixture.type]))[0].id;
   await q("insert into invoices(reservation_id,guest_name,amount,paid,balance,status) values($1,'Retry guest',0,0,0,'unpaid')",[retryStay]);
   await q("insert into reservation_room_assignments(reservation_id,room_id,check_in,check_out,status) values($1,$2,hotel_today()-1,hotel_today()+1,'active')",[retryStay,retryRoom.id]);
   await q(`create function pg_temp.fail_checkout_folio() returns trigger language plpgsql as $$
     begin
       if new.document_type='folio' then raise exception 'Synthetic document failure'; end if;
       return new;
     end $$;
     create trigger fail_checkout_folio before insert on financial_documents
     for each row execute function pg_temp.fail_checkout_folio()`);
   try {
    const failure=(await call('front_desk_checkout_result',[retryStay,retryFixture.users.front_desk,randomUUID()]))[0].result;
    check('a document failure leaves departure and linked turnover committed',
      failure.status==='checked_out' && Boolean(failure.housekeepingTaskId) && failure.checkoutFolioNumber===null);
    check('the failure produces a restricted audit record',
      (await q("select id from audit_logs where action='checkout_folio_issuance_failed' and entity_id=$1",[retryStay])).length===1);
   } finally {
    await q("drop trigger fail_checkout_folio on financial_documents");
   }
   const recovered=(await call('accounting_generate_document',['folio',retryStay,null,randomUUID(),retryFixture.users.front_desk]))[0].result;
   check('Front Desk can recover the folio from the existing issuance path',
     recovered.snapshot.folioStage==='checkout' && Boolean(recovered.documentNumber));
   // Legacy departure: recorded checkout, no active turnover, vacant room.
   // Earlier steps committed, so this fixture runs in its own rolled-back transaction.
   await q('begin');
   const legacyRoom=(await q("insert into rooms(number,floor,type,rate,status,housekeeping) values($1,1,$2,100,'available','clean') returning id",['LEG-'+tag,type]))[0].id;
   const legacy=(await q("insert into reservations(guest_id,user_id,guest_name,room_id,room_number,room_type,check_in,check_out,status,total,checked_out_at) values($1,$2,'Test guest',$3,$4,$5,hotel_today()-2,hotel_today()-1,'checked_out',0,now()) returning id",[guest,roleIds.guest,legacyRoom,'LEG-'+tag,type]))[0].id;
   await q("insert into audit_logs(user_id,action,entity_type,entity_id,before_data,after_data) values($1,'reservation_checkout','reservation',$2,'{}'::jsonb,'{\"folioState\":\"settled\"}'::jsonb)",[roleIds.front_desk,legacy]);
   await rejected('front_desk_recover_departure_turnover',[legacy,roleIds.housekeeping],'HOTEL_FORBIDDEN');
   await q('savepoint legacy_occupied');
   await q("insert into reservations(guest_id,user_id,guest_name,room_id,room_number,room_type,check_in,check_out,status,total) values($1,$2,'Occupant',$3,$4,$5,hotel_today()-1,hotel_today()+1,'checked_in',0)",[guest,roleIds.guest,legacyRoom,'LEG-'+tag,type]);
   await rejected('front_desk_recover_departure_turnover',[legacy,roleIds.front_desk],'ROOM_IN_USE');
   await q('rollback to savepoint legacy_occupied');
   // Audit history is immutable, so an unrecorded departure is a separate checked-out stay with no audit row.
   const unrecorded=(await q("insert into reservations(guest_id,user_id,guest_name,room_id,room_number,room_type,check_in,check_out,status,total,checked_out_at) values($1,$2,'Test guest',$3,$4,$5,hotel_today()-3,hotel_today()-2,'checked_out',0,now()) returning id",[guest,roleIds.guest,legacyRoom,'LEG-'+tag,type]))[0].id;
   await rejected('front_desk_recover_departure_turnover',[unrecorded,roleIds.front_desk],'DEPARTURE_NOT_RECORDED');
   const recovery=(await call('front_desk_recover_departure_turnover',[legacy,roleIds.front_desk]))[0].result;
   const legacyTasks=await q("select id,status,checkout_approval_id from housekeeping_tasks where source_type='checkout' and source_id=$1 and task_type='checkout_cleaning' and status<>'cancelled'",[legacy]);
   const legacyRoomState=(await q('select status,housekeeping,readiness_task_id from rooms where id=$1',[legacyRoom]))[0];
   check('Front Desk recovers a recorded departure with one linked pending turnover and a dirty room',
     recovery.created===true && legacyTasks.length===1 && legacyTasks[0].id===recovery.housekeepingTaskId && legacyTasks[0].status==='pending'
     && legacyRoomState.status==='dirty' && legacyRoomState.housekeeping==='dirty' && legacyRoomState.readiness_task_id===legacyTasks[0].id);
   const recoveryReplay=(await call('front_desk_recover_departure_turnover',[legacy,roleIds.front_desk]))[0].result;
   check('a recovery replay returns the same turnover and creates no second one',
     recoveryReplay.created===false && recoveryReplay.housekeepingTaskId===recovery.housekeepingTaskId
     && Number((await q("select count(*) n from housekeeping_tasks where source_type='checkout' and source_id=$1 and task_type='checkout_cleaning' and status<>'cancelled'",[legacy]))[0].n)===1);
   check('recovery keeps the departed stay checked out and records one audit entry',
     (await q('select status from reservations where id=$1',[legacy]))[0].status==='checked_out'
     && Number((await q("select count(*) n from audit_logs where action='checkout_turnover_recovered' and entity_id=$1",[legacy]))[0].n)===1);
   await q('rollback');
  } finally { await peer.end(); }
  console.log(JSON.stringify({checksPassed:checks,scope:'Real isolated PostgreSQL functions; owned database clone discarded; hosted database untouched'}));
 }finally{await q('rollback');await testDb.close();}
})().catch(err=>{console.error(err.message);process.exitCode=1;});
