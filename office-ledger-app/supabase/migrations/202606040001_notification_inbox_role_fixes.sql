-- Office Ledger inbox and notification cleanup
-- Removes old holiday approval notifications that were sent to non-owner managers before role-aware targeting was added.

begin;

delete from public.notifications n
using public.memberships m
where n.recipient_membership_id = m.id
  and n.source_type = 'holiday_change_request'
  and m.role = 'manager'
  and coalesce(m.is_owner, false) = false;

commit;
