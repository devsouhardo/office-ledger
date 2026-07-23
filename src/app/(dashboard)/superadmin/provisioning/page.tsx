// src/app/(dashboard)/superadmin/provisioning/page.tsx
import { redirect } from "next/navigation";

// Provisioning now lives on the Organizations page as a dedicated card.
export default function SuperadminProvisioningPage() {
  redirect("/superadmin/organizations");
}
