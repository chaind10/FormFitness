-- Display names must not contain control, zero-width or bidirectional-override characters: they
-- are invisible and can disguise or reorder text. The app rejects them (src/utils/text.ts); the
-- database enforces the same rule.
--
-- * The sign-up trigger strips them from sign-up and provider metadata, so a crafted sign-up can
--   neither store them nor fail because of them.
-- * A check rejects them on every later write.

create or replace function private.clean_display_name(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(
    left(
      btrim(regexp_replace(coalesce(value, ''), '[\u0001-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2028\u2029\u2060-\u2069\ufeff]', '', 'g')),
      80
    ),
    ''
  );
$$;

revoke all on function private.clean_display_name(text) from public, anon, authenticated;

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    private.clean_display_name(coalesce(new.raw_user_meta_data ->> 'display_name', new.raw_user_meta_data ->> 'full_name'))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function private.handle_new_user() from public, anon, authenticated;

-- Clean any existing names before the check is added, so it can be validated.
update public.profiles
set display_name = private.clean_display_name(display_name)
where display_name is distinct from private.clean_display_name(display_name);

alter table public.profiles
  add constraint profiles_display_name_plain_text
  check (
    display_name is null
    or display_name !~ '[\u0001-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2028\u2029\u2060-\u2069\ufeff]'
  );
