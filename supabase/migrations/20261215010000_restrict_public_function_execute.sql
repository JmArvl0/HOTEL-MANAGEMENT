-- Historical trigger functions and the catalog helper retained the default
-- PUBLIC EXECUTE privilege. Keep the fix independent of the read-only report.
begin;

revoke all on function public.award_loyalty_on_checkout() from public, anon, authenticated;
grant execute on function public.award_loyalty_on_checkout() to service_role;

revoke all on function public.booking_require_payable_hold() from public, anon, authenticated;
grant execute on function public.booking_require_payable_hold() to service_role;

revoke all on function public.catalog_photo_key(text) from public, anon, authenticated;
grant execute on function public.catalog_photo_key(text) to service_role;

revoke all on function public.guard_asset_service_work() from public, anon, authenticated;
grant execute on function public.guard_asset_service_work() to service_role;

revoke all on function public.guard_withdrawn_request_work() from public, anon, authenticated;
grant execute on function public.guard_withdrawn_request_work() to service_role;

revoke all on function public.increment_guest_request_version() from public, anon, authenticated;
grant execute on function public.increment_guest_request_version() to service_role;

revoke all on function public.protect_loyalty_ledger() from public, anon, authenticated;
grant execute on function public.protect_loyalty_ledger() to service_role;

revoke all on function public.protect_received_po() from public, anon, authenticated;
grant execute on function public.protect_received_po() to service_role;

revoke all on function public.require_open_cash_drawer() from public, anon, authenticated;
grant execute on function public.require_open_cash_drawer() to service_role;

revoke all on function public.require_positive_online_deposit() from public, anon, authenticated;
grant execute on function public.require_positive_online_deposit() to service_role;

commit;
