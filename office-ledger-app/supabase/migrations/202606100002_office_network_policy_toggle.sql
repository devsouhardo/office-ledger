-- Office Ledger office network protection toggle.
-- Safe to run on databases that already have the first office network migration.

begin;

alter table public.locations
  add column if not exists office_network_checkin_enabled boolean not null default false;

alter table public.attendance_records
  drop constraint if exists attendance_records_network_verification_status_check;

alter table public.attendance_records
  add constraint attendance_records_network_verification_status_check
  check (network_verification_status in (
    'not_checked',
    'approved_office_network',
    'not_approved_office_network',
    'unusable_client_ip',
    'protection_disabled',
    'remote_allowed',
    'remote_blocked',
    'owner_exempt'
  ));

comment on column public.locations.office_network_checkin_enabled is 'When true, office check-in must come from an active approved office network for this location.';

commit;
