-- RLS only checks that a row belongs to its writer, not the categories and accounts it
-- points to. Transactions already have enforce_transaction_ownership(); these triggers do
-- the same for notes, tasks, categories.parent_id and transaction_templates. Without them a
-- user who knows another user's category id could:
--   * set it as the parent of their own category, so the owner's purge cascades into it;
--   * use it in a note or task, so its RESTRICT foreign key keeps it out of the purge.

-- Stop before adding the triggers if existing rows already break the rule.
do $$
declare
  bad bigint;
begin
  select
      (select count(*) from notes x join categories c on c.id in (x.category_id, x.subcategory_id) where c.user_id <> x.user_id)
    + (select count(*) from tasks x join categories c on c.id in (x.category_id, x.subcategory_id) where c.user_id <> x.user_id)
    + (select count(*) from categories x join categories c on c.id = x.parent_id where c.user_id <> x.user_id)
    + (select count(*) from categories where parent_id = id)
    + (select count(*) from transaction_templates x join categories c on c.id in (x.category_id, x.subcategory_id) where c.user_id <> x.user_id)
    + (select count(*) from transaction_templates x join accounts a on a.id = x.account_id where a.user_id <> x.user_id)
  into bad;
  if bad > 0 then
    raise exception '% existing row(s) point to another user''s category or account; fix them first', bad;
  end if;
end;
$$;

-- notes and tasks: category_id, subcategory_id
create or replace function public.enforce_item_category_ownership()
returns trigger
language plpgsql
as $function$
begin
  if not exists (select 1 from categories where id = new.category_id and user_id = new.user_id) then
    raise exception 'Category does not belong to this user';
  end if;
  if new.subcategory_id is not null
     and not exists (select 1 from categories where id = new.subcategory_id and user_id = new.user_id) then
    raise exception 'Subcategory does not belong to this user';
  end if;
  return new;
end;
$function$;

drop trigger if exists trigger_enforce_note_ownership on public.notes;
create trigger trigger_enforce_note_ownership
  before insert or update of user_id, category_id, subcategory_id on public.notes
  for each row execute function public.enforce_item_category_ownership();

drop trigger if exists trigger_enforce_task_ownership on public.tasks;
create trigger trigger_enforce_task_ownership
  before insert or update of user_id, category_id, subcategory_id on public.tasks
  for each row execute function public.enforce_item_category_ownership();

-- categories: parent_id
create or replace function public.enforce_category_parent_ownership()
returns trigger
language plpgsql
as $function$
begin
  if new.parent_id is not null then
    if new.parent_id = new.id then
      raise exception 'A category cannot be its own parent';
    end if;
    if not exists (select 1 from categories where id = new.parent_id and user_id = new.user_id) then
      raise exception 'Parent category does not belong to this user';
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists trigger_enforce_category_parent_ownership on public.categories;
create trigger trigger_enforce_category_parent_ownership
  before insert or update of user_id, parent_id on public.categories
  for each row execute function public.enforce_category_parent_ownership();

-- transaction_templates: account_id, category_id, subcategory_id (all nullable)
create or replace function public.enforce_template_ownership()
returns trigger
language plpgsql
as $function$
begin
  if new.account_id is not null
     and not exists (select 1 from accounts where id = new.account_id and user_id = new.user_id) then
    raise exception 'Account does not belong to this user';
  end if;
  if new.category_id is not null
     and not exists (select 1 from categories where id = new.category_id and user_id = new.user_id) then
    raise exception 'Category does not belong to this user';
  end if;
  if new.subcategory_id is not null
     and not exists (select 1 from categories where id = new.subcategory_id and user_id = new.user_id) then
    raise exception 'Subcategory does not belong to this user';
  end if;
  return new;
end;
$function$;

drop trigger if exists trigger_enforce_template_ownership on public.transaction_templates;
create trigger trigger_enforce_template_ownership
  before insert or update of user_id, account_id, category_id, subcategory_id on public.transaction_templates
  for each row execute function public.enforce_template_ownership();
