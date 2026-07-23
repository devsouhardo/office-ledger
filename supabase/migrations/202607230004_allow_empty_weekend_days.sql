-- The setup wizard and settings both allow deselecting every weekend day
-- (a 7-day operation). Attendance logic already handles an empty array
-- (every day is a workday), but the check constraint required cardinality >= 1,
-- so org creation failed with a raw DB error. Allow empty weekend_days.
begin;

alter table public.locations drop constraint if exists locations_weekend_days_valid;
alter table public.locations add constraint locations_weekend_days_valid
  check (
    weekend_days <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]
    and cardinality(weekend_days) <= 7
  );

commit;
