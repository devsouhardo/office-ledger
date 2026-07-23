import AppShell from "@/components/AppShell";
import { Toaster } from "sonner";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <AppShell>{children}</AppShell>
      <Toaster position="bottom-right" richColors closeButton />
    </>
  );
}

