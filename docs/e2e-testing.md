# End-to-end tests (Playwright)

```bash
pnpm test:e2e
```

The suite drives the real app (dev server on `localhost:3000`) against the Supabase
project configured in `.env.local`. It is **strictly serial** (one worker): specs are
numbered and build on each other — signup creates the demo owner, `04` creates the
demo org, `05` joins the employee, and so on.

## Demo accounts

| Account | Email | Password | Role |
|---|---|---|---|
| Owner | `demo@mail.com` | `11111111` | Creates "Demo Corp Ltd", owner/manager |
| Employee | `demo.employee@mail.com` | `11111111` | Joins via invite code (admin-seeded) |

`globalSetup` purges both accounts and the demo org from Supabase before every run
(via the `purge_organization` RPC + auth admin API), so each run starts from a clean
"brand new user" state. After a run, the demo workspace is left active and usable.

## How signup is tested without reading email

Signup OTPs are HMAC-hashed with `EMAIL_OTP_SECRET`. The suite drives the real
`/register` UI, then rewrites the pending `email_otps` row's hash to a known code
using the service-role key (`forceSignupOtp` in `e2e/helpers/db.ts`) and types that
code into the UI — the full request/verify path runs for real.

The dev server is started with `EMAIL_DRY_RUN=1`, which makes
`sendTransactionalEmail` skip the ZeptoMail API call (see
`src/server/services/email/zeptomail.ts`). The rest of the email pipeline
(email_events rows, OTP inserts, rollback-on-failure) still executes. Never set
`EMAIL_DRY_RUN` in production.

## Why there are no saved storage states

Supabase rotates refresh tokens on every sync/refresh, and `/api/auth/sync-session`
calls `setSession()`, which rotates immediately. A saved Playwright `storageState`
dies as soon as any other context refreshes the same session family (token-reuse
revokes the whole session). Each spec file therefore performs one fresh UI login per
role (`newSession` in `e2e/helpers/ui.ts`) and keeps that live context for its tests.

## Coverage

- `01` public pages, logged-out redirects, unauthenticated API rejection
- `02` signup: required-field/half-input/short-password/bad-email validation,
  OTP step, wrong code, non-numeric input, resend cooldown, success, duplicate email
- `03` login: wrong password, unknown account, empty submit, success + redirect rules
- `04` org setup wizard (per-step validation), the 402 subscription paywall on a
  brand-new org, unlock after activation, invite-code card
- `05` complete-profile onboarding, invite-code join: bad/unknown codes, preview,
  pending state, inbox approval
- `06` taskboard: composer validation, create/edit/status-move/archive, role limits
- `07` attendance: owner exemption, remote check-in / pending approval, roster
- `08` leave requests: empty + inverted-range validation, submit, manager approval
- `09` profile edit, manager-only route blocking, manager API rejection for
  employees, IDOR guard, superadmin API lockout
- `10` billing paywall lock (member lock screen + owner pinned to billing + 402) and
  re-activation
- `11` announcements: publish validation, publish, employee read-only view, archive
- `12` calendar: tabs, approved-leave feed, holiday mark/unmark, employee read-only
- `13` complaints: validation, anonymous submit, manager status change, role gating
- `14` manager pages: EOD note save, attendance tracker, performance index ranking,
  employees list + member edit, promote/demote, last-owner deactivation guard,
  settings scheduled breaks / prayer times persistence, audit tab
- `15` notifications: header bell dropdown, page list, mark-all-read
- `16` membership lifecycle: join → reject → rejected state → re-apply → approve →
  deactivate → locked out
- `17` billing checkout (SSLCommerz sandbox gateway URL), non-owner redirect,
  superadmin login (bad + good credentials), org directory/detail, billing action
  with reason, cookie-gated superadmin APIs, sign out
- `18` role access matrix: API authorization pinned for employee / non-owner
  manager / owner / superadmin boundaries (promote-demote round trip included)
