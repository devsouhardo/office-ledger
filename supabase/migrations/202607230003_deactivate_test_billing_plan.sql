-- Remove the 5-minute test plan from the production catalog. It was seeded is_active=true and,
-- being the cheapest, sorted first as the default-selected plan — a real customer could pay for
-- it and get locked out ~7 minutes later. Deactivating hides it from checkout; re-enable
-- temporarily only if you need to exercise the billing lifecycle quickly.
update public.billing_plans
  set is_active = false, updated_at = now()
  where code = 'workspace_test_5m';
