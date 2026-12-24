-- Housekeeping can report a problem in any room or another place, such as the lobby.
--
-- Until now Housekeeping could only report from one of its own tasks
-- (housekeeping_report_maintenance, unchanged). This adds the role to the general report.
-- The rest of the function is the same as before: a high, urgent or critical report still
-- blocks a room at once, and a report without a room never blocks one.
--
-- No row changes.
begin;

create or replace function public.maintenance_create_work_order(p_room_id text,p_target_type text,p_target_label text,p_category text,p_description text,p_priority text,p_reservation_id text,p_guest_request_id uuid,p_source_type text,p_source_id text,p_idempotency_key uuid,p_staff_user_id uuid)
returns text language plpgsql security definer set search_path=public as $$
declare actor text;room rooms%rowtype;order_id text;begin
 select role into actor from user_accounts where id=p_staff_user_id and active;
 if actor is null or actor not in('front_desk','housekeeping','maintenance')then raise exception'MAINTENANCE_REPORT_FORBIDDEN';end if;
 if nullif(trim(p_description),'')is null or p_priority not in('low','normal','high','urgent','critical')or coalesce(p_target_type,'room')not in('room','equipment','facility')then raise exception'INVALID_MAINTENANCE_REPORT';end if;
 if p_room_id is not null then select * into room from rooms where id=p_room_id or number=p_room_id limit 1;if not found then raise exception'ROOM_NOT_FOUND';end if;end if;
 if p_guest_request_id is not null and not exists(select 1 from guest_requests where id=p_guest_request_id and department='maintenance')then raise exception'INVALID_GUEST_REQUEST';end if;
 insert into maintenance_orders(room_id,room_number,reservation_id,guest_request_id,target_type,target_label,issue,category,priority,status,serviceability_impact,reported_by,source_type,source_id,idempotency_key)
 values(room.id,room.number,p_reservation_id,p_guest_request_id,coalesce(p_target_type,'room'),coalesce(nullif(trim(p_target_label),''),room.number),trim(p_description),nullif(trim(p_category),''),p_priority,'open','serviceable',p_staff_user_id,coalesce(nullif(trim(p_source_type),''),'manual'),nullif(trim(p_source_id),''),p_idempotency_key)returning id into order_id;
 insert into maintenance_order_events(order_id,event_type,to_status,note,actor_user_id,metadata)values(order_id,'reported','open',trim(p_description),p_staff_user_id,jsonb_build_object('sourceType',coalesce(p_source_type,'manual'),'roomId',room.id));
 insert into audit_logs(user_id,action,entity_type,entity_id,after_data)values(p_staff_user_id,'maintenance_create_work_order','maintenance_order',order_id,jsonb_build_object('roomId',room.id,'priority',p_priority,'sourceType',coalesce(p_source_type,'manual')));
 return order_id;
exception when unique_violation then
 select id into order_id from maintenance_orders where idempotency_key=p_idempotency_key or(p_guest_request_id is not null and guest_request_id=p_guest_request_id)or(p_source_id is not null and source_type=p_source_type and source_id=p_source_id)limit 1;
 if order_id is null then raise;end if;return order_id;
end$$;
revoke all on function public.maintenance_create_work_order(text,text,text,text,text,text,text,uuid,text,text,uuid,uuid) from public, anon, authenticated;
grant execute on function public.maintenance_create_work_order(text,text,text,text,text,text,text,uuid,text,text,uuid,uuid) to service_role;

commit;
