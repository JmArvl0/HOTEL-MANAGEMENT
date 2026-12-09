-- Remove the half-built pre-arrival ID review queue (local; not applied to any
-- database yet). No application path uploads guest ID documents: the staff
-- review route and component are removed in the same change, and nothing
-- else reads guest_id_documents (express_qr_self_check_in reads only
-- reservations.identity_status). In-person identity verification at check-in
-- (verify_guest_identity, the front-desk identity route and
-- reservations.identity_status) is unchanged.
--
-- The private storage bucket 'guest-ids' is intentionally kept: a migration
-- cannot safely delete storage objects, and any stored files need a separate
-- reviewed cleanup.
begin;

drop trigger if exists hms_id_upload on public.guest_id_documents;
drop function if exists public.hms_verify_uploaded_id(uuid,text,uuid);
drop function if exists public.hms_id_upload_guard();
drop table if exists public.guest_id_documents;

commit;
