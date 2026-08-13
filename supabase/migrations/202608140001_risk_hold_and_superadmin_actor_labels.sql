begin;

alter table public.payment_transactions
  drop constraint if exists payment_transactions_status_check;

alter table public.payment_transactions
  add constraint payment_transactions_status_check
  check (status in ('initiated', 'pending', 'valid', 'validated', 'failed', 'cancelled', 'expired', 'mismatched', 'risk_hold'));

-- Cookie superadmins intentionally have no app_users row. Keep the existing UUID
-- foreign keys nullable and record the authenticated platform principal separately.
alter table public.audit_logs
  add column if not exists actor_label text;

alter table public.organizations
  add column if not exists suspended_by_actor_label text;

comment on column public.audit_logs.actor_label is
  'Stable non-user principal label for platform actions whose actor has no app_users row.';
comment on column public.organizations.suspended_by_actor_label is
  'Stable non-user principal label that last suspended this organization.';

commit;
