# Office Ledger App

This is the Next.js application for Office Ledger.

## Local Setup

1. Copy `.env.example` to `.env.local`
2. Add the real private values for:
   - `MONGODB_URI`
   - `NEXTAUTH_URL`
   - `NEXTAUTH_SECRET`
3. Install dependencies:

```bash
npm install
```

4. Start the app:

```bash
npm run dev
```

## Scripts

```bash
npm run lint
npm run test
npm run build
npm run db:create-superadmin
npm run db:seed
npm run db:test-auth
```

## Team Workflow

- Keep secrets in `.env.local`
- Commit `.env.example` only
- Share production or development env values privately
- Run lint, test, and build before pushing changes
