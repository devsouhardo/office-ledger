# Product

## Register

product

## Users

Two primary roles inside a single organization's workspace:

- **Employees** — log attendance (check-in/checkout), submit leave and half-day requests, file complaints, view notices/announcements, complete end-of-day (EOD) summaries, and track their own performance. Often non-technical, occasional users, frequently on mobile.
- **Managers / superadmins** — review and approve attendance exceptions, leave, and tasks; run the manager inbox; monitor team performance (Performance Index), attendance trackers, and master charts; configure the office. Power users who live in the app daily, often on desktop.

The job to be done: a single source of truth for who is present, who is out, what is owed, and what needs a decision today — with a defensible audit trail.

## Product Purpose

Office Ledger is an office-management system for attendance, leave, tasks, meetings, announcements, complaints, and manager review workflows, backed by Supabase (Auth + Postgres). Success looks like: a manager clears their decision queue without ambiguity, an employee logs the day in seconds, and the record stands up to scrutiny later.

## Brand Personality

Corporate and authoritative. Formal, structured, institutional — the interface should signal oversight, accuracy, and compliance. Confident and dependable, not playful. Voice is precise and neutral; the tool conveys that the record is trustworthy. Three words: **authoritative, structured, dependable.**

## Anti-references

- Consumer-app playfulness (rounded mascots, celebratory confetti, emoji-led empty states).
- Generic SaaS-cream marketing-landing aesthetics bleeding into the authenticated tool.
- Over-decorated dashboards: gratuitous gradients, glassmorphism, hero-metric template, decorative motion that doesn't convey state.
- "Strangeness without purpose" — invented affordances for standard tasks (custom form controls, non-standard modals).

## Design Principles

1. **The record is the product.** Data legibility, alignment, and tabular precision outrank decoration. Numbers line up; states are unambiguous.
2. **Earned familiarity.** Standard affordances (top bar + side nav, tables, tabs, badges) used the same way on every screen. The tool disappears into the task.
3. **Decisions, surfaced.** Manager workflows make "what needs me" obvious; approval/queue states are first-class, not buried.
4. **Authority through restraint.** The mandated palette carries meaning (status, selection, primary action), never mood. Calm surfaces, confident accents.
5. **Mobile is not an afterthought.** Employees act on phones; primary actions stay reachable and state survives interruption.

## Accessibility & Inclusion

- WCAG 2.1 AA is a hard requirement: body text ≥4.5:1, large text ≥3:1, visible keyboard focus, full keyboard operability of primary flows.
- Status must never be conveyed by color alone (pair with icon/label) — colorblind-safe.
- `prefers-reduced-motion` respected (already wired in globals.css).
- Touch targets ≥44px on coarse pointers.

## Constraints

- **Mandated palette is fixed:** navy `#0A1F3D`, blue `#4B86E4`, lavender `#E6E6FA`, purple `#8661C1`, page `#EEEFF6`. Critique how the palette is *applied*, not the core hues.
- Mobile share is significant; weight mobile/touch findings heavily.
