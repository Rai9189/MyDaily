-- Deleting a category cascades to its subcategories (categories.parent_id ON DELETE CASCADE).
-- The purge only checked the category itself, so:
--   * a subcategory still used by a transaction, task or note made the RESTRICT foreign key
--     fail, which aborted the whole purge for every user, every day;
--   * a subcategory that was not in Trash, or not yet expired, was deleted with its parent.
-- A category is now purged only when every category in its subtree has been in Trash for
-- 30 days and none of them is used. Any other category waits for a later run.
create or replace function public.hard_delete_expired_trash()
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  delete from transactions where deleted_at < now() - interval '30 days';
  delete from tasks        where deleted_at < now() - interval '30 days';
  delete from notes        where deleted_at < now() - interval '30 days';

  -- UNION, not UNION ALL, so a parent_id cycle cannot loop forever.
  with recursive subtree(root, id) as (
    select id, id from categories where deleted_at < now() - interval '30 days'
    union
    select s.root, c.id from categories c join subtree s on c.parent_id = s.id
  )
  delete from categories c
  where c.deleted_at < now() - interval '30 days'
    and not exists (
      select 1
      from subtree s
      join categories d on d.id = s.id
      where s.root = c.id
        and (d.deleted_at is null
             or d.deleted_at >= now() - interval '30 days'
             or exists (select 1 from transactions t where t.category_id = d.id)
             or exists (select 1 from tasks t where t.category_id = d.id)
             or exists (select 1 from notes n where n.category_id = d.id))
    );

  delete from accounts     where deleted_at < now() - interval '30 days';
end;
$function$;

revoke execute on function public.hard_delete_expired_trash() from public, anon, authenticated;
