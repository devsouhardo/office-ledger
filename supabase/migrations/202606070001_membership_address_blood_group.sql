alter table if exists public.memberships
  add column if not exists address text,
  add column if not exists blood_group text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'memberships_blood_group_check'
      and conrelid = 'public.memberships'::regclass
  ) then
    alter table public.memberships
      add constraint memberships_blood_group_check
      check (
        blood_group is null
        or blood_group in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')
      );
  end if;
end $$;
