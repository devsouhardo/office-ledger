# Migration Strategy

## Rule

Do not rewrite the whole app in one uncontrolled pass. The current app is deeply connected to NextAuth and Mongoose, so migration must happen in batches.

## Batch order

1. Supabase infrastructure
2. Auth pages
3. Setup office and membership
4. AppShell and navigation
5. Employees and member profile
6. Attendance
7. Leave, half-day, and holidays
8. Performance Index
9. EOD Summary
10. Operations modules
11. Notifications, Inbox, and Audit Trail
12. Cleanup

## Current repository audit commands

```bash
rg "next-auth|useSession|SessionProvider|getServerSession|signIn|signOut" src
rg "mongoose|MONGODB_URI|connectDB|models/|@/models|@/lib/db" src scripts
rg "@/lib/auth|authOptions|membership-context" src
```

## Cleanup target

The migration is not complete until:

- Supabase Auth replaces NextAuth completely.
- Supabase Postgres replaces MongoDB completely.
- `src/models/*` is removed or archived outside the runtime app.
- dashboard pages use Supabase app context.
- source-based Manager Inbox replaces old ad hoc state.
- audit logs are written from business rule functions or server services.
