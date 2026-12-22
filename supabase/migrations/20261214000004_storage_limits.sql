-- Storage hardening from the 2026-12-10 security audit.

-- 1. Avatars: the public bucket accepted any file name inside the user's folder, so it could
--    host unlimited public images. The app only ever writes <uid>/avatar.jpg (Profile.tsx).
--    Delete stays folder-wide so older avatar files can still be cleaned up.
drop policy if exists "Upload own avatar" on storage.objects;
create policy "Upload own avatar" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and name = (auth.uid())::text || '/avatar.jpg');

drop policy if exists "Update own avatar" on storage.objects;
create policy "Update own avatar" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and name = (auth.uid())::text || '/avatar.jpg')
  with check (bucket_id = 'avatars' and name = (auth.uid())::text || '/avatar.jpg');

-- 2. Attachments: 10 MB per file but no total, so one user could fill the project's storage.
--    New uploads are refused once the caller's files add up to 200 MB. The new file's own
--    size is not checked, so a user can end at most one file (10 MB) over the limit.
create or replace function public.attachment_storage_used()
returns bigint
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce(sum((o.metadata->>'size')::bigint), 0)
  from storage.objects o
  where o.bucket_id = 'attachments'
    and (storage.foldername(o.name))[1] = (auth.uid())::text;
$function$;

revoke execute on function public.attachment_storage_used() from public, anon;
grant execute on function public.attachment_storage_used() to authenticated;

drop policy if exists "Upload own attachments" on storage.objects;
create policy "Upload own attachments" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'attachments'
    and (storage.foldername(name))[1] = (auth.uid())::text
    and public.attachment_storage_used() < 200 * 1024 * 1024
  );
