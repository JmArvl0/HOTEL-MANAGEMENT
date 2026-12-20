-- Task 37: remove the database functions behind the retired purchase-order and
-- equipment-register routes. Supply Chain now owns new purchase orders and
-- Facilities owns the equipment register; the Hotel routes that called these
-- functions answered 410 and are deleted in the same change.
--
-- Kept on purpose: receiving and cancelling existing Hotel orders
-- (inventory_receive_purchase_order, cancel_purchase_order), recording service on
-- a linked work order (record_linked_asset_service and the
-- maintenance_record_asset_service it calls), and every table, so history stays.
begin;

do $$
declare fn regprocedure;
begin
  for fn in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'submit_purchase_order',
      'review_purchase_order_approval',
      'maintenance_register_asset',
      'maintenance_update_asset',
      'maintenance_deactivate_asset',
      'maintenance_apply_asset_change',
      'create_asset_work'
    )
  loop
    execute format('drop function %s', fn);
  end loop;
end $$;

commit;
