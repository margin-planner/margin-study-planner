-- =====================================================================
-- Margin 2.0, migration 0003: people can delete their own account
-- STATUS: PREPARED, NOT APPLIED to the live project. Tested locally only.
--
-- Every table points at auth.users with ON DELETE CASCADE, so deleting the
-- user removes their profile, settings and planner in one go.
--
-- The function takes no input: it can only ever delete whoever calls it.
-- It also needs a sign-in from the last 15 minutes (the app asks for a
-- fresh code), so an unattended laptop or an old token isn't enough.
-- =====================================================================
begin;

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  signed_in_at bigint;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select max((x ->> 'timestamp')::bigint) into signed_in_at
    from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) x;
  if signed_in_at is null or signed_in_at < extract(epoch from now()) - 900 then
    raise exception 'recent sign-in needed' using errcode = '42501';
  end if;
  delete from auth.users where id = me;
end;
$$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

commit;
notify pgrst, 'reload schema';

-- ROLLBACK (reference only): drop function public.delete_my_account();
