begin;

-- Preserve the newest active code if an earlier request race left duplicate
-- active rows behind, so the unique index can be installed safely.
with ranked_active_otps as (
  select
    id,
    row_number() over (
      partition by email, purpose
      order by created_at desc, id desc
    ) as active_rank
  from public.email_otps
  where consumed_at is null
)
update public.email_otps as otp
set consumed_at = now(), updated_at = now()
from ranked_active_otps as ranked
where otp.id = ranked.id
  and ranked.active_rank > 1;

create unique index if not exists email_otps_active_email_purpose_idx
on public.email_otps (email, purpose)
where consumed_at is null;

create or replace function public.claim_email_otp_attempt(p_otp_id uuid)
returns setof public.email_otps
language sql
security definer
set search_path = public
as $$
  update public.email_otps
  set attempts = attempts + 1, updated_at = now()
  where id = p_otp_id
    and attempts < max_attempts
    and consumed_at is null
    and expires_at > now()
  returning *;
$$;

revoke all on function public.claim_email_otp_attempt(uuid) from public, anon, authenticated;
grant execute on function public.claim_email_otp_attempt(uuid) to service_role;

comment on function public.claim_email_otp_attempt(uuid) is
  'Atomically claims one verification attempt on an active, unexpired email OTP.';

commit;
