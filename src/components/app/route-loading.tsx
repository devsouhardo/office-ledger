export function DashboardRouteLoading() {
  return (
    <div className="page-container space-y-5">
      <div className="rounded-2xl border border-[var(--color-navbar-border)] bg-[var(--color-office-navy)] px-5 py-5 sm:px-6 sm:py-6">
        <div className="skeleton h-5 w-28 rounded-md bg-white/15" />
        <div className="mt-3 skeleton h-7 w-64 rounded-md bg-white/15" />
        <div className="mt-3 skeleton h-4 w-full max-w-xl rounded-md bg-white/15" />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <div key={index} className="skeleton h-24 rounded-xl" />
        ))}
      </div>
      <div className="skeleton h-80 rounded-xl" />
    </div>
  );
}

