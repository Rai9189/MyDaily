-- A signed-in user could delete their own public.users row. create_user_profile then
-- recreated it without a PIN, and set_pin accepts a new PIN when none is stored, so anyone
-- holding a session but not the PIN could get past the PIN lock. The delete also cascaded
-- into attachments, templates, reminder settings, push subscriptions and activity logs.
-- The app never deletes this row; account deletion runs in the delete-account Edge Function
-- with the service role, which keeps its privileges.
drop policy if exists "users: delete own" on public.users;

revoke delete, truncate on table public.users from anon, authenticated;
