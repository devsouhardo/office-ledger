# Office Ledger (testing).

Office Ledger is a Next.js application for office operations: attendance, notices, tasks, meetings, complaints, and workspace setup.

The app currently lives in [`office-ledger-app`](./office-ledger-app).

## Repository Structure

```text
.
├── office-ledger-app/    # Next.js app
└── README.md             # Repo-level onboarding
```

## Team Setup

1. `cd office-ledger-app`
2. Copy `.env.example` to `.env.local`
3. Share the real environment values privately with teammates
4. Install dependencies with `npm install`
5. Start the app with `npm run dev`

## Environment Files

- Commit `.env.example`
- Do not commit `.env.local`
- Use private channels such as a password manager, 1Password, Bitwarden, Doppler, or encrypted team chat to share real secrets

## Validation

Run these from `office-ledger-app/` before opening a PR:

```bash
npm run lint
npm run test
npm run build
```
