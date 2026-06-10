# Office Ledger.

Office management app for attendance, leave, tasks, meetings, announcements, complaints, and manager workflows.

The application lives in **[`office-ledger-app/`](office-ledger-app/)** — a Next.js 16 app with Supabase (Auth + Postgres).

## Quick start

```bash
cd office-ledger-app
pnpm install
pnpm dev
```

## Documentation

- **Setup, environment, and development:** [`office-ledger-app/README.md`](office-ledger-app/README.md)
- **Migration notes and schema docs:** [`office-ledger-app/docs/`](office-ledger-app/docs/)

## Quality checks

From `office-ledger-app/`:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```
