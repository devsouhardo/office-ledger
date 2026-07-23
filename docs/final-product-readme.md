# Office Ledger Final Product Notes

This project version keeps the latest refined frontend that is compatible with the Supabase migration and removes logic that conflicted with the current Office Ledger rules.

## Required database patch

Before testing the first-day grace rule, Performance Index, or EOD Summary, apply this SQL file in Supabase SQL Editor:

```text
supabase/migrations/202605170001_first_day_grace_and_owner_corrections.sql
```

This patch adds the first active working day grace rule to `get_member_day_status`, refreshes `get_performance_index`, and refreshes `build_eod_snapshot` so Performance Index and EOD use the same corrected resolver.

## First active working day rule

For a newly activated member, the first valid working day on or after `approved_at` is treated as an onboarding day.

If the member has any non-rejected attendance record on that day:

- The day counts as present.
- The member receives full expected work credit.
- Late check-in on that first day does not reduce the score.
- Raw attendance records remain unchanged.
- The resolver exposes `first_day_grace` in the daily detail JSON.

If the member does not check in at all, the day remains absent.

## Owner official correction feature

Organization owners can now correct day-wise performance records from:

```text
Performance Index → View days → Correct
```

The correction flow:

- Works only for organization owners or superadmins.
- Works only for past dates.
- Allows only one correction per member per date.
- Requires a correction reason.
- Stores before and after JSON payloads.
- Inserts into `record_corrections`.
- Creates an `audit_logs` entry.
- Preserves raw attendance, leave, half-day, holiday, and review records.

## EOD Summary rule

The EOD page no longer has a manual finalize button.

Current behavior:

- Before office end time, EOD is live.
- After office end time, EOD locks automatically through the SQL function.
- Manager note can be saved only before lock.
- Copy report is always available.
- Locked snapshot is preserved.
- Post-lock corrections are shown separately.

## Frontend merge fixes kept

This version keeps:

- Refined landing and dashboard UI.
- Session sync after login.
- Shared session patching after setup-office.
- Sidebar hydration fixes.
- Public asset middleware support.
- Idempotent attendance check-in.
- Office timezone attendance date and late calculation.
- Manager invite code card.
- Performance Index worked credit fixes.
- Employee profile response normalization.
- Pagination additions on large tables.

## Conflicting items removed or changed

This version removes or changes:

- Manual EOD finalization UI.
- Google OAuth callback insertion with blank phone.
- Manager or owner role flash on complaints and taskboard pages.
- Unsafe dashboard string assumptions for `authorLabel` and `assignedToName`.
- Fragile AppShell workspace sync that allowed optional module failures to affect sidebar workspace state.
- Duplicate large `bg2.jpg` files inside `src/app`.

## Local commands

```bash
pnpm install
pnpm dev
pnpm typecheck
pnpm build
```
