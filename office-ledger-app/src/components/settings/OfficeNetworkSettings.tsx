"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldCheck, Trash2, Wifi } from "lucide-react";
import { InlineAlert, SectionCard, StatCard } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type OfficeNetwork = {
  id: string;
  label: string;
  networkCidr: string;
  networkMasked: string;
  source: "current_ip" | "manual";
  status: "active" | "disabled" | "deleted";
  note?: string;
  createdAt?: string;
  updatedAt?: string;
  lastVerifiedAt?: string | null;
  lastVerifiedIp?: string | null;
  lastVerifiedIpMasked?: string | null;
};

type IpCandidate = {
  header: string;
  ip: string;
  ipMasked: string | null;
  kind: string;
  usable: boolean;
};

type NetworkStatus = {
  isConfigured: boolean;
  isOnApprovedOfficeNetwork: boolean;
  officeCheckInAvailable: boolean;
  remoteCheckInAvailable: boolean;
  remoteWorkAllowed: boolean;
  currentIpMasked: string | null;
  matchedNetworkLabel: string | null;
  matchedNetworkId: string | null;
  message: string;
  diagnostics?: {
    usedIp: string | null;
    usedIpMasked: string | null;
    sourceHeader: string | null;
    ipKind: string;
    usable: boolean;
    message: string;
    candidates: IpCandidate[];
  };
};

function formatDate(value?: string | null) {
  if (!value) return "Never";
  return new Date(value).toLocaleString();
}

function statusTone(status?: NetworkStatus | null) {
  if (!status) return "slate" as const;
  if (!status.diagnostics?.usable) return "amber" as const;
  return status.officeCheckInAvailable ? "success" as const : "rose" as const;
}

export function OfficeNetworkSettings() {
  const [networks, setNetworks] = useState<OfficeNetwork[]>([]);
  const [status, setStatus] = useState<NetworkStatus | null>(null);
  const [label, setLabel] = useState("Main Office WiFi");
  const [manualLabel, setManualLabel] = useState("Backup office internet");
  const [manualNetwork, setManualNetwork] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "danger" | "warning" | "info"; text: string } | null>(null);

  const activeCount = networks.filter((network) => network.status === "active").length;
  const diagnostics = status?.diagnostics;

  const loadNetworks = useCallback(async () => {
    const response = await fetch("/api/office-networks", { cache: "no-store" });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.error || "Failed to load office networks.");
    setNetworks(data.networks ?? []);
    setStatus(data.status ?? null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/office-networks", { cache: "no-store" });
        const data = await response.json().catch(() => null);
        if (!response.ok) throw new Error(data?.error || "Failed to load office networks.");
        if (!cancelled) {
          setNetworks(data.networks ?? []);
          setStatus(data.status ?? null);
        }
      } catch (error) {
        if (!cancelled) setMessage({ tone: "danger", text: error instanceof Error ? error.message : "Failed to load office networks." });
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const runAction = async (key: string, action: () => Promise<string>) => {
    setBusy(key);
    setMessage(null);
    try {
      const text = await action();
      await loadNetworks();
      setMessage({ tone: "success", text });
    } catch (error) {
      setMessage({ tone: "danger", text: error instanceof Error ? error.message : "Action failed." });
    } finally {
      setBusy(null);
    }
  };

  const addCurrentNetwork = () => runAction("add-current", async () => {
    const response = await fetch("/api/office-networks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "current_ip", label: label.trim() || "Office WiFi" }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.error || "Failed to add this office network.");
    return "Office network added successfully.";
  });

  const addManualNetwork = () => runAction("add-manual", async () => {
    const response = await fetch("/api/office-networks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "manual", label: manualLabel.trim() || "Manual office network", networkCidr: manualNetwork.trim() }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.error || "Failed to add manual office network.");
    setManualNetwork("");
    return "Manual office network added successfully.";
  });

  const updateNetwork = (networkId: string, action: "enable" | "disable" | "replace_with_current_ip") => runAction(`${action}-${networkId}`, async () => {
    const response = await fetch(`/api/office-networks/${networkId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.error || "Failed to update office network.");
    if (action === "replace_with_current_ip") return "Office network replaced with the current public IP.";
    return action === "enable" ? "Office network enabled." : "Office network disabled.";
  });

  const deleteNetwork = (networkId: string) => {
    if (!window.confirm("Remove this office network? Employees will not be able to office check-in from it anymore.")) return;
    void runAction(`delete-${networkId}`, async () => {
      const response = await fetch(`/api/office-networks/${networkId}`, { method: "DELETE" });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Failed to remove office network.");
      return "Office network removed.";
    });
  };

  const canAddCurrent = Boolean(diagnostics?.usable);

  return (
    <div className="space-y-5">
      <SectionCard
        title="Office Network Security"
        description="Allow office check-in only from approved office internet connections."
        action={
          <Button type="button" variant="outline" size="sm" disabled={busy !== null} onClick={() => void runAction("refresh", async () => { await loadNetworks(); return "Connection checked."; })}>
            <RefreshCw className={cn("h-3.5 w-3.5", busy === "refresh" && "animate-spin")} />
            Test connection
          </Button>
        }
      >
        <div className="grid gap-3 md:grid-cols-3">
          <StatCard label="Protection" value={activeCount > 0 ? "Enabled" : "Setup needed"} icon={ShieldCheck} tone={activeCount > 0 ? "success" : "amber"} />
          <StatCard label="Active networks" value={String(activeCount)} icon={Wifi} tone="sky" />
          <StatCard label="Current connection" value={status?.officeCheckInAvailable ? "Approved" : diagnostics?.usable ? "Not approved" : "Not usable"} icon={status?.officeCheckInAvailable ? CheckCircle2 : AlertTriangle} tone={statusTone(status)} />
        </div>

        <Card className="mt-4">
          <CardContent className="space-y-4 p-4">
            <div className="grid gap-3 lg:grid-cols-[1fr_auto] lg:items-end">
              <div className="space-y-1.5">
                <Label htmlFor="office-network-label">Network name</Label>
                <Input id="office-network-label" value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Main Office WiFi" />
                <p className="text-xs text-[var(--color-muted-foreground)]">Connect this device to the physical office WiFi, then add the current public internet connection.</p>
              </div>
              <Button type="button" disabled={!canAddCurrent || busy !== null} onClick={() => void addCurrentNetwork()}>
                <Wifi className="h-3.5 w-3.5" />
                Add this office network
              </Button>
            </div>

            {message ? <InlineAlert tone={message.tone}>{message.text}</InlineAlert> : null}

            <div className={cn(
              "rounded-lg border p-3 text-sm",
              status?.officeCheckInAvailable ? "border-[var(--color-success-border)] bg-[var(--color-success-muted)] text-[var(--color-success-text)]" :
              diagnostics?.usable ? "border-[var(--color-warning-border)] bg-[var(--color-warning-muted)] text-[var(--color-warning-text)]" :
              "border-[var(--color-danger-border)] bg-[var(--color-danger-muted)] text-[var(--color-danger-text)]",
            )}>
              <p className="font-semibold">{status?.message ?? "Checking current connection."}</p>
              <p className="mt-1 text-xs opacity-80">Used IP: {diagnostics?.usedIp ?? "Not detected"}</p>
              <p className="text-xs opacity-80">Detected from: {diagnostics?.sourceHeader ?? "No forwarded header"}</p>
            </div>

            <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/20 p-3">
              <div className="mb-3">
                <p className="text-sm font-semibold text-[var(--color-foreground)]">Connection diagnostics</p>
                <p className="text-xs text-[var(--color-muted-foreground)]">Owner-only diagnostics. These values show exactly which IP the backend uses on Vercel.</p>
              </div>
              <div className="grid gap-3 text-xs md:grid-cols-3">
                <div><span className="block uppercase tracking-wider text-[var(--color-muted-foreground)]">Used IP</span><span className="font-mono text-[var(--color-foreground)]">{diagnostics?.usedIp ?? "Not detected"}</span></div>
                <div><span className="block uppercase tracking-wider text-[var(--color-muted-foreground)]">Source header</span><span className="font-mono text-[var(--color-foreground)]">{diagnostics?.sourceHeader ?? "None"}</span></div>
                <div><span className="block uppercase tracking-wider text-[var(--color-muted-foreground)]">IP type</span><span className="font-mono text-[var(--color-foreground)]">{diagnostics?.ipKind ?? "unknown"}</span></div>
              </div>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--color-border)] text-[var(--color-muted-foreground)]">
                      <th className="py-2 pr-3">Used</th>
                      <th className="py-2 pr-3">Header</th>
                      <th className="py-2 pr-3">Detected IP</th>
                      <th className="py-2 pr-3">Type</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(diagnostics?.candidates?.length ? diagnostics.candidates : []).map((candidate, index) => (
                      <tr key={`${candidate.header}-${candidate.ip}-${index}`} className="border-b border-[var(--color-border)]/60 last:border-0">
                        <td className="py-2 pr-3">{candidate.ip === diagnostics?.usedIp ? "Yes" : "No"}</td>
                        <td className="py-2 pr-3 font-mono">{candidate.header}</td>
                        <td className="py-2 pr-3 font-mono">{candidate.ip}</td>
                        <td className="py-2 pr-3">{candidate.kind}{candidate.usable ? "" : " blocked"}</td>
                      </tr>
                    ))}
                    {!diagnostics?.candidates?.length && (
                      <tr><td colSpan={4} className="py-4 text-center text-[var(--color-muted-foreground)]">No forwarded IP headers detected yet.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </CardContent>
        </Card>
      </SectionCard>

      <SectionCard title="Approved networks" description="Employees and regular managers can office check-in only from active networks in this list.">
        {networks.length ? (
          <div className="space-y-3">
            {networks.map((network) => (
              <div key={network.id} className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-4">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-[var(--color-foreground)]">{network.label}</p>
                      <span className={cn(
                        "rounded-full px-2 py-0.5 text-xs font-medium",
                        network.status === "active" ? "bg-[var(--color-success-muted)] text-[var(--color-success-text)]" : "bg-[var(--color-muted)] text-[var(--color-muted-foreground)]",
                      )}>{network.status}</span>
                    </div>
                    <p className="text-sm text-[var(--color-muted-foreground)]">Saved network: <span className="font-mono text-[var(--color-foreground)]">{network.networkCidr}</span></p>
                    <p className="text-xs text-[var(--color-muted-foreground)]">Last verified IP: {network.lastVerifiedIp ?? "Not verified"}</p>
                    <p className="text-xs text-[var(--color-muted-foreground)]">Added by {network.source === "current_ip" ? "current connection" : "manual entry"}, verified {formatDate(network.lastVerifiedAt)}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" size="sm" disabled={busy !== null || !canAddCurrent} onClick={() => void updateNetwork(network.id, "replace_with_current_ip")}>Replace with current IP</Button>
                    <Button type="button" variant="outline" size="sm" disabled={busy !== null} onClick={() => void updateNetwork(network.id, network.status === "active" ? "disable" : "enable")}>{network.status === "active" ? "Disable" : "Enable"}</Button>
                    <Button type="button" variant="ghost" size="icon" disabled={busy !== null} aria-label="Remove office network" onClick={() => deleteNetwork(network.id)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-[var(--color-border)] bg-[var(--color-muted)]/30 py-8 text-center text-sm text-[var(--color-muted-foreground)]">
            No approved office networks yet. Add the current office network above.
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Advanced manual network"
        description="Use this only when your ISP or IT team gives you a static public IP or IP range."
        action={<Button type="button" variant="outline" size="sm" onClick={() => setShowAdvanced((current) => !current)}>{showAdvanced ? "Hide advanced" : "Show advanced"}</Button>}
      >
        {showAdvanced ? (
          <div className="grid gap-3 lg:grid-cols-[1fr_1fr_auto] lg:items-end">
            <div className="space-y-1.5">
              <Label htmlFor="manual-network-label">Network name</Label>
              <Input id="manual-network-label" value={manualLabel} onChange={(event) => setManualLabel(event.target.value)} placeholder="Backup office internet" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="manual-network-cidr">Public IP or CIDR</Label>
              <Input id="manual-network-cidr" value={manualNetwork} onChange={(event) => setManualNetwork(event.target.value)} placeholder="103.25.47.10/32" />
              <p className="text-xs text-[var(--color-muted-foreground)]">Allowed range sizes: IPv4 /24 to /32, IPv6 /120 to /128.</p>
            </div>
            <Button type="button" disabled={busy !== null || !manualNetwork.trim()} onClick={() => void addManualNetwork()}>Add manual network</Button>
          </div>
        ) : (
          <p className="text-sm text-[var(--color-muted-foreground)]">Most owners should use Add this office network instead of manual entry.</p>
        )}
      </SectionCard>
    </div>
  );
}
