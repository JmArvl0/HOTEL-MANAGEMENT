begin;

-- The December 9 migration dropped guest_id_documents but retained the bucket.
-- Only restore links verified against historical records. Never infer a stay
-- from a filename, user-supplied metadata or the date an object was uploaded.
create table public.legacy_guest_id_media (
  id uuid primary key default gen_random_uuid(),
  reservation_id text not null references public.reservations(id),
  storage_path text unique check (length(trim(storage_path)) > 0)
);
alter table public.legacy_guest_id_media enable row level security;
revoke all on public.legacy_guest_id_media from public, anon, authenticated;
grant select, insert on public.legacy_guest_id_media to service_role;

-- Storage HTTP calls cannot participate in the database transaction. Retain
-- the path only until Storage acknowledges deletion, including across retries.
create table public.identity_media_deletions (
  id uuid primary key default gen_random_uuid(),
  storage_bucket text not null check (storage_bucket in ('recovery-selfies', 'guest-ids')),
  storage_path text not null,
  unique (storage_bucket, storage_path)
);
alter table public.identity_media_deletions enable row level security;
revoke all on public.identity_media_deletions from public, anon, authenticated;
grant select, delete on public.identity_media_deletions to service_role;

create function public.purge_expired_identity_media(p_dry_run boolean default true)
returns table (deletion_id uuid, bucket text, path text)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  cutoff constant timestamptz := now() - interval '30 days';
  item record;
  batch_size constant integer := 100;
  pending integer;
begin
  if p_dry_run is false then
    perform pg_advisory_xact_lock(hashtextextended('purge-expired-identity-media', 0));
  end if;

  return query select d.id, d.storage_bucket, d.storage_path
    from public.identity_media_deletions d order by d.id limit batch_size;
  get diagnostics pending = row_count;

  for item in
    -- If a path is shared, every reference must be old enough.
    select 'recovery-selfies' as media_bucket, l.selfie_url as media_path,
           min(l.id::text) as source_id
    from public.password_reset_logs l
    left join public.account_recovery_tokens t on t.id = l.token_id
    where l.selfie_url like 'recovery-selfies/_%'
    group by l.selfie_url
    having bool_and(coalesce(case when l.status = 'completed' then l.completed_at
                                  else t.expires_at end, 'infinity'::timestamptz) < cutoff)
    union all
    select 'guest-ids', m.storage_path, m.id::text
    from public.legacy_guest_id_media m
    join public.reservations r on r.id = m.reservation_id
    where m.storage_path is not null and r.status = 'checked_out' and r.checked_out_at < cutoff
    order by 1, 2
    limit (batch_size - pending)
  loop
    bucket := item.media_bucket;
    path := item.media_path;
    deletion_id := null;
    if p_dry_run is false then
      if bucket = 'recovery-selfies' then
        update public.password_reset_logs set selfie_url = null where selfie_url = item.media_path;
      else
        update public.legacy_guest_id_media set storage_path = null where id = item.source_id::uuid;
      end if;
      insert into public.identity_media_deletions(storage_bucket, storage_path)
        values (bucket, path) returning id into deletion_id;
      insert into public.audit_logs(action, entity_type, entity_id, after_data)
        values ('identity_media_purge_queued', bucket, item.source_id,
                jsonb_build_object('deletionId', deletion_id));
    end if;
    return next;
  end loop;
end $$;

revoke all on function public.purge_expired_identity_media(boolean) from public, anon, authenticated;
grant execute on function public.purge_expired_identity_media(boolean) to service_role;
notify pgrst, 'reload schema';
commit;
