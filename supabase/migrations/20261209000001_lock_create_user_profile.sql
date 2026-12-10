-- create_user_profile is SECURITY DEFINER and callable by any signed-in user, but it trusted the
-- user_id and user_email arguments. A user could create the profile row of another account that
-- had none yet, with a made-up name and email, and the owner's own call would then do nothing.
-- Now a caller can only create their own profile, and the email comes from auth.users.
-- The signature is unchanged so the app keeps working; user_email is ignored.
create or replace function public.create_user_profile(user_id uuid, user_name text, user_email text)
returns void
language plpgsql
security definer
set search_path = public
as $function$
begin
  if user_id is distinct from auth.uid() then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  insert into public.users (id, name, email, pin_type, pin_hash)
  select au.id, user_name, au.email, 'numeric', null
  from auth.users au
  where au.id = user_id
  on conflict (id) do nothing;
end;
$function$;
